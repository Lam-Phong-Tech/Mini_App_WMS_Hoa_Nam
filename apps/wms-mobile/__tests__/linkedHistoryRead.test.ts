// Isolated contract fixtures; no live calls and no stock changes.
import {
  createLinkedHistoryRead,
  linkedHistoryQuery,
  type ResumeTask,
} from '../src/services/wms/linkedHistoryRead';
import { context, id, deferred } from './fixtures/p09Mock';
import {
  p23BatchFixture,
  p23MetaFixture,
  p23CountsFixture,
  p23DetailFixture,
} from './fixtures/p23V3';
import {p23NativeV4BatchFixture,p23NativeV4MetaFixture,p23NativeV4DetailFixture} from './fixtures/p23NativeV4';
import { clearSession, setSession } from '../src/auth/session';
import {
  createMemoryBackend,
  createStorage,
  setAppStorageForTesting,
} from '../src/storage/storage';
const sha = '709744875a039178f432574ce1b59aaa3b42395c';
function ctx() {
  const c = context();
  return {
    session: c.session,
    user: {
      ...c.user!,
      permissions: [
        ...c.user!.permissions!,
        'history.read',
        'inventory.view',
        'inventory.trace',
      ],
    },
  };
}
const task = () => ({
  document_id: id(8),
  document_kind: 'STAGING_DRAFT',
  scan_session_id: id(9),
  warranty_case_id: id(10),
  actor_id: id(1),
  auth_session_id: id(2),
  warehouse_id: id(3),
  operation: 'COMPONENT_ISSUE',
  version: 2,
  status: 'RECORDED',
  codes_validated: false,
  scan_evidence_persisted: false,
  mutation_exposed: false,
  resume_policy: 'OPEN_EXISTING_RESULT',
  codes: [{ raw_code: 'Unvalidated input', quantity: null, scan_source: null }],
  form: {
    p19: {
      contract: 'p19-component-issue-linked-v1',
      warranty_case_id: id(10),
    },
  },
  snapshot_shape_valid: false,
  case_status: 'CHECKING',
  case_allows_issue: true,
  owner_revalidation_required: true,
  stock_effect: 'NONE',
  read_stock_effect: 'NONE',
  summary: {
    code_count: 1,
    quantity_total: null,
    basis: 'UNVALIDATED_PERSONAL_SNAPSHOT',
  },
  business_document_id: id(11),
  business_link_present: true,
  business_status: 'POSTED',
  business_detail_path: '/api/v1/mini-app/warranty-component-issues/' + id(11),
  business_version: 3,
  document_no: 'XLK-offline',
  posted_at: null,
  can_open_business: true,
  last_request_id: id(12),
  last_command: 'RECORD',
});
const taskMeta = {
  contract: 'mini-app-p03-v1',
  resume_contract: 'p21-component-resume-v1',
  actor_id: id(1),
  auth_session_id: id(2),
  warehouse_id: id(3),
  mutation_exposed: false,
  total: 7,
  page: 1,
  per_page: 20,
  last_page: 1,
  has_more: false,
};
function harness(
  reply: (path: string, options: any) => unknown,
  healthSha = sha,
) {
  const get = jest.fn(async (path: string, options: any) =>
    path === '/api/v1/health'
      ? {
          status: 200,
          data: { data: { build: { sha: healthSha } } },
          header: (name: string) =>
            name === 'X-WMS-Deployment-Tier' ? 'dev-test' : undefined,
        }
      : { status: 200, data: await reply(path, options) },
  );
  return { get, api: createLinkedHistoryRead(ctx, { get } as any) };
}
beforeEach(() => {
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  clearSession();
  setSession(context().session!);
});
afterEach(() => {
  clearSession();
  jest.restoreAllMocks();
});






test.each([
  { resume_policy: 'AUTO_POST' },
  { business_detail_path: '/other/' + id(11) },
  { business_version: 0 },
  { snapshot_shape_valid: true },
  {
    summary: {
      code_count: 1,
      quantity_total: 1,
      basis: 'UNVALIDATED_PERSONAL_SNAPSHOT',
    },
  },
  { can_open_business: false },
])(
  'P21 rejects unverified quantity, policy and business-link claims: %j',
  async extra => {
    const h = harness(() => ({
      success: true,
      data: [{ ...task(), ...extra }],
      meta: taskMeta,
    }));
    await expect(h.api.tasks()).rejects.toThrow();
  },
);

