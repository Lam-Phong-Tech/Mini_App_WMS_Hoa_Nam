import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {StyleSheet} from 'react-native';
import {ThemeProvider} from '../src/theme/ThemeProvider';
import {Text} from '../src/ui/Text';
import {Dialog} from '../src/ui/Dialog';
import {P13ReadableText} from '../src/features/notifications/P13NotificationPresentation';
import {P13QueueMetadata, P13WebQueueDetail} from '../src/features/notifications/P13WebQueuePresentation';
import {readP13HandoffOwner, type P13OwnerService} from '../src/features/notifications/p13HandoffOwner';
import {parseWebQueue, webQueueQuery} from '../src/services/wms/p13WebQueue';
import {parseQueueProjection} from '../src/services/wms/p13QueueProjection';
import {parseStockDetail, type Page, type Scan} from '../src/features/documents/p12/contract';
import {queueBody, scope} from './fixtures/beReleasedReads20261024';
import {queueProjection} from './fixtures/beQueueProjection20261104';
import * as p12 from './fixtures/p12Protocol';

const directoryName = 'Người tạo được xác minh · ' + 'Tên đầy đủ không bị rút gọn '.repeat(6);
const createdBy = p12.id(701);
let tree: Renderer.ReactTestRenderer | undefined;
const contents = () => JSON.stringify(tree!.toJSON());
async function mount(child: React.ReactElement) {
  await act(async () => {tree = Renderer.create(<ThemeProvider>{child}</ThemeProvider>);});
}
afterEach(async () => {await act(async () => tree?.unmount());tree = undefined;});

function fixture(rights = ['iam.user.view']) {
  const row = parseWebQueue(queueBody(), scope(), webQueueQuery()).items[0];
  row.created = {supplied: true, value: '2026-11-18T10:15:00Z'};
  const source = {...p12.stock(row.target.kind), id: row.target.id, created_by: createdBy,
    src_warehouse_id: row.target.warehouseId, dst_warehouse_id: row.target.warehouseId};
  const body = p12.detail(source, row.target.kind);
  Object.assign(body.meta.p12, {owner_projection_contract: 'p12-owner-projection-v1'});
  body.data.p12.owner_projection = {
    contract: 'p12-owner-projection-v1', revision: 'p12-owner-projection-r1',
    document_id: row.target.id, warehouse_id: row.target.warehouseId, source: row.target.kind.toUpperCase(),
    supplier: {status: 'NOT_SELECTED', id: null, name: null, name_status: 'NOT_SELECTED',
      version: null, recorded_at: null, source: null},
    creator: {actor_id: createdBy, source: 'stock_documents.created_by', display_name: null,
      display_name_status: 'HISTORICAL_SNAPSHOT_NOT_RECORDED', role: null,
      role_status: 'HISTORICAL_SNAPSHOT_NOT_RECORDED', current_display_name: directoryName,
      current_display_name_status: 'CURRENT_DIRECTORY_LABEL_NOT_HISTORICAL_SNAPSHOT',
      current_display_name_source: 'app_user.display_name'},
  };
  const document = parseStockDetail(body, row.target.kind, row.target.id, row.target.warehouseId,
    {origin: 'https://offline-p13.invalid', rights});
  const service: P13OwnerService = {
    scopeKey: () => 'verified-offline-owner-scope',
    detail: jest.fn(async () => document),
    scans: jest.fn(async () => ({items: [], paging: {page: 1, lastPage: 1, total: 0,
      perPage: 200, snapshotConsistent: false}, meta: {}} as Page<Scan>)),
  };
  return {row, document, service};
}

test('detail retains the canonical creator directory reference with its nonhistorical qualification and no additional reads', async () => {
  const f = fixture();
  expect(f.document.ownerProjection?.creator.current_display_name).toBe(directoryName);
  const owner = await readP13HandoffOwner(f.service, f.row, new AbortController().signal);
  await mount(<P13WebQueueDetail row={f.row} owner={owner} statusLabel="Waiting" />);
  expect(contents()).toContain(directoryName);
  expect(contents()).toContain('Người tạo · hiện tại');
  const metadata=tree!.root.findByProps({testID:'P13.queue.metadata'});
  expect(metadata.findAllByType(P13ReadableText).some(n=>n.props.text===directoryName)).toBe(true);
  expect(contents()).not.toContain('Tên danh bạ hiện tại của người tạo');
  expect(contents()).not.toContain('Không phải tên/vai trò tại thời điểm tạo.');
  expect(f.service.detail).toHaveBeenCalledTimes(1);
  expect(f.service.scans).toHaveBeenCalledTimes(1);
});

