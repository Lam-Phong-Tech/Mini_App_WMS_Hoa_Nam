/** Offline production-branch regressions: no JEST_WORKER_ID, real owner parser, fake GET transport. */
import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {apiClient} from '../src/api/client';
import {AppProviders} from '../src/app/App';
import {AppError} from '../src/errors/AppError';
import {clearSession, setSession} from '../src/auth/session';
import {createMemoryBackend, createStorage, setAppStorageForTesting} from '../src/storage/storage';
import {P08FilterDialog} from '../src/features/history/P08FilterDialog';
import {Dialog} from '../src/ui/Dialog';
import {Text} from '../src/ui/Text';
import {P23Readable, P23ListFilters} from '../src/features/history/P23Presentation';
import {context as baseContext, deferred, id, caseRow, envelope, pageMeta} from './fixtures/p09Mock';
import {p23NativeV4BatchFixture as p23BatchFixture, p23NativeV4DetailFixture as p23DetailFixture, p23NativeV4MetaFixture as p23MetaFixture} from './fixtures/p23NativeV4';
import {P23_V4_CONTRACT} from '../src/services/wms/p23V4Projection';
import {P23_LOOKUP_REVISION} from '../src/services/wms/p23LookupProjection';

// Capture the old module-level production branch, rather than accidentally testing its Jest-only path.
const workerId = process.env.JEST_WORKER_ID;
delete process.env.JEST_WORKER_ID;
const {P23WarrantySessionsScreen} = require('../src/features/history/P23WarrantySessionsScreen') as typeof import('../src/features/history/P23WarrantySessionsScreen');

let tree: Renderer.ReactTestRenderer | undefined;
type Query = Record<string, string | number>;
let requests: {path: string; query: Query}[];
let reply: (path: string, query: Query) => unknown | Promise<unknown>;
const listPath = '/api/v1/mini-app/scan-sessions';
const detailPath = '/api/v1/mini-app/history/scan-sessions/' + id(6);
const currentContext = () => {
  const c = baseContext();
  return {session: c.session, user: {...c.user!, display_name: 'VIEWER_NOT_SCANNER',
    permissions: [...c.user!.permissions!, 'history.read', 'inventory.view', 'inventory.trace']}};
};
const batch = (n = 6) => { const b = p23BatchFixture(); return {...b, sessionId: id(n),latestEvent:{...b.latestEvent,sessionId:id(n)}, batchNo: 'QA-BATCH-' + n, fieldSources: {...b.fieldSources, batchNo: {status: 'RECORDED', source: 'scan_batch.batch_no'}}}; };
const list = (n = 6, meta = {}) => ({success: true, data: [batch(n)], meta: {...p23MetaFixture(), ...meta}});
const detail = () => {
  const data = p23DetailFixture();
  return {...data, data: {...data.data, p23: {...data.data.p23,
    batch: {...data.data.p23.batch, batchNo: 'QA-BATCH-6', fieldSources: {...data.data.p23.batch.fieldSources, batchNo: {status: 'RECORDED', source: 'scan_batch.batch_no'}}}}}};
};
const textOf = (node: any): string => typeof node === 'string' || typeof node === 'number'
  ? String(node) : Array.isArray(node) ? node.map(textOf).join('|') : textOf(node?.children ?? '');