test('P21 whitelists private code fields and preserves incomplete snapshot without fabricated quantity', async () => {
  const h = harness(() => ({
    success: true,
    data: [
      {
        ...task(),
        codes: [
          {
            raw_code: 'original',
            quantity: null,
            scan_source: null,
            customer_phone: 'SHOULD NOT LEAK',
          },
        ],
      },
    ],
    meta: taskMeta,
  }));
  const result = await h.api.tasks();
  expect(result.items[0].quantity).toBeNull();
  expect(result.items[0].codes).toEqual([
    { raw_code: 'original', quantity: null, scan_source: null },
  ]);
});
test('P21 keeps staging/business identity and nullable snapshot quantity separate', async () => {
  const h = harness(() => ({ success: true, data: [task()], meta: taskMeta })),
    r = await h.api.tasks();
  expect(r.total).toBe(7);
  expect(r.items[0]).toMatchObject({
    id: id(8),
    businessId: id(11),
    version: 2,
    businessVersion: 3,
    quantity: null,
    postedAt: null,
  });
  expect(h.get.mock.calls[1][1]).toMatchObject({
    headers: { 'X-Component-Resume-Contract': 'p21-component-resume-v1' },
    query: {
      warehouse_id: id(3),
      operation: 'COMPONENT_ISSUE',
      page: 1,
      per_page: 20,
    },
  });
  expect(h.get.mock.calls[1][1].headers['Idempotency-Key']).toBeUndefined();
});
test('P21 UNKNOWN remains CHECK_ONLY; wrong original receipt cannot mean success', async () => {
  const h = harness(() => ({
    success: true,
    data: {
      outcome: 'UNKNOWN',
      receipt: null,
      response: null,
      p21_recovery_policy: 'CHECK_ONLY',
      may_create_new_request: false,
    },
    meta: taskMeta,
  }));
  const t = { id: id(8), scanSessionId: id(9) } as ResumeTask;
  expect((await h.api.taskRequest(t, id(12), 'RECORD')).outcome).toBe(
    'UNKNOWN',
  );
  expect(h.get.mock.calls[1][1].query).toEqual({
    warehouse_id: id(3),
    scan_session_id: id(9),
    operation: 'COMPONENT_ISSUE',
    command: 'RECORD',
  });
  const bad = harness(() => ({
    success: true,
    data: {
      outcome: 'SUCCEEDED',
      receipt: { request_id: id(99) },
      p21_recovery_policy: 'CHECK_ONLY',
      may_create_new_request: false,
    },
    meta: taskMeta,
  }));
  await expect(bad.api.taskRequest(t, id(12), 'RECORD')).rejects.toThrow();
});
test('P23 counts sessions, including zero events, and keeps partial total/issued counts null', async () => {
  const h = harness(() => ({
    success: true,
    data: [
      {
        ...p23BatchFixture(),
        latestEvent: null,
        latestEventStatus: 'NO_RETAINED_EVENTS',
        counts: { ...p23CountsFixture(), total: 0, other: 0, statusTotals: {} },
      },
    ],
    meta: {
      ...p23MetaFixture(),
      coverage: 'PARTIAL_SOURCE',
      total: null,
      availableTotal: 1,
      hasMore: false,
      nextCursor: null,
      nextPage: null,
    },
  }));
  const r = await h.api.sessions({ page: 1, date_mode: 'ALL' });
  expect(r.total).toBeNull();
  expect(r.availableTotal).toBe(1);
  expect(r.items[0].counts.issuedQuantity).toBeNull();
  expect(h.get.mock.calls[1][1].headers).toBeUndefined();
});

test('P23 v3 detail keeps persisted latest event separate from safe paged events and null session times', async () => {
  const h = harness(() => p23DetailFixture());
  const r = await h.api.session(id(6), 'event-cursor');
  expect(r.batch.startedAt).toBeNull();
  expect(r.batch.endedAt).toBeNull();
  expect(r.latestEvent).toMatchObject({
    rawCode: 'OFFLINE-RAW',
    status: 'RESOLVED',
    serial: null,
    sku: null,
    issuedQuantity: null,
  });
  expect(r.batch.counts).toMatchObject({
    accepted: 0,
    other: 1,
    explicitRejected: 0,
    rejected: null,
    quantity: null,
  });
  expect(h.get.mock.calls[1][1].query).toEqual({
    limit: 20,
    cursor: 'event-cursor',
    warehouse_id: id(3),
  });
});

test.each(['mini-app-p23-read-v2', 'mini-app-p23-read-v4'])(
  'P23 does not silently accept %s',
  async contract => {
    const h = harness(() => ({
      success: true,
      data: [p23BatchFixture()],
      meta: { ...p23MetaFixture(), contract },
    }));
    await expect(h.api.sessions()).rejects.toThrow();
  },
);

