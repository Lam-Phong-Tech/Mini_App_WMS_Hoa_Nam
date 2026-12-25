import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { StyleSheet, Text, Pressable } from 'react-native';
import { AppProviders } from '../src/app/App';
import { p12Layout } from '../src/features/documents/p12/styles';
import { P12DocumentRow, documentNumberFontSize } from '../src/features/documents/p12/P12DocumentRow';
import { HN_OPERATIONS } from '../src/ui/hnHomeTokens';
import { parseStockDetail } from '../src/features/documents/p12/contract';
import * as m from './fixtures/p12Protocol';
const source = {...m.stock('outbound', 11), doc_no: 'PX-20261103164409-OAY0QV',
  created_at: '2026-11-03T09:44:00Z'};
const doc = {
  ...parseStockDetail(m.detail(source, 'outbound'), 'outbound', m.outbound, m.warehouse,
    {origin: 'https://p12.invalid'}),
  number: 'PX-20261103164409-OAY0QV',
  displayStatus: {
    availability: 'MAPPED' as const,
    value: 'WAITING_APPROVAL',
    label: 'Chờ duyệt xuất kho',
  },
};
test.each([320, 390, 494])(
  'list rows use the compact model padding and reserve the date/status column at width%s',
  width => {
    const scale = width / 494,
      s = p12Layout(scale);
    expect(StyleSheet.flatten(s.record)).toMatchObject({
      paddingVertical: 8 * scale,
      paddingHorizontal: 12 * scale,
    });
    expect(StyleSheet.flatten(s.recordMeta)).toMatchObject({
      width: 150 * scale,
      flexShrink: 0,
    });
  },
);
test('qualified numbers stay complete in the row and retain the full canonical number in reader/open actions', () => {
  const open = jest.fn(),
    read = jest.fn();
  let tree!: Renderer.ReactTestRenderer;
  act(() => {
    tree = Renderer.create(
      <AppProviders>
        <P12DocumentRow
          doc={doc}
          scale={1}
          number={doc.number}
          date="03/11/2026 16:44"
          showPartner
          onOpen={open}
          onReadNumber={read}
        />
      </AppProviders>,
    );
  });
  const row = tree.root.findAll(
    n =>
      n.props.testID === 'P12.document-row' &&
      typeof n.props.onPress === 'function',
  )[0];
  expect(row.props.accessibilityLabel).toBe('Mở chứng từ ' + doc.number);
  expect(row.props.accessibilityHint).toContain('nhấn giữ để đọc đầy đủ mã chứng từ');
  const title = tree.root.findAll(
    n => n.props.children === doc.number && n.props.numberOfLines !== undefined,
  )[0];
  expect(title).toBeDefined();
  expect(title.props.numberOfLines).toBe(2);
  expect(JSON.stringify(tree.toJSON())).not.toContain('#164409');
  expect(JSON.stringify(tree.toJSON())).toContain(doc.number);
  expect(JSON.stringify(tree.toJSON())).toContain('Chờ xử lý trên Web');
  expect(JSON.stringify(tree.toJSON())).not.toContain('Chờ duyệt xuất kho');
  act(() => row.props.onLongPress());
  expect(read).toHaveBeenCalledTimes(1);
  expect(open).not.toHaveBeenCalled();
  act(() => row.props.onPress());
  expect(open).toHaveBeenCalledTimes(1);
  expect(
    StyleSheet.flatten(
      tree.root.findAll(n => n.props.testID === 'P12.row.icon')[0].props.style,
    ).backgroundColor,
  ).toBe(HN_OPERATIONS.outbound.soft);
  act(() => tree.unmount());
});

test('long document numbers use smaller text while short labels keep the reference size', () => {
  expect(documentNumberFontSize('PN-0005', 1)).toBe(21);
  expect(documentNumberFontSize('PN-20261107-0014', 1)).toBeLessThan(21);
  expect(documentNumberFontSize('PN-20261107-0014', 1)).toBeGreaterThanOrEqual(12);
  expect(documentNumberFontSize('PX-20261103164409-OAY0QV', 1)).toBe(12);
});