const text = () => textOf(tree!.toJSON());
const expectNoFixtures = () => expect(text()).not.toMatch(/PQ-202609|HN12345|XP-420B|Minh Anh|VIEWER_NOT_SCANNER/);
async function expandTechnicalIfPresent() {
  const b=tree?.root.findAll(n=>n.props.accessibilityLabel==='Thông tin kỹ thuật phiên quét'&&typeof n.props.onPress==='function'&&n.props.accessibilityState?.expanded===false)[0];
  if(b)await act(async()=>b.props.onPress());
}
async function mount(initialSessionId?: string, onBack = jest.fn()) {
  expect(process.env.JEST_WORKER_ID).toBeUndefined();
  await act(async () => {
    tree = Renderer.create(<AppProviders><P23WarrantySessionsScreen context={currentContext()}
      kind="sessions" initialSessionId={initialSessionId} onBack={onBack} onComponents={() => {}} /></AppProviders>);
  });
  await expandTechnicalIfPresent();
}
async function press(label: string) {
  const button = tree!.root.findAll(node => typeof node.props.onPress === 'function' &&
    (node.props.label === label || node.props.accessibilityLabel === label))[0];
  expect(button).toBeDefined();
  await act(async () => button.props.onPress());
  if(label!=='Thông tin kỹ thuật phiên quét')await expandTechnicalIfPresent();
}
beforeEach(() => {
  delete process.env.JEST_WORKER_ID;
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  clearSession();
  setSession(currentContext().session!);
  requests = [];
  reply = path => path === listPath ? list() : detail();
  jest.spyOn(apiClient, 'get').mockImplementation(async (path, options) => {
    if (path === '/api/v1/health') return {status: 200,
      data: {data: {build: {sha: '709744875a039178f432574ce1b59aaa3b42395c'}}},
      header: () => 'dev-test'} as any;
    const query = options?.query as Query;
    requests.push({path, query});
    // The real screen now opts into r3. Legacy r2 facts are unchanged by BE;
    // model only its explicit envelope revision, retaining all null/source guards.
    const response:any=await reply(path, query);
    const body={...response,meta:{...response.meta}};
    if(body.meta.contract===P23_V4_CONTRACT&&body.meta.revision==='p23-session-evidence-r2'){
      body.meta.revision=P23_LOOKUP_REVISION;
      body.data=body.data.map((row:any)=>({...row,revision:row.revision==='p23-session-evidence-r2'?P23_LOOKUP_REVISION:row.revision}));
    }
    if(body.meta.p23_contract===P23_V4_CONTRACT&&body.meta.p23_revision==='p23-session-evidence-r2'){
      body.meta.p23_revision=P23_LOOKUP_REVISION;
      const p23=body.data.p23;
      body.data={...body.data,p23:{...p23,revision:P23_LOOKUP_REVISION,batch:{...p23.batch,revision:P23_LOOKUP_REVISION}}};
    }
    return {status:200,data:body} as any;
  });
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  clearSession();
  jest.restoreAllMocks();
  if (workerId === undefined) delete process.env.JEST_WORKER_ID;
  else process.env.JEST_WORKER_ID = workerId;
});

test('non-Jest runtime reads the real collection and preserves unknown partial totals', async () => {
  reply = () => list(6, {coverage: 'PARTIAL_SOURCE', total: null, availableTotal: 1});
  await mount();
  expect(text()).toContain('QA-BATCH-6');
  expect(text().replace(/\|/g, '')).toContain('Tổng phiên: —');
  expect(requests).toEqual([{path: listPath, query: {per_page: 20, page: 1, date_mode: 'ALL', warehouse_id: id(3)}}]);
  const call = jest.mocked(apiClient.get).mock.calls.find(([path]) => path === listPath)!;
  expect(call[1]?.headers?.['X-Scan-Session-Contract']).toBe(P23_V4_CONTRACT);
  expectNoFixtures();
});