test('detail metadata retains the real line label and date/time without inventing values', async () => {
  const f = fixture();
  await mount(<P13WebQueueDetail row={f.row} statusLabel="Waiting" />);
  for (const value of ['Dòng chứng từ', '18/11/2026', '17:15']) {
    const visible = tree!.root.findAllByType(Text).find(n => n.props.children === value);
    expect(visible).toBeDefined();
    expect(visible!.props.numberOfLines).not.toBe(1);
  }
});

test.each([
  ['PX-20261123110658','PX-20261123','#110658'],
  ['PN-20261120161541','PN-20261120','#161541'],
  ['PX-20261123110658-REV2','PX-20261123110658-REV2',null],
])('detail preserves full canonical identity %s using only its own encoded timestamp',async(number,label,suffix)=>{
  const f=fixture();f.row.number={supplied:true,value:number};
  await mount(<P13WebQueueDetail row={f.row} statusLabel="Waiting" />);
  const labels=tree!.root.findAllByType(Text).map(n=>n.props.children);
  expect(labels).toContain(label);
  if(suffix)expect(contents()).toContain(suffix);else expect(contents()).not.toContain('#110658');
  expect(tree!.root.findAll(n=>n.props.accessibilityLabel==='Mã chứng từ '+number).length).toBeGreaterThan(0);
  expect(contents()).toContain('17:15');
  expect(contents()).not.toContain('#171500');
});

test('a long creator reference uses the existing full reader and stale owner identity removes it', async () => {
  const f = fixture(), owner = await readP13HandoffOwner(f.service, f.row, new AbortController().signal);
  await mount(<P13WebQueueDetail row={f.row} owner={owner} statusLabel="Waiting" />);
  const reader = tree!.root.findAllByType(P13ReadableText).find(n => n.props.text === directoryName);
  expect(reader).toBeDefined();
  const measured = reader!.findAll(n => typeof n.props.onTextLayout === 'function')[0];
  await act(async () => measured.props.onTextLayout({nativeEvent: {lines: [{}, {}, {}]}}));
  const button = reader!.findAll(n => typeof n.props.onPress === 'function' &&
    n.props.accessibilityLabel === 'Xem đầy đủ Tên hiện tại của người tạo')[0];
  expect(button).toBeDefined();
  await act(async () => button.props.onPress());
  expect(tree!.root.findAllByType(Dialog).some(n => n.props.visible)).toBe(true);
  expect(contents()).toContain(directoryName);
  const other = {...f.row, key: 'other-owner', target: {...f.row.target, id: p12.id(999)}};
  await act(async () => tree!.update(<ThemeProvider><P13WebQueueDetail row={other} owner={owner} statusLabel="Waiting" /></ThemeProvider>));
  expect(contents()).not.toContain(directoryName);
  expect(tree!.root.findAllByType(Dialog).some(n => n.props.visible)).toBe(false);
});

test.each(['REDACTED_PII_PERMISSION', 'SOURCE_UNAVAILABLE'])('explicit queue creator %s cannot be bypassed by the owner directory reference', async status => {
  const f = fixture(), wire = queueProjection();
  wire.read_target.path = '/api/v1/mini-app/' + f.row.target.kind + '-documents/' + f.row.target.id;
  wire.read_target.query.warehouse_id = f.row.target.warehouseId;
  wire.creator.actor_id = createdBy;
  wire.creator.display_name_availability = status;
  f.row.projection = parseQueueProjection(wire, f.row.target);
  const owner = await readP13HandoffOwner(f.service, f.row, new AbortController().signal);
  await mount(<P13WebQueueDetail row={f.row} owner={owner} statusLabel="Waiting" />);
  expect(contents()).not.toContain(directoryName);
});

