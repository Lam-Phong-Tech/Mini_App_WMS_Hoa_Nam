import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {AppProviders} from '../src/app/App';
import {P05SourceOrders, type P05SourcePreview} from '../src/features/outbound/P05SourceOrders';
import {createP05NativeOwner} from '../src/features/outbound/p05NativeOwner';
import {P04Action} from '../src/features/inbound/P04Frame';
import {Input} from '../src/ui/Input';
import type {Snapshot, Source} from '../src/features/outbound/linked/types';
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const source: Source = {
  source_kind: 'WMS_OUTBOUND_DOCUMENT', source_document_id: id(4), document_id: id(4),
  warehouse_id: id(3), outbound_request_id: id(5), source_version: 7, status: 'DRAFT',
  doc_no: 'PX-UI-ONLY-12345678901234567890', planned_total_qty: 2,
  lines: [{line_id: id(6), sku_id: id(7), sku_code: 'SKU-TEST', sku_name: 'Sản phẩm từ phản hồi', planned_qty: 2, scanned_qty: 0}],
  recipient: {agency_id: null, name: 'Người nhận từ phiếu', phone: '0900000000', address: 'Địa chỉ từ phiếu'},
  note: null, created_at: '2026-12-22T03:30:45Z', expires_at: '2026-12-29T03:30:45Z',
  address_format: 'TEXT', address_dataset_version: null,
};
function state(): Snapshot {
  const empty = createP05NativeOwner({onChange: () => {}}).snapshot();
  return {...empty, context: {actor_id: id(1), auth_session_id: id(2), active_warehouse_id: id(3),
    warehouse_context: {status: 'READY'}, available_warehouses: [{warehouse_id: id(3), name: 'Kho từ context', status: 'ACTIVE'}],
    permissions: {read: true, save: true, record: true, cancel: true}, record: {reconcile_mode: 'P03_LINKED'},
    address_contract: {format: 'TEXT', structured_codes_supported: false}},
  sources: {items: [source], meta: {page: 1, per_page: 20, total: 37, last_page: 2,
    warehouse_id: id(3), source_kind: 'WMS_OUTBOUND_DOCUMENT'}, q: '', loading: false, error: null}};
}
async function mount(s = state(), preview: P05SourcePreview | null = null) {
  const handlers = {onQuery: jest.fn(), onSearch: jest.fn(), onPage: jest.fn(), onInspect: jest.fn(),
    onSelect: jest.fn(), onBack: jest.fn(), onTab: jest.fn(), onRetry: jest.fn()};
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {tree = Renderer.create(<AppProviders><P05SourceOrders state={s}
    query="" preview={preview} tab="info" {...handlers}/></AppProviders>);});
  return {tree, handlers, close: async () => {await act(async () => tree.unmount());}};
}
test('list uses the server total and opening a card only requests a read', async () => {
  const f = await mount();
  try {
    expect(JSON.stringify(f.tree.toJSON())).toContain('37 phiếu');
    const row = f.tree.root.findAll(node => node.props.accessibilityLabel === `Xem phiếu ${source.doc_no}` &&
      typeof node.props.onPress === 'function')[0]!;
    await act(async () => row.props.onPress());
    expect(f.handlers.onInspect).toHaveBeenCalledWith(source.source_document_id);
    expect(f.handlers.onSelect).not.toHaveBeenCalled();
    expect(f.handlers.onQuery).not.toHaveBeenCalled();
    expect(f.tree.root.findAllByType(Input).map(node => node.props.accessibilityLabel)).toEqual(['Tìm phiếu xuất']);
  } finally {await f.close();}
});

test('single empty page omits pagination and failed reload does not present the cached total as current', async () => {
  const s = state();
  s.sources.items = [];
  s.sources.meta = {...s.sources.meta!, page: 1, total: 0, last_page: 1};
  const f = await mount(s);
  try {
    expect(f.tree.root.findAllByType(P04Action).some(node => ['Trước', 'Sau'].includes(node.props.label))).toBe(false);
  } finally {await f.close();}
  const stale = state();
  stale.sources.error = {code: 'NETWORK_ERROR', message: 'Không có mạng'};
  const g = await mount(stale);
  try {
    const rendered = JSON.stringify(g.tree.toJSON());
    expect(rendered).not.toContain('37 phiếu');
    expect(rendered).toContain('Chưa xác minh được danh sách phiếu');
  } finally {await g.close();}
});
test('detail metadata is read-only and selection requires the explicit CTA', async () => {
  const f = await mount(state(), {id: source.source_document_id, source, loading: false});
  try {
    const text = JSON.stringify(f.tree.toJSON());
    for (const value of [source.doc_no, source.recipient.name, source.recipient.phone, source.recipient.address, 'Kho từ context'])
      expect(text).toContain(value);
    expect(f.tree.root.findAllByType(Input)).toHaveLength(0);
    expect(f.handlers.onSelect).not.toHaveBeenCalled();
    const choose = f.tree.root.findAllByType(P04Action).find(node => node.props.label === 'Chọn phiếu này')!;
    expect(choose.props.disabled).toBe(false);
    await act(async () => choose.props.onPress());
    expect(f.handlers.onSelect).toHaveBeenCalledTimes(1);
    expect(f.handlers.onSelect).toHaveBeenCalledWith(source.source_document_id);
  } finally {await f.close();}
});
test.each(['loading', 'denied', 'read-denied', 'pending', 'wrong-warehouse', 'wrong-id'] as const)
('detail cannot select when %s', async condition => {
  const s = state(), preview: P05SourcePreview = {id: source.source_document_id, source, loading: false};
  if (condition === 'loading') preview.loading = true;
  if (condition === 'denied') s.context!.permissions.record = false;
  if (condition === 'read-denied') s.context!.permissions.read = false;
  if (condition === 'pending') s.unknown = true;
  if (condition === 'wrong-warehouse') preview.source = {...source, warehouse_id: id(21)};
  if (condition === 'wrong-id') preview.id = id(22);
  const f = await mount(s, preview);
  try {
    const choose = f.tree.root.findAllByType(P04Action).find(node => node.props.label === 'Chọn phiếu này')!;
    expect(choose.props.disabled).toBe(true);
    await act(async () => choose.props.onPress());
    expect(f.handlers.onSelect).not.toHaveBeenCalled();
  } finally {await f.close();}
});