test('non-Jest v4 null batch number exposes only its verified canonical identity and scope loss removes it', async () => {
  reply = () => p23DetailFixture();
  await mount(id(6));
  expect(text().replace(/\|/g, '')).toContain('LS-20261015');
  expect(text()).toContain('#104557');
  const identity = tree!.root.findAllByType(Text).find(node => node.props.testID === 'P23.session.id')!;
  expect(identity).toBeDefined();
  expect(textOf(identity.children).replace(/\|/g, '')).toBe('90000000-0000-4000-8000-000000000006');
  expect(text()).toContain('Linh kiện đã xuất|—');
  expect(text()).toContain('—|Mã hợp lệ');
  expect(text()).not.toContain('VIEWER_NOT_SCANNER');
  expect(requests).toEqual([{path: detailPath, query: {limit: 20, warehouse_id: id(3)}}]);
  const call = jest.mocked(apiClient.get).mock.calls.find(([path]) => path === detailPath)!;
  expect(call[1]?.headers?.['X-Scan-Session-Contract']).toBe(P23_V4_CONTRACT);
  await act(async () => {
    clearSession();
    tree!.update(<AppProviders><P23WarrantySessionsScreen context={{session: undefined, user: undefined}}
      kind="sessions" initialSessionId={id(6)} onBack={() => {}} onComponents={() => {}} /></AppProviders>);
  });
  expect(text()).not.toContain('90000000-0000-4000-8000-000000000006');
  expect(text()).not.toContain('Phiên quét · 90000000');
  expect(tree!.root.findAllByType(Text).filter(node => node.props.testID === 'P23.session.id')).toHaveLength(0);
  expect(requests).toHaveLength(1);
});

test('non-Jest collection failure is visible and retry uses the same owner query', async () => {
  reply = () => {throw new AppError({kind: 'http', status: 503, message: 'QA collection unavailable'});};
  await mount();
  expect(text()).toContain('QA collection unavailable');
  expectNoFixtures();
  reply = () => list();
  await press('Tải lại dữ liệu');
  expect(text()).toContain('QA-BATCH-6');
  expect(text()).not.toContain('QA collection unavailable');
  expect(requests).toEqual([requests[0], requests[0]]);
});

test.each([404, 503])('non-Jest exact batch read %s stays an error and retries its canonical UUID', async status => {
  reply = () => {throw new AppError({kind: 'http', status, message: 'QA exact batch unavailable'});};
  await mount(id(6));
  expect(text()).toContain('QA exact batch unavailable');
  expectNoFixtures();
  reply = () => detail();
  await press('Tải lại dữ liệu');
  expect(text()).toContain('QA-BATCH-6');
  expect(text()).toContain('Đã phân giải');
  expect(text()).toContain('Chưa ghi nhận');
  expectNoFixtures();
  expect(requests.map(request => request.path)).toEqual([detailPath, detailPath]);
});

test.each(['PQ-0001', 'PQ-20260910111000', 'LS-20261128090532', id(6).slice(0, 8)])(
  'noncanonical batch %s is rejected without partial matching or a substitute session', async target => {
    await mount(target);
    expect(text()).toContain('Nguồn đọc chưa xác minh đúng hợp đồng hoặc định danh.');
    expect(requests).toEqual([]);
    expectNoFixtures();
  },
);

test('list opens only its canonical batch and an external detail Back returns to its caller', async () => {
  await mount();
  expect(text()).toContain('QA-BATCH-6');
  await press('Xem thông tin phiên quét');
  expect(requests.at(-1)?.path).toBe(detailPath);
  expect(text()).toContain('Linh kiện đã xuất|—');
  expectNoFixtures();
  await press('Về lịch sử phiên quét');
  expect(text()).toContain('QA-BATCH-6');
  await act(async () => tree!.unmount());
  tree = undefined;
  const back = jest.fn();
  await mount(id(6), back);
  const before = requests.length;
  await press('Quay lại');
  expect(back).toHaveBeenCalledTimes(1);
  expect(requests).toHaveLength(before);
});

