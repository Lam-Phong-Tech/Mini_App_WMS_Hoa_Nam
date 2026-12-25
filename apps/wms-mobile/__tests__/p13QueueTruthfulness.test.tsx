/** Offline DTO/component regression checks only; no live acceptance evidence. */
import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {ThemeProvider} from '../src/theme/ThemeProvider';
import {P13QueueMetadata, P13WebQueueDetail, P13WebQueueRow} from '../src/features/notifications/P13WebQueuePresentation';
import type {P13HandoffOwner} from '../src/features/notifications/p13HandoffOwner';
import {parseWebQueue, webQueueQuery, type WebQueueRow} from '../src/services/wms/p13WebQueue';
import {parseQueueProjection} from '../src/services/wms/p13QueueProjection';
import {parseStockDetail, type Page, type Scan} from '../src/features/documents/p12/contract';
import {productGroups} from '../src/features/documents/p12/products';
import {clearSession, setSession} from '../src/auth/session';
import {createMemoryBackend, createStorage, setAppStorageForTesting} from '../src/storage/storage';
import {queueBody, scope, actor, session, warehouse} from './fixtures/beReleasedReads20261024';
import {queueProjection} from './fixtures/beQueueProjection20261104';
import * as p12 from './fixtures/p12Protocol';

let tree: Renderer.ReactTestRenderer | undefined;
const textOf = (node: any): string => typeof node === 'string' || typeof node === 'number'
  ? String(node) : Array.isArray(node) ? node.map(textOf).join('|') : textOf(node?.children ?? '');
const text = () => textOf(tree!.toJSON());
const metadata = () => textOf(tree!.root.findAll(n => n.props.testID === 'P13.queue.metadata')[0]);
async function mount(child: React.ReactElement) {
  await act(async () => {tree = Renderer.create(<ThemeProvider>{child}</ThemeProvider>);});
}
beforeEach(() => {
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  setSession({accessToken: 'ordinary-offline-test-token', userId: actor, authSessionId: session,
    activeWarehouseId: warehouse, userName: 'VIEWER_NOT_DOCUMENT_CREATOR'});
});
afterEach(async () => {
  await act(async () => tree?.unmount());
  tree = undefined;
  clearSession();
});
function row() {
  return parseWebQueue(queueBody(), scope(), webQueueQuery()).items[0];
}
function wireFor(record: WebQueueRow) {
  const wire = queueProjection();
  wire.read_target.path = '/api/v1/mini-app/' + record.target.kind + '-documents/' + record.target.id;
  wire.read_target.query.warehouse_id = record.target.warehouseId;
  return wire;
}
function projected(status: 'SOURCE_UNAVAILABLE' | 'REDACTED_PII_PERMISSION' | 'NOT_RECORDED') {
  const record = row();
  const wire = wireFor(record);
  wire.creator.display_name_availability = status;
  record.projection = parseQueueProjection(wire, record.target);
  return record;
}
function ownerFor(record: WebQueueRow): P13HandoffOwner {
  const source = {...p12.stock(), id: record.target.id, dst_warehouse_id: record.target.warehouseId,
    src_warehouse_id: record.target.warehouseId};
  return {document: parseStockDetail(p12.detail(source, record.target.kind), record.target.kind,
    record.target.id, record.target.warehouseId), lineCount: null, creator: null, creatorNote: null};
}
function products(record: WebQueueRow, entries: {quantity: number | null; unit: string | null}[], complete = true) {
  const items: Scan[] = entries.map((entry, index) => ({id: p12.id(100 + index), document_id: record.target.id,
    sku_id: p12.id(200 + index), sku_code: 'SKU-' + index, sku_name: 'Recorded item ' + index,
    raw_code: null, serial_number: null, ...entry}));
  const page: Page<Scan> = {items, paging: {total: items.length + (complete ? 0 : 1), page: 1,
    perPage: 200, lastPage: complete ? 1 : 2, snapshotConsistent: false}, meta: {},
    summary: {...p12.summary(items), coverage: 'CURRENT_QUERY'}};
  return productGroups(page);
}

test.each(['SOURCE_UNAVAILABLE', 'REDACTED_PII_PERMISSION', 'NOT_RECORDED'] as const)(
  'queue card without owner respects creator %s instead of viewer or raw aliases', async status => {
    const record = projected(status);
    await mount(<P13WebQueueRow row={record} busy={false} onPress={() => {}} />);
    expect(text()).not.toMatch(/VIEWER_NOT_DOCUMENT_CREATOR|UNVERIFIED_ROW_CREATOR|UNVERIFIED_ACTOR/);
    expect(metadata()).toContain(status === 'SOURCE_UNAVAILABLE' ? 'Nguồn tạm thời chưa sẵn sàng'
      : status === 'REDACTED_PII_PERMISSION' ? 'Được bảo vệ' : 'Đang tải…');
  },
);

