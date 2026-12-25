import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {Text as NativeText, StyleSheet} from 'react-native';
import {AppProviders} from '../src/app/App';
import {P12Screen} from '../src/features/documents/p12/P12Screen';
import {createP12Service} from '../src/features/documents/p12/service';
import {setSession, clearSession} from '../src/auth/session';
import {createStorage, createMemoryBackend, setAppStorageForTesting} from '../src/storage/storage';
import {resetHardwareBackForTest} from '../src/app/useHardwareBack';
import * as m from './fixtures/p12Protocol';

const currentName = 'CURRENT SELF NAME';
const referenceTime = '2026-11-18T03:24:00Z';
let tree;
const currentUser = () => ({
  id: m.actor, name: currentName, display_name: currentName,
  auth_session_id: m.session, active_warehouse_id: m.warehouse,
  warehouse_context: {status: 'READY'},
  available_warehouses: [{warehouse_id: m.warehouse, status: 'ACTIVE'}],
  permissions: m.context().rights,
});
beforeEach(() => {
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  clearSession();
  setSession({accessToken: 'offline', userId: m.actor, authSessionId: m.session, activeWarehouseId: m.warehouse});
  resetHardwareBackForTest();
});
afterEach(async () => {
  if (tree) await act(async () => tree.unmount());
  tree = undefined;
  clearSession();
});
async function mount(body, type = 'inbound', user = currentUser()) {
  const transport = m.mockTransport();
  transport.control.replace['/api/v1/mini-app/' + type + '-documents/' + body.data.id] = () => m.response(body,200,
    body.meta?.p12?.timeline_contract ? {'Vary':'X-P12-Timeline-Contract'} : {});
  transport.control.replace['/api/v1/users/' + m.id(101)] = () => m.response({data: {id: m.id(101), display_name: 'RENAMED DIRECTORY NAME'}});
  const client = {async get(path, options = {}) {
    const response = await transport.request('https://p12.invalid' + path + '?' + new URLSearchParams(options.query ?? {}),
      {method: 'GET', headers: {Authorization: 'Bearer offline'}, signal: options.signal});
    return {status: response.status, data: await response.json(), header: name => response.headers.get(name)};
  }};
  const api = createP12Service(() => ({user}), {client, origin: 'https://p12.invalid',
    ...(body.meta?.p12?.timeline_contract ? {timelineContract: body.meta.p12.timeline_contract} : {})});
  await act(async () => {
    tree = Renderer.create(<AppProviders><P12Screen service={api} user={user}
      initialDocument={{type, id: body.data.id, tab: 'events'}} onBack={() => {}} /></AppProviders>);
  });
  expect(transport.calls.every(call => call.method === 'GET')).toBe(true);
  return {api, transport};
}
function row(label) {
  const result = tree.root.findAll(node => {
    const style = StyleSheet.flatten(node.props.style);
    return style?.flexDirection === 'row' && style?.alignItems === 'stretch' &&
      node.findAllByType(NativeText).some(text => text.props.children === label);
  })[0];
  expect(result).toBeDefined();
  return result;
}
const textOf = node => JSON.stringify(node.findAllByType(NativeText).map(text => text.props.children));
const labelsOf = node => node.findAll(child => typeof child.props.accessibilityLabel === 'string')
  .map(child => child.props.accessibilityLabel);
const stockBody = (type, changes = {}) => m.detail({...m.stock(type, type === 'inbound' ? 10 : 11),
  status_history: [], item_matches: [], ...changes}, type);
const checkLabel = type => type === 'inbound' ? 'Kiểm tra sản phẩm' : 'Kiểm tra hàng xuất';
const sendLabel = type => type === 'inbound' ? 'Gửi phiếu lên Web' : 'Gửi phiếu xuất lên Web';

test.each(['inbound', 'outbound'].flatMap(type => ['scan_start', 'item_matches', 'submitted_at'].map(evidence => [type, evidence])))(
  '%s keeps pending checked/sent milestones pending despite %s reference evidence', async (type, evidence) => {
    const parent = type === 'inbound' ? m.business : m.outbound;
    const changes = evidence === 'scan_start'
      ? {status_history: [{id: m.id(90), stock_document_id: parent, action: 'scan_start', created_at: referenceTime, changed_by: m.actor}]}
      : evidence === 'item_matches' ? {item_matches: [{matched_at: referenceTime, matched_by: m.actor}]}
      : {submitted_at: referenceTime, submitted_by: m.actor};
    const body = stockBody(type, changes);
    const f = await mount(body, type);
    for (const label of [checkLabel(type), sendLabel(type)]) {
      expect(textOf(row(label))).toContain('Chờ xác minh nguồn');
      expect(textOf(row(label))).not.toContain('18/11/2026 10:24');
      expect(labelsOf(row(label))).toContain('Mốc chưa ghi nhận');
    }
    const detail = await f.api.detail(type, parent);
    expect(detail.p12.timeline.milestones.checked).toMatchObject({availability: 'SOURCE_MAPPING_PENDING', occurred_at: null, timestamp_source: null});
    expect(detail.p12.timeline.milestones.sent_to_web).toMatchObject({availability: 'SOURCE_MAPPING_PENDING', occurred_at: null, timestamp_source: null});
  },
);