test('collection paging and filters preserve source contracts and restart from page one', async () => {
  reply = (_path, query) => list(query.cursor ? 8 : 6, {total: 2, availableTotal: 2,
    hasMore: !query.cursor, nextCursor: query.cursor ? null : 'QA-list-cursor'});
  await mount();
  expect(text()).toContain('QA-BATCH-6');
  await press('Trang tiếp theo');
  expect(text()).toContain('QA-BATCH-6');
  expect(text()).toContain('QA-BATCH-8');
  expect(requests.at(-1)?.query).toMatchObject({cursor: 'QA-list-cursor'});
  const before = requests.length;
  await press('Nhập kho');
  expect(requests.slice(before).every(request => request.query.page === 1 && !request.query.cursor)).toBe(true);
  expect(requests.at(-1)?.query.source_type).toBe('RECEIPT_DOCUMENT');
  await act(async () => tree!.root.findByType(P23ListFilters).props.onKeywordChange('QA keyword'));
  await act(async () => tree!.root.findByType(P23ListFilters).props.onSubmit());
  await press('Bộ lọc ngày lịch sử');
  const visibleFilters=tree!.root.findAllByType(P08FilterDialog).filter(node=>node.props.visible);
  expect(visibleFilters).toHaveLength(1);
  await act(async () => visibleFilters[0].props.onApply({date_mode: 'RANGE', from: '2026-11-17', to: '2026-11-18'}));
  expect(requests.at(-1)?.query).toMatchObject({page: 1, keyword: 'QA keyword', source_type: 'RECEIPT_DOCUMENT',
    date_mode: 'RANGE', date_field: 'created_at', from: '2026-11-17', to: '2026-11-18'});
  expectNoFixtures();
});

test('missing owner permission cannot expose fixtures or dispatch a collection GET', async () => {
  const c = currentContext();
  c.user.permissions = c.user.permissions.filter(permission => permission !== 'inventory.view');
  await act(async () => {
    tree = Renderer.create(<AppProviders><P23WarrantySessionsScreen context={c} kind="sessions"
      onBack={() => {}} onComponents={() => {}} /></AppProviders>);
  });
  expect(text()).toContain('Chưa có quyền đọc nguồn này.');
  expect(requests).toEqual([]);
  expectNoFixtures();
});

test('private raw event fields fail the existing parser instead of hydrating replacement details', async () => {
  reply = () => {
    const response = detail();
    return {...response,data:{...response.data,p23:{...response.data.p23,events:[{...response.data.p23.events[0],rawCode:'PRIVATE_RAW'}]}}};
  };
  await mount(id(6));
  expect(text()).toContain('Dữ liệu phiên quét v4 chưa khớp nguồn đã xác minh.');
  expect(text()).not.toContain('PRIVATE_RAW');
  expectNoFixtures();
});

test('non-Jest event paging retains verified events on failure and retries the same event cursor', async () => {
  let fail = true;
  reply = (_path, query) => {
    if (query.cursor && fail) throw new AppError({kind: 'http', status: 503, message: 'QA events unavailable'});
    const response = detail();
    const eventId = id(query.cursor ? 8 : 7);
    const counts={...response.data.p23.counts,total:2,other:2,explicitRejected:1,statusTotals:{RESOLVED:1,REJECTED:1}};
    return {...response, data: {...response.data,
      events: [{...response.data.events[0], eventId, activityId: 'SCAN:' + eventId,
        status: query.cursor ? 'REJECTED' : 'RESOLVED'}],
      p23: {...response.data.p23,summary:{...response.data.p23.summary,explicitRejectedAttempts:{...response.data.p23.summary.explicitRejectedAttempts,value:1}},
        events: [{...response.data.p23.events[0], eventId, activityId: 'SCAN:' + eventId,
          status: query.cursor ? 'REJECTED' : 'RESOLVED', acceptanceStatus: query.cursor ? 'NOT_VERIFIED_ACCEPTANCE' : 'RESOLVED_NOT_ACCEPTED'}],
        batch: {...response.data.p23.batch,counts, summary: {...response.data.p23.batch.summary,
          explicitRejectedAttempts: {...response.data.p23.batch.summary.explicitRejectedAttempts, value: 1}}},
        counts}},
      meta: {...response.meta, total: 2, hasMore: !query.cursor,
        nextCursor: query.cursor ? null : 'QA-event-cursor'}};
  };
  await mount(id(6));
  expect(text()).toContain('Đã phân giải');
  await press('Trang sự kiện tiếp theo');
  expect(text()).toContain('QA events unavailable');
  expect(text()).toContain('Đang giữ kết quả của lần đọc trước.');
  expect(text()).toContain('Đã phân giải');
  fail = false;
  await press('Tải lại dữ liệu');
  expect(text()).toContain('Đã phân giải');
  expect(text()).toContain('Bị từ chối');
  expect(requests.map(request => request.query.cursor)).toEqual([undefined, 'QA-event-cursor', 'QA-event-cursor']);
  expect(requests.every(request => request.path === detailPath)).toBe(true);
  expectNoFixtures();
});