test('P23 rejects fabricated partial total, wrong event identity and resolved-to-accepted promotion', async () => {
  const badTotal = harness(() => ({
    success: true,
    data: [],
    meta: { ...p23MetaFixture(), coverage: 'PARTIAL_SOURCE' },
  }));
  await expect(badTotal.api.sessions()).rejects.toThrow();
  const badCount = harness(() => ({
    success: true,
    data: [
      {
        ...p23BatchFixture(),
        counts: { ...p23CountsFixture(), accepted: 1, other: 0 },
      },
    ],
    meta: p23MetaFixture(),
  }));
  await expect(badCount.api.sessions()).rejects.toThrow();
  const detail = p23DetailFixture();
  detail.data.events[0].activityId = 'SCAN:' + id(99);
  await expect(harness(() => detail).api.session(id(6))).rejects.toThrow();
});
test('P23 collection query never accepts an events limit or mixed page/cursor', () => {
  expect(() => linkedHistoryQuery('P23', { limit: 20 })).toThrow();
  expect(() =>
    linkedHistoryQuery('P23', { cursor: 'events', page: 1 }),
  ).toThrow();
  expect(() =>
    linkedHistoryQuery('P23', {
      date_mode: 'DATE',
      date_field: 'returned_at',
      date: '2026-10-15',
    }),
  ).toThrow();
});

test.each(['v3','v4'])('R17 supported contract negotiation validates the advertised %s list and detail without changing strict defaults',async version=>{
 const h=harness(path=>path.includes('/history/')
  ? version==='v3'?p23DetailFixture():p23NativeV4DetailFixture()
  : {success:true,data:[version==='v3'?p23BatchFixture():p23NativeV4BatchFixture()],meta:version==='v3'?p23MetaFixture():p23NativeV4MetaFixture()});
 const api=createLinkedHistoryRead(ctx,{get:h.get} as any,{p23Contract:'supported-v3-v4'});
 const list=await api.sessions({date_mode:'ALL'});expect(list.items).toHaveLength(1);
 expect(list.items[0].counts.accepted).toBe(0);
 expect(Boolean(list.items[0].evidence)).toBe(version==='v4');
 const detail=await api.session(id(6));expect(detail.batch.id).toBe(id(6));
 expect(Boolean(detail.evidence)).toBe(version==='v4');
 const calls=h.get.mock.calls.filter(c=>c[0]!=='/api/v1/health');
 expect(calls).toHaveLength(2);
 expect(calls.every(c=>c[1].query.warehouse_id===id(3))).toBe(true);
 expect(calls.every(c=>c[1].headers['X-Scan-Session-Contract']==='mini-app-p23-read-v4')).toBe(true);
});

test.each(['wrong-contract','wrong-warehouse','invalid-counts','broken-v4'])('R17 supported negotiation never retries or accepts %s',async failure=>{
 const batch=failure==='broken-v4'?p23NativeV4BatchFixture():p23BatchFixture();
 const meta=failure==='broken-v4'?p23NativeV4MetaFixture():p23MetaFixture();
 if(failure==='wrong-contract')meta.contract='mini-app-p23-read-v2';
 if(failure==='wrong-warehouse')meta.warehouseId=id(99);
 if(failure==='invalid-counts')batch.counts={...batch.counts,accepted:99};
 if(failure==='broken-v4')delete (batch as any).summary;
 const h=harness(()=>({success:true,data:[batch],meta}));
 const api=createLinkedHistoryRead(ctx,{get:h.get} as any,{p23Contract:'supported-v3-v4'});
 await expect(api.sessions()).rejects.toThrow();
 expect(h.get.mock.calls.filter(c=>c[0]!=='/api/v1/health')).toHaveLength(1);
});

test('current actor directory reference uses the persisted event actor ID and keeps the label separate from historical names',async()=>{
 const c=ctx();c.user.permissions.push('iam.user.view');
 const batch={...p23BatchFixture(),latestEvent:{...p23BatchFixture().latestEvent,actorId:id(55),actorIdStatus:'PERSISTED_EVENT_ACTOR'}};
 const h=harness(path=>path.startsWith('/api/v1/users/')?{success:true,data:{user_id:id(55),display_name:'QA current actor'}}:{success:true,data:[batch],meta:p23MetaFixture()});
 const api=createLinkedHistoryRead(()=>c,{get:h.get} as any);const page=await api.sessions();
 const latest=page.items[0].latestEvent!;expect(latest.actor).toBeNull();
 const ref=await api.currentEventActorReference(latest);
 expect(ref).toEqual({eventId:id(7),userId:id(55),name:'QA current actor',source:'CURRENT_DIRECTORY_FOR_PERSISTED_EVENT_ACTOR'});
 expect(latest.actor).toBeNull();expect(h.get.mock.calls.filter(x=>x[0].startsWith('/api/v1/users/'))).toHaveLength(1);
});