test.each(['inbound', 'outbound'])('%s does not check off an unavailable checked milestone merely because posting is recorded', async type => {
  await mount(stockBody(type, {status: 'POSTED', posted_at: referenceTime}), type);
  expect(textOf(row(checkLabel(type)))).toContain('Chờ xác minh nguồn');
  expect(labelsOf(row(checkLabel(type)))).toContain('Mốc chưa ghi nhận');
  expect(labelsOf(row(checkLabel(type)))).not.toContain('Đã qua bước; chưa có sự kiện kiểm tra riêng');
  expect(textOf(row(type === 'inbound' ? 'Đã ghi sổ' : 'Đã ghi sổ xuất kho'))).toContain('18/11/2026 10:24');
});

test('a matching recorded creator ID may show an account reference but never a historical snapshot', async () => {
  await mount(stockBody('inbound', {created_by: m.actor}));
  expect(textOf(row('Tạo chứng từ'))).toContain(currentName);
  expect(labelsOf(row('Tạo chứng từ'))).toContain('Người thực hiện theo ID đã ghi nhận');
  expect(labelsOf(row('Tạo chứng từ'))).not.toContain('Người thực hiện tại thời điểm sự kiện');
});

test('a correct-ID renamed directory label never becomes the historical creation snapshot', async () => {
  const user = {...currentUser(), permissions: [...m.context().rights, 'iam.user.view']};
  const f = await mount(stockBody('inbound', {created_by: m.id(101)}), 'inbound', user);
  expect(f.transport.calls.some(call => call.path === '/api/v1/users/' + m.id(101))).toBe(true);
  expect(textOf(row('Tạo chứng từ'))).toContain('RENAMED DIRECTORY NAME');
  expect(labelsOf(row('Tạo chứng từ'))).toContain('Người thực hiện theo ID đã ghi nhận');
  expect(labelsOf(row('Tạo chứng từ'))).not.toContain('Người thực hiện tại thời điểm sự kiện');
});

function projectionBody() {
  const b = stockBody('inbound', {created_by: m.actor});
  b.meta.p12.owner_projection_contract = 'p12-owner-projection-v1';
  b.data.p12.owner_projection = {
    contract: 'p12-owner-projection-v1', revision: 'p12-owner-projection-r1', document_id: m.business,
    warehouse_id: m.warehouse, source: 'INBOUND',
    supplier: {status: 'NOT_RECORDED', id: null, name: null, name_status: 'NOT_RECORDED', version: null, recorded_at: null, source: null},
    creator: {actor_id: m.actor, source: 'stock_documents.created_by', display_name: null,
      display_name_status: 'HISTORICAL_SNAPSHOT_NOT_RECORDED', role: null, role_status: 'HISTORICAL_SNAPSHOT_NOT_RECORDED',
      current_display_name: 'OWNER CURRENT DIRECTORY LABEL', current_display_name_status: 'CURRENT_DIRECTORY_LABEL_NOT_HISTORICAL_SNAPSHOT',
      current_display_name_source: 'app_user.display_name'},
  };
  return b;
}
test.each([true, false])('owner projection historical absence remains truthful when directory reference permission is %s', async allowed => {
  const user = {...currentUser(), permissions: [...m.context().rights, ...(allowed ? ['iam.user.view'] : [])]};
  await mount(projectionBody(), 'inbound', user);
  expect(textOf(row('Tạo chứng từ'))).toContain(allowed?'OWNER CURRENT DIRECTORY LABEL':currentName);
  expect(textOf(row('Tạo chứng từ'))).not.toContain(allowed?currentName:'OWNER CURRENT DIRECTORY LABEL');
  expect(labelsOf(row('Tạo chứng từ'))).toContain('Người thực hiện theo ID đã ghi nhận');
  expect(labelsOf(row('Tạo chứng từ'))).not.toContain('Người thực hiện tại thời điểm sự kiện');
});