test('scope loss clears previously verified session rows without a viewer or sample-data replacement', async () => {
  await mount();
  expect(text()).toContain('QA-BATCH-6');
  await act(async () => {
    clearSession();
    tree!.update(<AppProviders><P23WarrantySessionsScreen context={{session: undefined, user: undefined}}
      kind="sessions" onBack={() => {}} onComponents={() => {}} /></AppProviders>);
  });
  expect(text()).not.toContain('QA-BATCH-6');
  expectNoFixtures();
});

const sourceReader = () => tree!.root.findAllByType(Dialog)
  .find(node => node.props.title === 'Thông tin nguồn')!;

test('R2 related document callback is exact and stale rendered callbacks cannot open after replacement or permission loss',async()=>{
 const c=currentContext();c.user.permissions=[...c.user.permissions,'documents.read','outbound.view'];
 const onOpen=jest.fn();
 reply=()=>{
  const body=detail(),link={kind:'OUTBOUND',id:id(14),number:'PX-R2-TEST',status:'SCANNING',version:null,warehouseId:id(3),relationStatus:'VERIFIED_OWNER_RELATION',statusSource:'CURRENT_OWNER_DOCUMENT',
   readTarget:{method:'GET',path:'/api/v1/mini-app/outbound-documents/'+id(14),query:{warehouse_id:id(3)},ownerPermissionRechecked:true},fieldSources:{version:{source:'CURRENT_OWNER_DOCUMENT_VERSION',status:'NOT_RECORDED'}}};
  body.data.p23.batch.primaryDocument=link;body.data.p23.batch.relatedDocuments=[link];body.data.p23.relatedDocuments=[link];return body;
 };
 await act(async()=>{tree=Renderer.create(<AppProviders><P23WarrantySessionsScreen context={c} kind="sessions" initialSessionId={id(6)} onBack={()=>{}} onComponents={()=>{}} onOpenDocument={onOpen}/></AppProviders>);});
 const held=tree!.root.findAll(n=>n.props.accessibilityLabel==='Xem chứng từ liên quan'&&typeof n.props.onPress==='function')[0].props.onPress;
 await act(async()=>held());expect(onOpen).toHaveBeenLastCalledWith({kind:'outbound',id:id(14),warehouseId:id(3)});
 await press('Tải lại dữ liệu');await act(async()=>held());expect(onOpen).toHaveBeenCalledTimes(1);
 const active=tree!.root.findAll(n=>n.props.accessibilityLabel==='Xem chứng từ liên quan'&&typeof n.props.onPress==='function')[0].props.onPress;
 c.user.permissions=c.user.permissions.filter(p=>p!=='documents.read');
 await act(async()=>active());expect(onOpen).toHaveBeenCalledTimes(1);
});

test.each([401, 403])('protected session reload %s removes both visible and retained private source-reader text', async status => {
  await mount(id(6));
  const pending = deferred<unknown>();
  reply = () => pending.promise;
  await press('Tải lại dữ liệu');
  await press('Đọc thông tin nguồn');
  expect(sourceReader().props.visible).toBe(true);
  expect(text()).toContain('OFFLINE-RAW');
  await act(async () => pending.reject(new AppError({kind: 'http', status, message: 'QA reader denied'})));
  expect(text()).toContain('QA reader denied');
  expect(sourceReader().props.visible).toBe(false);
  expect(sourceReader().props.message ?? '').not.toContain('OFFLINE-RAW');
  expect(text()).not.toContain('OFFLINE-RAW');
  reply = () => detail();
  await press('Tải lại dữ liệu');
  expect(sourceReader().props.visible).toBe(false);
  await press('Đọc thông tin nguồn');
  expect(sourceReader().props.visible).toBe(true);
  expect(text()).toContain('OFFLINE-RAW');
});

