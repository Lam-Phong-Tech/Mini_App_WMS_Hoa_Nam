import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {
  P12DocumentRow,
  extractDocumentTimeSuffix,
  formatDocumentDateCode,
} from '../src/features/documents/p12/P12DocumentRow';
import {P23CaseCard} from '../src/features/history/P23Presentation';
import type {Document} from '../src/features/documents/p12/contract';
import type {P09Case} from '../src/services/wms/p09Warranty';
import {RecordTimeBadge} from '../src/ui/RecordTimeBadge';

const authoritativeNumbers = [
  'WC-20261111-0001',
  'PN-20261111-1206',
  'PX-20261111-0001',
  'CID-20261118-0001',
  'PN-20261111-112233',
  'PX-20261118-082417',
  'TC12-TEST-WARRANTY-20261025',
  'WC-20261111112233-BB6Q',
  'PX-20261103164409-OAY0QV',
  'CUSTOM-0042',
  'CUSTOM',
  'PN-20261111261025',
];

describe('record number identity integrity', () => {
  test.each(authoritativeNumbers)('keeps the complete authoritative label %s', number => {
    expect(formatDocumentDateCode(number)).toBe(number);
  });

  test.each(authoritativeNumbers)('does not relabel sequence/custom identity %s with creation time', number => {
    expect(extractDocumentTimeSuffix(number, '2026-11-11T02:11:32Z')).toBe('');
  });

  test.each([undefined, null, '', 'unknown', 'not-a-time']) (
    'does not synthesize an identity badge when time is %s', time => {
      expect(extractDocumentTimeSuffix('CUSTOM', time)).toBe('');
      expect(extractDocumentTimeSuffix('', time)).toBe('');
    },
  );

  test('does not consult the current clock to manufacture an identifier', () => {
    const now = jest.spyOn(Date, 'now').mockImplementation(() => {
      throw new Error('Record identity must not read the current clock');
    });
    try {
      expect(extractDocumentTimeSuffix('CUSTOM')).toBe('');
    } finally {
      now.mockRestore();
    }
  });

  test.each([
    ['PN-20261111112233', 'PN-20261111', '#112233'],
    ['PX-20261118082417', 'PX-20261118', '#082417'],
    ['WC-20261111091132', 'WC-20261111', '#091132'],
    ['BH-20261118135531', 'BH-20261118', '#135531'],
    ['LS-20261113102602', 'LS-20261113', '#102602'],
  ])('splits only the timestamp embedded in %s and reconstructs its full identity', (number, label, suffix) => {
    expect(formatDocumentDateCode(number)).toBe(label);
    expect(extractDocumentTimeSuffix(number, '1999-01-01T00:00:00Z')).toBe(suffix);
    expect(formatDocumentDateCode(number) + extractDocumentTimeSuffix(number).slice(1)).toBe(number);
  });
});

describe('callers retain authoritative identity and separate date metadata', () => {
  let tree: Renderer.ReactTestRenderer | undefined;
  afterEach(() => {
    if (tree) act(() => tree!.unmount());
    tree = undefined;
  });

  test.each([
    ['WC-20261111-0001', 'WC-20261111-0001', null],
    ['PX-20261103164409-OAY0QV', 'PX-20261103164409-OAY0QV', null],
    ['PN-20261111112233', 'PN-20261111', '#112233'],
  ])('P12 keeps the full %s for open/reader and leaves the date supplied by its owner intact', (number, label, suffix) => {
    const doc: Document = {
      type: 'inbound', id: 'document-id', number, warehouseId: 'warehouse-id',
      createdAt: '2026-11-11T02:11:32Z',
      p12: {status: {canonical: 'DRAFT', waiting_for_web: null}} as Document['p12'],
      source: {},
    };
    const open = jest.fn(), read = jest.fn();
    act(() => {
      tree = Renderer.create(<P12DocumentRow
        doc={doc} number={number} date="11/11/2026 09:11" scale={1} showPartner={false}
        onOpen={() => open(doc.number)} onReadNumber={() => read(doc.number)}
      />);
    });
    expect(tree!.root.findAll(node => node.props.children === label).length).toBeGreaterThan(0);
    const badges = tree!.root.findAllByType(RecordTimeBadge);
    expect(badges).toHaveLength(suffix ? 1 : 0);
    if (suffix) expect(badges[0].props.suffix).toBe(suffix);
    expect(JSON.stringify(tree!.toJSON())).toContain('11/11/2026 09:11');
    const row = tree!.root.findAll(node => node.props.testID === 'P12.document-row' &&
      typeof node.props.onPress === 'function')[0];
    expect(row.props.accessibilityLabel).toBe('Mở chứng từ ' + number);
    act(() => row.props.onLongPress());
    expect(read).toHaveBeenCalledWith(number);
    expect(open).not.toHaveBeenCalled();
    act(() => row.props.onPress());
    expect(open).toHaveBeenCalledWith(number);
    expect(doc.number).toBe(number);
  });

  test('P23 shows the actual WC sequence from the clicked case without substituting its creation clock', () => {
    const row: P09Case = {
      warranty_case_id: 'case-id', warranty_case_code: 'WC-20261111-0001',
      version: 1, status: 'RECEIVED', created_at: '2026-11-11T02:11:32Z',
    };
    const open = jest.fn();
    act(() => {
      tree = Renderer.create(<P23CaseCard row={row} onOpen={() => open(row)} />);
    });
    expect(JSON.stringify(tree!.toJSON())).toContain('WC-20261111-0001');
    expect(tree!.root.findAllByType(RecordTimeBadge)).toHaveLength(0);
    expect(JSON.stringify(tree!.toJSON())).toContain('11/11/2026 09:11:32');
    const card = tree!.root.findAll(node => node.props.testID === 'P23.case.case-id' &&
      typeof node.props.onPress === 'function')[0];
    act(() => card.props.onPress());
    expect(open).toHaveBeenCalledWith(row);
    expect(row.warranty_case_code).toBe('WC-20261111-0001');
  });
});