test('untyped creator aliases cannot bypass a redacted creator field', async () => {
  const record = projected('REDACTED_PII_PERMISSION');
  Object.assign(record, {created_by: 'UNVERIFIED_ROW_CREATOR', actor_name: 'UNVERIFIED_ACTOR'});
  await mount(<P13WebQueueRow row={record} busy={false} onPress={() => {}} />);
  expect(text()).not.toMatch(/VIEWER_NOT_DOCUMENT_CREATOR|UNVERIFIED_ROW_CREATOR|UNVERIFIED_ACTOR/);
  expect(metadata()).toContain('Được bảo vệ');
});

test('legacy queue without creator or line-count projection stays unknown', async () => {
  await mount(<P13WebQueueRow row={row()} busy={false} onPress={() => {}} />);
  expect(metadata()).not.toContain('VIEWER_NOT_DOCUMENT_CREATOR');
  expect(metadata()).toContain('—|Dòng chứng từ');
});

test.each(['SOURCE_UNAVAILABLE', 'REDACTED_PII_PERMISSION'] as const)(
  'owner supplement cannot override an explicit unavailable/redacted creator field: %s', async status => {
    const record = projected(status), owner = ownerFor(record);
    owner.document.queueProjection = record.projection;
    owner.creator = 'CURRENT_DIRECTORY_NAME';
    await mount(<P13WebQueueDetail row={record} owner={owner} statusLabel="Waiting" />);
    expect(metadata()).not.toMatch(/CURRENT_DIRECTORY_NAME|VIEWER_NOT_DOCUMENT_CREATOR/);
    expect(metadata()).toContain(status === 'SOURCE_UNAVAILABLE' ? 'Nguồn tạm thời chưa sẵn sàng' : 'Được bảo vệ');
  },
);

test('authorized owner creator snapshot remains distinct from the viewer', async () => {
  const record = projected('REDACTED_PII_PERMISSION'), owner = ownerFor(record), wire = wireFor(record);
  Object.assign(wire.creator, {availability: 'SNAPSHOT_RECORDED', display_name: 'Recorded creator',
    display_name_availability: 'SNAPSHOT_RECORDED', snapshot_source: 'stock_document_event_evidence:CREATED',
    event_id: p12.id(501), captured_at: '2026-11-04T04:00:00Z'});
  Object.assign(wire, {owner_snapshot: {document_version: 0, canonical_status: 'SCANNING',
    comparison: 'VERSION_AND_STATUS_MATCH', semantics: 'MAY_BE_CACHED_OTHER_OWNER_FIELDS_NOT_REFRESHED'}});
  owner.document.queueProjection = parseQueueProjection(wire, record.target, {mode: 'owner',
    rights: ['iam.user.view'], ownerVersion: 0, ownerStatus: 'SCANNING', currentStatus: 'SCANNING'});
  await mount(<P13QueueMetadata row={record} owner={owner} />);
  expect(text()).toContain('Recorded creator');
  expect(text()).not.toContain('VIEWER_NOT_DOCUMENT_CREATOR');
});

test('owner privacy redaction is honored before displaying creator text', async () => {
  const record = row(), owner = ownerFor(record);
  owner.document.source.free_text_redacted = true;
  owner.creator = 'HIDDEN_CREATOR_MUST_NOT_APPEAR';
  await mount(<P13QueueMetadata row={record} owner={owner} />);
  expect(text()).not.toContain('HIDDEN_CREATOR_MUST_NOT_APPEAR');
  expect(text()).toContain('Được bảo vệ');
});

test.each([0, 7])('authoritative queue line count %s is not replaced by a guessed count', async count => {
  const record = row(), wire = wireFor(record);
  wire.line_count = count;
  wire.quantity_summary.by_unit = count === 0 ? [] : [{...wire.quantity_summary.by_unit[0], line_count: count}];
  record.projection = parseQueueProjection(wire, record.target);
  await mount(<P13QueueMetadata row={record} />);
  expect(metadata()).toContain(count + '|Dòng chứng từ');
});

test.each([true, false])('null/incomplete group quantities never become one product (complete=%s)', async complete => {
  const record = row(), owner = ownerFor(record);
  owner.products = products(record, [{quantity: complete ? null : 4, unit: 'kg'}], complete);
  expect(owner.products.groups[0].quantity).toBeNull();
  await mount(<P13WebQueueDetail row={record} owner={owner} statusLabel="Waiting" />);
  expect(metadata()).toContain('—|Dòng chứng từ');
  expect(metadata()).not.toMatch(/\d+ sản phẩm/);
  expect(text()).toContain('SKU-0|—|kg');
});