test('permitted same-owner 503 retention keeps the source reader usable', async () => {
  await mount(id(6));
  const pending = deferred<unknown>();
  reply = () => pending.promise;
  await press('Tải lại dữ liệu');
  await press('Đọc thông tin nguồn');
  await act(async () => pending.reject(new AppError({kind: 'http', status: 503, message: 'QA transient source failure'})));
  expect(text()).toContain('QA transient source failure');
  expect(text()).toContain('Đang giữ kết quả của lần đọc trước.');
  expect(sourceReader().props.visible).toBe(true);
  expect(sourceReader().props.message).toContain('OFFLINE-RAW');
});

test.each(['record', 'events'])('protected warranty %s failure invalidates an already-open source reader', async deniedPart => {
  let denied = false;
  jest.spyOn(apiClient, 'request').mockImplementation(async options => {
    if (options.path === '/api/v1/health') return {status: 200,
      data: {success: true, data: {build: {sha: '709744875a039178f432574ce1b59aaa3b42395c'}}},
      header: () => 'dev-test'} as any;
    const events = options.path.endsWith('/events');
    if (denied && (events ? deniedPart === 'events' : deniedPart === 'record'))
      throw new AppError({kind: 'http', status: 403, message: 'QA case source denied'});
    return {status: 200, data: events ? envelope([], {...pageMeta, total: 0})
      : envelope({...caseRow(), warranty_case_code: 'QA-PRIVATE-CASE'})} as any;
  });
  await act(async () => {
    tree = Renderer.create(<AppProviders><P23WarrantySessionsScreen context={currentContext()} kind="warranty"
      initialCaseId={id(4)} onBack={() => {}} onComponents={() => {}} /></AppProviders>);
  });
  await press('Đọc thông tin nguồn');
  expect(sourceReader().props.message).toContain('QA-PRIVATE-CASE');
  denied = true;
  await press('Tải lại dữ liệu');
  expect(text()).toContain('QA case source denied');
  expect(sourceReader().props.visible).toBe(false);
  expect(sourceReader().props.message ?? '').not.toContain('QA-PRIVATE-CASE');
});

test.each([null, 'CURRENT-RAW'])('successful session replacement clears the copied source reader before explicit reopen: %s', async rawCode => {
  await mount(id(6));
  const pending = deferred<unknown>();
  reply = () => pending.promise;
  await press('Tải lại dữ liệu');
  await press('Đọc thông tin nguồn');
  expect(sourceReader().props.message).toContain('OFFLINE-RAW');
  const previous = detail();
  const next = {...previous, data: {...previous.data, p23: {...previous.data.p23,
    events: [{...previous.data.p23.events[0], displayCode: rawCode,
      fieldSources: {...previous.data.p23.events[0].fieldSources,displayCode: {status: rawCode === null ? 'REDACTED_PERMISSION' : 'SAFE_PERSISTED_IDENTIFIER', source: 'scan_events.raw_code'}}}]}}};
  await act(async () => pending.resolve(next));
  expect(sourceReader().props.visible).toBe(false);
  expect(sourceReader().props.message ?? '').not.toContain('OFFLINE-RAW');
  expect(text()).not.toContain('OFFLINE-RAW');
  await press('Đọc thông tin nguồn');
  expect(sourceReader().props.visible).toBe(true);
  expect(sourceReader().props.message ?? '').not.toContain('OFFLINE-RAW');
  if (rawCode) expect(sourceReader().props.message).toContain(rawCode);
});

test('a successful same-value result also requires explicit reader reopen, without changing loading/503 retention', async () => {
  await mount(id(6));
  await press('Đọc thông tin nguồn');
  const pending = deferred<unknown>();
  reply = () => pending.promise;
  await press('Tải lại dữ liệu');
  expect(sourceReader().props.message).toContain('OFFLINE-RAW');
  expect(sourceReader().props.visible).toBe(true);
  await act(async () => pending.resolve(detail()));
  expect(sourceReader().props.visible).toBe(false);
  expect(sourceReader().props.message).toBeUndefined();
  await press('Đọc thông tin nguồn');
  expect(sourceReader().props.message).toContain('OFFLINE-RAW');
});

