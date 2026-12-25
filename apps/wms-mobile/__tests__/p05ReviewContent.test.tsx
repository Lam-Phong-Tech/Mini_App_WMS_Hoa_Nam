import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Text, View } from 'react-native';
import { P05ReviewContent } from '../src/features/outbound/P05ReviewContent';
import type {
  AcceptedCode,
  SourceLine,
} from '../src/features/outbound/linked/types';
const accepted: AcceptedCode[] = [
  {
    raw: 'RAW-1',
    itemId: 'item1',
    skuId: 'sku1',
    sku: 'A',
    source: 'MANUAL',
    quantity: 1,
  },
  {
    raw: 'RAW-2',
    itemId: 'item2',
    skuId: 'sku1',
    sku: 'A',
    source: 'MANUAL',
    quantity: 1,
  },
  {
    raw: 'RAW-3',
    itemId: 'item3',
    skuId: 'sku2',
    sku: 'A',
    source: 'MANUAL',
    quantity: 1,
  },
];
const base = {
  title: 'Phiếu đang soạn',
  warehouse: 'Kho phiên',
  recipient: 'Khách mới',
  phone: '0901234567',
  address: '12 Hoa Nam',
  group: 'Nhóm A',
  planned: 3,
  accepted,
};
function render(
  extra: Partial<React.ComponentProps<typeof P05ReviewContent>> = {},
) {
  let tree!: Renderer.ReactTestRenderer;
  act(() => {
    tree = Renderer.create(<P05ReviewContent {...base} {...extra} />);
  });
  return tree;
}
test('manual review groups by SKU identity, preserves every raw and does not fabricate a PX or per-SKU plan', () => {
  const data = JSON.stringify(accepted),
    t = render();
  const json = JSON.stringify(t.toJSON());
  expect(json).not.toContain('Tên phiếu');
  expect(json).toContain('Mã phiếu');
  expect(json).toContain('Chưa được cấp');
  expect(json).not.toContain('PX-');
  expect(
    t.root
      .findAllByType(View)
      .filter(n => String(n.props.testID).startsWith('p05-review-group-')),
  ).toHaveLength(2);
  act(() =>
    t.root
      .find(
        n =>
          n.props.accessibilityLabel === 'Xem tất cả mã đã soạn' &&
          !!n.props.onPress,
      )
      .props.onPress(),
  );
  const shown = JSON.stringify(t.toJSON());
  for (const c of accepted) expect(shown).toContain(c.raw);
  expect(JSON.stringify(accepted)).toBe(data);
  act(() => t.unmount());
});

test('audit P05 manual review and product popup use the resolved full name and retain SKU separately', () => {
  const onRead = jest.fn();
  const t = render({ accepted: [{ ...accepted[0], skuName: 'Kìm/ê-tô kẹp DongCheng E42 ✓' } as AcceptedCode], onRead });
  expect(t.root.findAllByType(Text).some(node => node.props.children === 'Kìm/ê-tô kẹp DongCheng E42 ✓' && node.props.numberOfLines === 2 && node.props.accessible !== false)).toBe(true);
  act(() => t.root.find(n => n.props.testID === 'p05-review-group-sku1' && typeof n.props.onPress === 'function').props.onPress());
  expect(onRead).toHaveBeenCalledWith('Thông tin sản phẩm', 'A\nKìm/ê-tô kẹp DongCheng E42 ✓');
  act(() => t.unmount());
});

test('audit P05 review totals precede metadata and count distinct identities from accepted products', () => {
  const t = render();
  const totals = t.root.findByProps({ testID: 'p05-review-totals' });
  const texts = totals.findAllByType(Text).map(node => node.props.children);
  expect(texts).toEqual(expect.arrayContaining(['Loại phiếu', 'Xuất kho', 'Số lượng', '3', 'Số SKU', '2']));
  const json = JSON.stringify(t.toJSON());
  expect(json.indexOf('p05-review-totals')).toBeLessThan(json.indexOf('p05-review-metadata'));
  act(() => t.unmount());
});
test('source-linked review uses authoritative name and summed per-SKU plan; equal total alone cannot assert complete', () => {
  const lines: SourceLine[] = [
    {
      line_id: 'l1',
      sku_id: 'sku1',
      sku_code: 'A',
      sku_name: 'Tên nguồn',
      planned_qty: 1,
      scanned_qty: 0,
    },
    {
      line_id: 'l2',
      sku_id: 'sku1',
      sku_code: 'A',
      sku_name: 'Tên nguồn',
      planned_qty: 2,
      scanned_qty: 0,
    },
  ];
  const t = render({
    documentNo: 'PX-SOURCE',
    sourceLines: lines,
  });
  const json = JSON.stringify(t.toJSON());
  expect(json).toContain('Mã phiếu');
  expect(json).toContain('PX-SOURCE');
  expect(json).toContain('Tên nguồn');
  expect(json).toContain('2/3');
  expect(json).toContain('Chưa khớp kế hoạch từng SKU');
  act(() => t.unmount());
});
test('long Unicode/newline metadata and note are read verbatim, no ellipsis/data overwrite in reader', () => {
  const raw = 'Dòng 1\n' + '長🙂'.repeat(1000),
    read = jest.fn(),
    t = render({ address: raw, note: raw, onRead: read });
  const measured = t.root
    .findAllByType(Text)
    .filter(n => n.props.onTextLayout && n.props.children === raw);
  expect(measured).toHaveLength(2);
  for (const n of measured)
    act(() => n.props.onTextLayout({ nativeEvent: { lines: [{}, {}, {}] } }));
  for (const label of ['Địa chỉ giao', 'Ghi chú'])
    act(() =>
      t.root
        .find(
          n =>
            n.props.accessibilityLabel === `Xem đầy đủ ${label}` &&
            !!n.props.onPress,
        )
        .props.onPress(),
    );
  expect(read.mock.calls).toEqual([
    ['Địa chỉ giao', raw],
    ['Ghi chú', raw],
  ]);
  act(() => t.unmount());
});
test('incomplete review presents requested/scanned counts separately and retains accepted codes without manufacturing scans', () => {
  const t = render({ planned: 10 });
  const json = JSON.stringify(t.toJSON());
  expect(json).toContain('Còn thiếu 7 sản phẩm');
  expect(json).toContain('Số lượng yêu cầu');
  expect(json).toContain('Số lượng đã soạn');
  expect(accepted).toHaveLength(3);
  act(() => t.unmount());
});