function futureBody(missingCreationName = false) {
  const b = stockBody('inbound', {created_by: m.actor});
  b.meta.p12.event_evidence_contract = 'p12-event-evidence-v2';
  const milestone = (key, index) => ({
    availability: 'RECORDED', event_key: key, event_id: m.id(200 + index), subject_type: 'stock_document',
    subject_id: m.business, warehouse_id: m.warehouse, document_version: 2,
    occurred_at: `2026-11-18T0${index}:00:00Z`, timestamp_source: 'stock_document_event_evidence.occurred_at',
    actor: {id: m.actor, name_snapshot: key === 'CREATED' && missingCreationName ? null : 'HISTORICAL ' + key,
      job_title_snapshot: null}, description: 'Recorded ' + key,
    snapshot_policy: 'FUTURE_EVENT_CAPTURE_NO_HISTORICAL_BACKFILL',
  });
  b.data.p12.event_evidence = {contract: 'p12-event-evidence-v2', semantics: 'PERSISTED_FUTURE_EVENTS_NOT_CURRENT_STATUS',
    milestones: {created: milestone('CREATED', 0), checked: milestone('CHECKED', 1), sent: milestone('SENT', 2)}};
  return b;
}
test('verified owner event proof retains each milestone time and its own historical actor snapshot', async () => {
  await mount(futureBody());
  for (const [label, name, time] of [['Tạo chứng từ', 'HISTORICAL CREATED', '18/11/2026 07:00'],
    ['Kiểm tra sản phẩm', 'HISTORICAL CHECKED', '18/11/2026 08:00'], ['Gửi phiếu lên Web', 'HISTORICAL SENT', '18/11/2026 09:00']]) {
    expect(textOf(row(label))).toContain(name);
    expect(textOf(row(label))).toContain(time);
    expect(labelsOf(row(label))).toContain('Người thực hiện tại thời điểm sự kiện');
  }
});
test('a missing historical snapshot cannot borrow the same actors name from a different event', async () => {
  await mount(futureBody(true));
  expect(textOf(row('Tạo chứng từ'))).not.toContain('HISTORICAL CHECKED');
  expect(textOf(row('Tạo chứng từ'))).not.toContain('HISTORICAL SENT');
  expect(textOf(row('Tạo chứng từ'))).toContain(currentName);
  expect(labelsOf(row('Tạo chứng từ'))).toContain('Người thực hiện theo ID đã ghi nhận');
  expect(labelsOf(row('Tạo chứng từ'))).not.toContain('Người thực hiện tại thời điểm sự kiện');
});

test.each(['inbound','outbound'])('%s retains a verified persisted submission when the optional future event is absent', async type => {
  const b=stockBody(type,{status:'POSTED',posted_at:referenceTime});
  b.meta.p12.event_evidence_contract='p12-event-evidence-v2';
  b.data.p12.event_evidence={contract:'p12-event-evidence-v2',semantics:'PERSISTED_FUTURE_EVENTS_NOT_CURRENT_STATUS',
    milestones:Object.fromEntries(['CREATED','CHECKED','SENT'].map(key=>[key.toLowerCase(),{
      availability:'NOT_RECORDED',event_key:key,event_id:null,subject_type:'stock_document',subject_id:b.data.id,
      warehouse_id:m.warehouse,document_version:null,occurred_at:null,timestamp_source:null,actor:null,description:null,
      snapshot_policy:'FUTURE_EVENT_CAPTURE_NO_HISTORICAL_BACKFILL'}]))};
  b.meta.p12.timeline_contract='p12-timeline-handoff-v1';
  b.data.p12.timeline.contract='p12-timeline-handoff-v1';
  b.data.p13={current_handoff_availability:'RECORDED',current_handoff:{contract:'p13-web-post-queue-v1',
    warehouse_id:m.warehouse,source:'mini_app_web_post_handoffs+stock_documents.status',document_version_at_record:2,submitted_at:referenceTime}};
  b.data.p12.timeline.milestones.sent_to_web={availability:'RECORDED',occurred_at:referenceTime,
    timestamp_source:'mini_app_web_post_handoffs.submitted_at',event_id:null,actor:null,
    actor_status:'NOT_RECORDED_IN_HANDOFF_SOURCE',description:null,description_status:'NOT_RECORDED_IN_HANDOFF_SOURCE',
    evidence_kind:'PERSISTED_SUBMISSION_INTENT_NOT_CURRENT_WAITING_OR_DELIVERY_ACK',
    source_record:{table:'mini_app_web_post_handoffs',document_id:b.data.id,warehouse_id:m.warehouse,document_version_at_record:2}};
  const f=await mount(b,type);
  expect(textOf(row(sendLabel(type)))).toContain('18/11/2026 10:24');
  expect(labelsOf(row(sendLabel(type)))).toContain('Mốc đã ghi nhận');
  expect(textOf(row(checkLabel(type)))).toContain('18/11/2026 10:24');
  expect(textOf(row(checkLabel(type)))).toContain(' (tham chiếu lúc gửi Web)');
  expect(labelsOf(row(checkLabel(type)))).toContain('Mốc chưa ghi nhận');
  expect(textOf(row(sendLabel(type)))).not.toContain(currentName);
  const d=await f.api.detail(type,b.data.id);
  expect(d.p12.status.canonical).toBe('POSTED');
  expect(d.p12.status.waiting_for_web).toBeNull();
  expect(d.p12.event_evidence.milestones.sent.availability).toBe('NOT_RECORDED');
});