test.each(['no-permission','unproven-actor','wrong-user-response'])('current actor label is not disclosed for %s',async reason=>{
 const c=ctx();if(reason!=='no-permission')c.user.permissions.push('iam.user.view');
 const batch={...p23BatchFixture(),latestEvent:{...p23BatchFixture().latestEvent,actorId:id(55),actorIdStatus:reason==='unproven-actor'?'CURRENT_CREATOR':'PERSISTED_EVENT_ACTOR'}};
 const h=harness(path=>path.startsWith('/api/v1/users/')?{success:true,data:{user_id:id(99),display_name:'MUST_NOT_BE_SHOWN'}}:{success:true,data:[batch],meta:p23MetaFixture()});
 const api=createLinkedHistoryRead(()=>c,{get:h.get} as any);const page=await api.sessions();
 expect(await api.currentEventActorReference(page.items[0].latestEvent!)).toBeNull();
 expect(h.get.mock.calls.filter(x=>x[0].startsWith('/api/v1/users/'))).toHaveLength(reason==='wrong-user-response'?1:0);
});

test('revoking permission discards an in-flight current actor directory result',async()=>{
 const c=ctx();c.user.permissions.push('iam.user.view');const wait=deferred();
 const h=harness(()=>wait.promise),api=createLinkedHistoryRead(()=>c,{get:h.get} as any);
 const pending=api.currentEventActorReference({id:id(7),actorReference:{userId:id(55),source:'PERSISTED_EVENT_ACTOR'}} as any);
 c.user.permissions=c.user.permissions.filter(x=>x!=='iam.user.view');
 wait.resolve({success:true,data:{user_id:id(55),display_name:'OLD_PERMISSION_NAME'}});
 await expect(pending).rejects.toMatchObject({code:'OWNER_STALE_SCOPE'});
});

test('retained event totals cannot contradict the persisted status totals before being shown as recorded attempts',async()=>{
 const batch=p23BatchFixture();batch.counts={...batch.counts,total:4,other:4};
 const h=harness(()=>({success:true,data:[batch],meta:p23MetaFixture()}));
 await expect(h.api.sessions()).rejects.toMatchObject({code:'P23_PROJECTION_INVALID'});
});

test('legacy batch creator is a separate qualified subject, never substituted for the latest event actor',async()=>{
 const c=ctx();c.user.permissions.push('iam.user.view');
 const batch={...p23BatchFixture(),actor:{userId:id(55),displayName:null,source:'scan_batch.created_by',role:'BATCH_CREATOR_NOT_EVENT_ACTOR'}};
 const h=harness(path=>path.startsWith('/api/v1/users/')?{success:true,data:{user_id:id(55),display_name:'QA current creator'}}:{success:true,data:[batch],meta:p23MetaFixture()});
 const api=createLinkedHistoryRead(()=>c,{get:h.get} as any),page=await api.sessions();
 expect(page.items[0].latestEvent?.actorReference).toBeUndefined();
 expect(await api.currentSessionCreatorReference(page.items[0])).toEqual({sessionId:id(6),userId:id(55),name:'QA current creator',source:'CURRENT_DIRECTORY_FOR_PERSISTED_BATCH_CREATOR'});
});

test.each(['wrong-role','wrong-source'])('unproven batch creator %s cannot trigger directory lookup',async reason=>{
 const c=ctx();c.user.permissions.push('iam.user.view');
 const batch={...p23BatchFixture(),actor:{userId:id(55),displayName:null,source:reason==='wrong-source'?'current.viewer':'scan_batch.created_by',role:reason==='wrong-role'?'EVENT_ACTOR':'BATCH_CREATOR_NOT_EVENT_ACTOR'}};
 const h=harness(()=>({success:true,data:[batch],meta:p23MetaFixture()}));
 const api=createLinkedHistoryRead(()=>c,{get:h.get} as any),page=await api.sessions();
 expect(page.items[0].creatorReference).toBeUndefined();expect(await api.currentSessionCreatorReference(page.items[0])).toBeNull();
 expect(h.get.mock.calls.filter(x=>x[0].startsWith('/api/v1/users/'))).toHaveLength(0);
});
test('wrong runtime blocks owner read; late old-session response is discarded', async () => {
  const h = harness(() => ({}), 'wrong');
  await expect(h.api.tasks()).rejects.toThrow();
  expect(h.get).toHaveBeenCalledTimes(1);
  let finish!: (data: unknown) => void;
  const late = harness(
    () =>
      new Promise(resolve => {
        finish = resolve;
      }),
  );
  const pending = late.api.tasks();
  await Promise.resolve();
  await Promise.resolve();
  setSession({ ...context().session!, authSessionId: id(99) });
  finish({ success: true, data: [task()], meta: taskMeta });
  await expect(pending).rejects.toThrow();
});