test('mixed-unit quantities remain separate and never form a product total', async () => {
  const record = row(), owner = ownerFor(record);
  owner.lineCount = 13;
  owner.products = products(record, [{quantity: 2, unit: 'kg'}, {quantity: 4, unit: 'Hộp'}]);
  await mount(<P13WebQueueDetail row={record} owner={owner} statusLabel="Waiting" />);
  expect(metadata()).toContain('13|Dòng chứng từ');
  expect(metadata()).not.toMatch(/6 sản phẩm|sản phẩm/);
  expect(text()).toContain('SKU-0|2|kg');
  expect(text()).toContain('SKU-1|4|Hộp');
});

test('known owner quantity zero and its actual unit are preserved', async () => {
  const record = row(), owner = ownerFor(record);
  owner.lineCount = 0;
  owner.products = products(record, [{quantity: 0, unit: 'Lít'}]);
  await mount(<P13WebQueueDetail row={record} owner={owner} statusLabel="Waiting" />);
  expect(metadata()).toContain('0|Dòng chứng từ');
  expect(text()).toContain('SKU-0|0|Lít');
});

test('unknown owner unit is not replaced by Cái', async () => {
  const record = row(), owner = ownerFor(record);
  owner.products = products(record, [{quantity: 5, unit: null}]);
  await mount(<P13WebQueueDetail row={record} owner={owner} statusLabel="Waiting" />);
  expect(text()).toContain('SKU-0|—|—');
  expect(text()).not.toContain('Cái');
});

test('projection quantities preserve planned/scanned completeness and unknown units separately', async () => {
  const record = row(), wire = wireFor(record);
  Object.assign(wire.quantity_summary, {unit_complete: false, unknown_unit_line_count: 2, unit_availability: 'PARTIAL',
    by_unit: [{...wire.quantity_summary.by_unit[0], unit: null, sku_id_when_unit_unknown: p12.id(200),
      planned_quantity: 5, scanned_quantity: null}]});
  record.projection = parseQueueProjection(wire, record.target);
  await mount(<P13WebQueueDetail row={record} statusLabel="Waiting" />);
  expect(text()).not.toContain('Cái');
  expect(text()).toContain('Kế hoạch: 5');
  expect(text()).toContain('Đã quét: —');
  expect(metadata()).toContain('2|Dòng chứng từ');
});

test('unit summaries do not claim a SKU count or collapse distinct quantities', async () => {
  const record = row(), wire = wireFor(record);
  Object.assign(wire.quantity_summary, {mixed_units: true, by_unit: [
    {...wire.quantity_summary.by_unit[0], line_count: 1, unit: 'kg', planned_quantity: 0, scanned_quantity: 2, scanned_quantity_complete: true},
    {...wire.quantity_summary.by_unit[0], line_count: 1, unit: 'Hộp', planned_quantity: 7, scanned_quantity: null},
  ]});
  record.projection = parseQueueProjection(wire, record.target);
  await mount(<P13WebQueueDetail row={record} statusLabel="Waiting" />);
  expect(text()).not.toContain('(2 SKU)');
  expect(text()).toContain('Kế hoạch: 0');
  expect(text()).toContain('Đã quét: 2');
  expect(text()).toContain('kg');
  expect(text()).toContain('Kế hoạch: 7');
  expect(text()).toContain('Đã quét: —');
  expect(text()).toContain('Hộp');
});

test.each([0,2])('SKU heading counts complete distinct identified groups, including known empty=%s',async count=>{
  const record=row(),owner=ownerFor(record);
  owner.products=products(record,Array.from({length:count},()=>({quantity:1,unit:'cái'})));
  await mount(<P13WebQueueDetail row={record} owner={owner} statusLabel="Waiting" />);
  expect(text()).toContain(`Danh sách hàng hóa (${count} SKU)`);
});
test.each(['incomplete','unknown-sku'] as const)('SKU heading never turns %s scan evidence into a complete SKU total',async variant=>{
  const record=row(),owner=ownerFor(record);
  owner.products=products(record,[{quantity:1,unit:'cái'}],variant!=='incomplete');
  if(variant==='unknown-sku')owner.products.groups[0].skuId=null;
  await mount(<P13WebQueueDetail row={record} owner={owner} statusLabel="Waiting" />);
  expect(text()).toContain('Danh sách hàng hóa');
  expect(text()).not.toMatch(/Danh sách hàng hóa \(\d+ SKU\)/);
});