test('real scan history stays readable as a separate source event without a directory-as-history actor claim', async () => {
  const body = stockBody('inbound', {created_by: m.actor, status_history: [{id: m.id(90), stock_document_id: m.business,
    action: 'scan_start', changed_by: m.actor, created_at: referenceTime}]});
  await mount(body);
  const trigger = tree.root.findAllByProps({accessibilityLabel: 'Xem lịch sử chi tiết'}).find(node => typeof node.props.onPress === 'function');
  expect(trigger).toBeDefined();
  await act(async () => trigger.props.onPress());
  const view = JSON.stringify(tree.toJSON());
  expect(view).toContain('Bắt đầu quét sản phẩm');
  expect(view).toContain('18/11/2026 10:24');
  expect(view).toContain('Người thực hiện: ' + currentName + ' (tên tài khoản hiện tại)');
  expect(view).not.toContain('Người thực hiện tại thời điểm sự kiện');
});

test.each(['inbound','outbound'])('%s shows owned capture or match information plus the actual Web result without inventing missing events',async type=>{
  const parent=type==='inbound'?m.business:m.outbound;
  const postAction=type==='inbound'?'post_receipt':'post_issue';
  const body=stockBody(type,{status:'POSTED',posted_at:referenceTime,status_history:[{id:m.id(90),stock_document_id:parent,
    action:postAction,to_status:'POSTED',changed_by:m.actor,created_at:referenceTime}]});
  body.meta.p12.scan_activity_reference_contract='p12-scan-activity-reference-v1';
  body.data.p12.scan_activity_reference={contract:'p12-scan-activity-reference-v1',document_id:parent,warehouse_id:m.warehouse,
    source:type.toUpperCase(),availability:'RECORDED',total:1,entries:[{id:m.id(710),line_id:m.id(711),scan_event_id:m.id(712),
      kind:type==='inbound'?'CAPTURE':'MATCH',occurred_at:'2026-11-18T03:23:43.639025Z',
      timestamp_source:type==='inbound'?'inbound_scan_entries.captured_at':'outbound_item_matches.matched_at',
      actor_id:m.id(101),actor_field:type==='inbound'?'captured_by':'matched_by',current_actor_name:'ACTUAL RECORDED CHECKER',
      actor_name_status:'CURRENT_DIRECTORY_FOR_RECORDED_ID'}]};
  const user={...currentUser(),permissions:[...m.context().rights,'iam.user.view']};
  const f=await mount(body,type,user);
  const checked=row(checkLabel(type)),sent=row(sendLabel(type));
  expect(textOf(checked)).toContain('18/11/2026 10:23');
  expect(textOf(checked)).toContain('ACTUAL RECORDED CHECKER');
  expect(textOf(checked)).not.toContain('Chờ xác minh nguồn');
  expect(textOf(sent)).toContain('Web đã ghi sổ');
  expect(textOf(sent)).toContain('18/11/2026 10:24');
  expect(textOf(sent)).toContain(currentName);
  expect(textOf(sent)).toContain('Thời điểm gửi riêng chưa được ghi nhận.');
  expect(labelsOf(checked)).toContain('Mốc chưa ghi nhận');
  expect(labelsOf(sent)).toContain('Mốc chưa ghi nhận');
  const decoded=await f.api.detail(type,parent);
  expect(decoded.p12.timeline.milestones.checked.availability).toBe('SOURCE_MAPPING_PENDING');
  expect(decoded.p12.timeline.milestones.sent_to_web.availability).toBe('SOURCE_MAPPING_PENDING');
});
