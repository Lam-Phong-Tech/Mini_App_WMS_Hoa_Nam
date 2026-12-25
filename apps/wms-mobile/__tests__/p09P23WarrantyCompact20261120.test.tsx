/** Offline presentation/owner fixtures; no live reads or warranty commands. */
import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {Text as NativeText} from 'react-native';
import {AppProviders} from '../src/app/App';
import {WarrantyListScreen} from '../src/features/warranty/WarrantyListScreen';
import {P23CaseCard} from '../src/features/history/P23Presentation';
import {RecordTimeBadge} from '../src/ui/RecordTimeBadge';
import {AppIcon} from '../src/ui/AppIcon';
import type {P09Case} from '../src/services/wms/p09Warranty';
import {createMemoryBackend, createStorage, setAppStorageForTesting} from '../src/storage/storage';
import {caseRow, envelope, harness, pageMeta} from './fixtures/p09Mock';

const product = 'Máy bơm kiểm thử có tên sản phẩm rất dài để đọc đầy đủ trong chi tiết';
const serial = 'SN-PN-COV-VERY-LONG-OWNER-SERIAL-0000000001';
const sample = (): P09Case => ({...caseRow(),
  warranty_case_code: 'BH-20261119214859', status: 'RETURNED',
  sku_name: product, serial_number: serial,
  created_at: '2026-11-19T14:48:59Z', received_at: '2026-11-20T01:02:03Z',
});
let tree: Renderer.ReactTestRenderer | undefined;
const plain = (node: any): string => typeof node === 'string' || typeof node === 'number'
  ? String(node) : Array.isArray(node) ? node.map(plain).join('') : plain(node?.children ?? []);
const text = () => plain(tree!.toJSON());
function shown(value: string) {
  const node = tree!.root.findAllByType(NativeText).find(n => plain(n.props.children) === value);
  expect(node).toBeDefined();
  return node!;
}
const surfaces = ['P09', 'P23'] as const;
async function render(surface: typeof surfaces[number], row = sample(), withOpen = true) {
  const open = jest.fn(), h = harness(() => envelope([row], {...pageMeta, total: 1}));
  await act(async () => {tree = Renderer.create(<AppProviders>{surface === 'P09'
    ? <WarrantyListScreen service={h.service} onOpenCase={withOpen ? open : undefined}/>
    : <P23CaseCard row={row} onOpen={open} viewed/>}</AppProviders>);});
  const label = surface === 'P09' ? 'Xem chi tiết hồ sơ ' + (row.warranty_case_code ?? row.warranty_case_id)
    : 'Xem quá trình bảo hành';
  const card = tree!.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function')[0];
  expect(card).toBeDefined();
  return {open, card, h};
}
beforeEach(() => setAppStorageForTesting(createStorage(createMemoryBackend())));
afterEach(async () => {if (tree) await act(async () => tree!.unmount()); tree = undefined;});

describe.each(surfaces)('%s compact warranty row', surface => {
  test('preserves complete encoded BH identity, six-digit badge and creation seconds independently of receipt time', async () => {
    await render(surface);
    expect(shown('BH-20261119').props.numberOfLines).toBeUndefined();
    expect(tree!.root.findAllByType(RecordTimeBadge).map(n => n.props.suffix)).toEqual(['#214859']);
    expect(text()).toContain('19/11/2026 21:48:59');
    expect(text()).not.toContain('20/11/2026 08:02:03');
    expect(text()).toContain('Đã trả khách');
    if (surface === 'P23') expect(tree!.root.findAllByType(AppIcon).some(n => n.props.name === 'wrench')).toBe(true);
  });
  test('condenses long product/serial while preserving their complete accessibility values and canonical detail action', async () => {
    const row = sample(), before = JSON.stringify(row), {card, open, h} = await render(surface, row);
    expect(shown(product).props).toMatchObject({numberOfLines: 1, ellipsizeMode: 'tail'});
    expect(shown((surface === 'P09' ? 'SN: ' : 'Serial: ') + serial).props)
      .toMatchObject({numberOfLines: 1, ellipsizeMode: 'tail'});
    expect(card.props.accessibilityHint).toContain(product);
    expect(card.props.accessibilityHint).toContain(serial);
    expect(card.props.accessibilityHint).toContain(row.warranty_case_code);
    expect(open).not.toHaveBeenCalled();
    await act(async () => card.props.onPress());
    expect(open).toHaveBeenCalledTimes(1);
    if (surface === 'P09') {
      expect(open.mock.calls[0][0]).toMatchObject({warranty_case_id: row.warranty_case_id, warranty_case_code: row.warranty_case_code});
      expect(h.calls.length).toBeGreaterThan(0);
    }
    expect(h.calls.every(call => call.method === 'GET')).toBe(true);
    expect(JSON.stringify(row)).toBe(before);
  });
  test.each(['WC-20261107085940-BB6Q', 'BH-CUSTOM-' + 'A'.repeat(100)])(
    'never truncates/custom-splits an authoritative non-timestamp number or invents its badge: %s', async code => {
      await render(surface, {...sample(), warranty_case_code: code});
      expect(shown(code).props.numberOfLines).toBeUndefined();
      expect(tree!.root.findAllByType(RecordTimeBadge)).toHaveLength(0);
    },
  );
  test('does not borrow receipt time or generate identity when case code and creation time are absent', async () => {
    const row = {...sample(), warranty_case_code: undefined, created_at: undefined};
    await render(surface, row);
    expect(text()).toContain(row.warranty_case_id);
    expect(tree!.root.findAllByType(RecordTimeBadge)).toHaveLength(0);
    expect(text()).not.toContain('20/11/2026');
  });
});

test('main list keeps a missing detail callback disabled and anonymized defect text out of all accessibility output', async () => {
  const {card, h} = await render('P09', {...sample(), customer_name: '[ANONYMIZED]',
    manual_product_description: '[ANONYMIZED]', reported_defect: 'PRIVATE ANONYMIZED DEFECT'}, false);
  expect(card.props.disabled).toBe(true);
  expect(JSON.stringify(tree!.toJSON())).not.toContain('PRIVATE ANONYMIZED DEFECT');
  expect(h.calls.every(call => call.method === 'GET')).toBe(true);
});