test.each(['REDACTED_PII_PERMISSION', 'SOURCE_UNAVAILABLE'])('fresh queue creator %s also overrides an older owner projection', async status => {
  const f=fixture(),wire=queueProjection();
  wire.read_target.path='/api/v1/mini-app/'+f.row.target.kind+'-documents/'+f.row.target.id;
  wire.read_target.query.warehouse_id=f.row.target.warehouseId;wire.creator.actor_id=createdBy;
  wire.document_version=Number(f.document.source.version);
  const previous=parseQueueProjection(wire,f.row.target);
  f.service.detail=jest.fn(async()=>({...f.document,queueProjection:previous}));
  wire.creator.display_name_availability=status;f.row.projection=parseQueueProjection(wire,f.row.target);
  const owner=await readP13HandoffOwner(f.service,f.row,new AbortController().signal);
  await mount(<P13WebQueueDetail row={f.row} owner={owner} statusLabel="Waiting"/>);
  expect(contents()).not.toContain(directoryName);
  expect(contents()).toContain(status==='REDACTED_PII_PERMISSION'?'Được bảo vệ':'Nguồn tạm thời chưa sẵn sàng');
});

test('a recorded queue creator name has priority over a missing older owner snapshot and current directory label',async()=>{
  const f=fixture(),wire=queueProjection();
  wire.read_target.path='/api/v1/mini-app/'+f.row.target.kind+'-documents/'+f.row.target.id;
  wire.read_target.query.warehouse_id=f.row.target.warehouseId;wire.creator.actor_id=createdBy;
  wire.document_version=Number(f.document.source.version);
  const previous=parseQueueProjection(wire,f.row.target);if(!previous?.available)throw Error('fixture');
  f.service.detail=jest.fn(async()=>({...f.document,queueProjection:previous}));
  f.row.projection={...previous,creator:{...previous.creator,name:{supplied:true,value:'Tên lịch sử đã lưu'},capturedAt:'2026-11-18T00:00:00Z'}};
  const owner=await readP13HandoffOwner(f.service,f.row,new AbortController().signal);
  await mount(<P13WebQueueDetail row={f.row} owner={owner} statusLabel="Waiting"/>);
  expect(contents()).toContain('Tên lịch sử đã lưu');expect(contents()).not.toContain(directoryName);
  expect(contents()).not.toContain('Người tạo · hiện tại');
});

test.each([true, false])('directory reference stays separate from a missing snapshot and requires the same recorded actor: %s', async sameActor => {
  const f = fixture(), wire = queueProjection();
  wire.read_target.path = '/api/v1/mini-app/' + f.row.target.kind + '-documents/' + f.row.target.id;
  wire.read_target.query.warehouse_id = f.row.target.warehouseId;
  wire.creator.actor_id = sameActor ? createdBy : p12.id(702);
  f.row.projection = parseQueueProjection(wire, f.row.target);
  const owner = await readP13HandoffOwner(f.service, f.row, new AbortController().signal);
  await mount(<P13WebQueueDetail row={f.row} owner={owner} statusLabel="Waiting" />);
  expect(contents().includes(directoryName)).toBe(sameActor);
  expect(contents().includes('Chưa ghi nhận')).toBe(!sameActor);
  expect(f.row.projection?.available&&f.row.projection.creator.name.supplied).toBe(false);
});

test.each(['denied', 'redacted', 'wrong-creator'])('unverified creator reference stays unavailable: %s', async variant => {
  const f = fixture(variant === 'denied' ? [] : ['iam.user.view']);
  if (variant === 'redacted') f.document.source.free_text_redacted = true;
  if (variant === 'wrong-creator') f.document.source.created_by = p12.id(999);
  const owner = await readP13HandoffOwner(f.service, f.row, new AbortController().signal);
  owner.creator = 'UNVERIFIED_OWNER_ALIAS';
  await mount(<P13WebQueueDetail row={f.row} owner={owner} statusLabel="Waiting" />);
  expect(contents()).not.toMatch(/UNVERIFIED_OWNER_ALIAS/);
  expect(contents()).not.toContain(directoryName);
});

test('queue list metadata retains its existing compact owner-only layout', async () => {
  const f = fixture();
  await mount(<P13QueueMetadata row={f.row} />);
  const metadata = tree!.root.findByProps({testID: 'P13.queue.metadata'});
  expect(StyleSheet.flatten(metadata.props.style).flexDirection).toBe('row');
  expect(contents()).not.toContain(directoryName);
});