test('successful warranty source replacement removes the old source copy and reopens only current values', async () => {
  let code = 'PRIVATE-OLD-CASE';
  jest.spyOn(apiClient, 'request').mockImplementation(async options => options.path === '/api/v1/health' ? {status: 200,
    data: {success: true, data: {build: {sha: '709744875a039178f432574ce1b59aaa3b42395c'}}},
    header: () => 'dev-test'} as any : ({status: 200,
    data: options.path.endsWith('/events') ? envelope([], {...pageMeta, total: 0})
      : envelope({...caseRow(), warranty_case_code: code})} as any));
  await act(async () => {
    tree = Renderer.create(<AppProviders><P23WarrantySessionsScreen context={currentContext()} kind="warranty"
      initialCaseId={id(4)} onBack={() => {}} onComponents={() => {}} /></AppProviders>);
  });
  await press('Đọc thông tin nguồn');
  expect(sourceReader().props.message).toContain('PRIVATE-OLD-CASE');
  code = 'CURRENT-CASE';
  await press('Tải lại dữ liệu');
  expect(sourceReader().props.visible).toBe(false);
  expect(sourceReader().props.message ?? '').not.toContain('PRIVATE-OLD-CASE');
  await press('Đọc thông tin nguồn');
  expect(sourceReader().props.message).toContain('CURRENT-CASE');
});

test('successful current warranty event redaction purges its open full-value reader', async () => {
  const secret = 'PRIVATE_EVENT_TEXT_' + 'private '.repeat(24);
  const event = (redacted: boolean) => ({event_id: id(7), warranty_case_id: id(4),
    actor: {user_id: id(1), display_name: null}, event_at: '2026-11-18T03:00:00Z',
    from_status: null, to_status: 'RECEIVED', message: redacted ? null : secret, message_redacted: redacted});
  let events = async (): Promise<unknown> => envelope([event(false)], {...pageMeta, total: 1});
  jest.spyOn(apiClient, 'request').mockImplementation(async options => options.path === '/api/v1/health' ? {status: 200,
    data: {success: true, data: {build: {sha: '709744875a039178f432574ce1b59aaa3b42395c'}}},
    header: () => 'dev-test'} as any : ({status: 200,
    data: options.path.endsWith('/events') ? await events() : envelope(caseRow())} as any));
  await act(async () => {
    tree = Renderer.create(<AppProviders><P23WarrantySessionsScreen context={currentContext()} kind="warranty"
      initialCaseId={id(4)} onBack={() => {}} onComponents={() => {}} /></AppProviders>);
  });
  const pending = deferred<unknown>();
  events = () => pending.promise;
  await press('Tải lại dữ liệu');
  const value = tree!.root.findAllByType(P23Readable).find(node => node.props.label === 'nội dung sự kiện')!;
  const measure = value.findAllByType(Text).find(node => typeof node.props.onTextLayout === 'function')!;
  await act(async () => measure.props.onTextLayout({nativeEvent: {lines: [{}, {}, {}]}}));
  await press('Đọc đầy đủ nội dung sự kiện');
  expect(sourceReader().props.message).toContain('PRIVATE_EVENT_TEXT_');
  await act(async () => pending.resolve(envelope([event(true)], {...pageMeta, total: 1})));
  const currentValue = tree!.root.findAllByType(P23Readable).find(node => node.props.label === 'nội dung sự kiện')!;
  expect(currentValue.props.text).toBe('Nội dung được che theo quyền');
  expect(sourceReader().props.visible).toBe(false);
  expect(sourceReader().props.message ?? '').not.toContain('PRIVATE_EVENT_TEXT_');
  expect(text()).not.toContain('PRIVATE_EVENT_TEXT_');
});
