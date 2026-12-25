// Isolated contract examples only; never live UAT or owner receipt evidence.
import { p23V4Evidence, p23V4Events, P23_V4_CONTRACT } from '../src/services/wms/p23V4Projection';
import { createLinkedHistoryRead } from '../src/services/wms/linkedHistoryRead';
import { context } from './fixtures/p09Mock';
import {p23R2Detail} from './fixtures/p23R2';
import { p23BatchFixture, p23CountsFixture, p23MetaFixture } from './fixtures/p23V3';
import { clearSession, setSession } from '../src/auth/session';
import { createMemoryBackend, createStorage, setAppStorageForTesting } from '../src/storage/storage';
const id = (n: number) => '11111111-1111-4111-8111-' + String(n).padStart(12, '0');
const warehouse = p23R2Detail().batch.warehouseId, session = p23R2Detail().batch.sessionId, actorId = p23R2Detail().batch.actor.userId;
const permissions = ['history.read', 'inventory.view', 'inventory.trace', 'iam.user.view','documents.read','outbound.view'];
const metric = (value: number | null, unit: string, status: string) => ({ value, unit, status, source: 'PERSISTED_TEST_SOURCE' });
const field = (value: unknown) => ({ status: value === null ? 'NOT_RECORDED' : 'RECORDED', source: 'scan_batches.persisted_column' });
function batch():any {
 const b=p23R2Detail().batch;b.primaryDocument=null;b.relatedDocuments=[];b.recorders=null;b.recordersStatus='NOT_RECORDED';
 b.fieldSources.recorders.status='NOT_RECORDED';b.latestEvent=null;return b;
}
function event():any {
 const e=JSON.parse(JSON.stringify(p23R2Detail().events[0]).replaceAll('scan_events.','scan_record_events.'));
 return {...e,eventId:id(4),activityId:'SCAN:'+id(4),sourceTable:'scan_record_events',status:'RESOLVED',acceptanceStatus:'RESOLVED_NOT_ACCEPTED',
  occurredAt:'2026-11-09T01:01:00Z',displayCode:null,quantity:null,recorderReference:null,resolvedReference:null,relatedDocument:null,
  fieldSources:{...e.fieldSources,occurredAt:{source:'scan_record_events.occurred_at',status:'RECORDED'},displayCode:{status:'REDACTED_PERMISSION',source:'scan_record_events.raw_code'}}};
}

test('legacy nulls stay null; creator never fills scanners and unknown issued amount is not zero', () => {
  const r = p23V4Evidence(batch(), warehouse, permissions);
  expect(r.scanners).toBeNull(); expect(r.creator.userId).toBe(actorId);
  expect(r.summary.issuedComponentQuantity.value).toBeNull();
  expect(r.primaryDocument).toBeNull();
});
test('only a v4 contract is admitted by the v4 parser', () => {
  expect(() => p23V4Evidence({ ...batch(), contract: 'mini-app-p23-read-v3' }, warehouse, permissions)).toThrow();
});
test('unproven posting quantity cannot be upgraded to a number', () => {
  const b = batch(); b.summary.issuedComponentQuantity.value = 3;
  expect(() => p23V4Evidence(b, warehouse, permissions)).toThrow();
});
test('RESOLVED cannot become accepted and duplicate identities cannot duplicate page events', () => {
  expect(p23V4Events([event()], session, warehouse, permissions)[0].status).toBe('RESOLVED');
  expect(() => p23V4Events([{ ...event(), acceptanceStatus: 'VERIFIED_VALID_CODE' }], session, warehouse, permissions)).toThrow();
  expect(() => p23V4Events([event(), event()], session, warehouse, permissions)).toThrow();
});
test('raw data and unprivileged code disclosure fail closed', () => {
  expect(() => p23V4Events([{ ...event(), rawCode: 'private' }], session, warehouse, permissions)).toThrow();
  const e = { ...event(), displayCode: 'SN-TEST-001', fieldSources: {...event().fieldSources, displayCode: { status: 'SAFE_PERSISTED_IDENTIFIER',source:'scan_record_events.raw_code' } } };
  expect(p23V4Events([e], session, warehouse, permissions)[0].displayCode).toBe('SN-TEST-001');
  expect(() => p23V4Events([e], session, warehouse, ['history.read', 'inventory.view'])).toThrow();
  expect(() => p23V4Events([{ ...e, displayCode: 'TOKEN-PRIVATE' }], session, warehouse, permissions)).toThrow();
});
test('historical names need separate permission; creator name cannot substitute for an event actor', () => {
  const e = { ...event(), actor: { userId: actorId, displayName: 'Historical TEST', source: 'scan_record_events.actor_id',fieldSources:{displayName:{source:'scan_record_events.actor_display_name',status:'PERSISTED_EVENT_SNAPSHOT'}}, displayNameStatus: 'PERSISTED_EVENT_SNAPSHOT', role: 'EVENT_ACTOR_NOT_BATCH_CREATOR' } };
  expect(p23V4Events([e], session, warehouse, permissions)[0].actor.displayName).toBe('Historical TEST');
  expect(() => p23V4Events([e], session, warehouse, ['history.read', 'inventory.view'])).toThrow();
  expect(() => p23V4Events([{ ...e, actor: { ...e.actor, userId: null } }], session, warehouse, permissions)).toThrow();
});
test('linked owner targets must be exact GET paths in the same warehouse', () => {
  const b: any = batch();
  const l = { kind: 'OUTBOUND', id: id(5), number: 'PX-TEST', status: 'POSTED', version: 2, warehouseId: warehouse,
    relationStatus: 'VERIFIED_OWNER_RELATION', statusSource: 'CURRENT_OWNER_DOCUMENT',fieldSources:{version:{source:'CURRENT_OWNER_DOCUMENT_VERSION',status:'RECORDED'}},
    readTarget: { method: 'GET', path: '/api/v1/mini-app/outbound-documents/' + id(5), query: { warehouse_id: warehouse }, ownerPermissionRechecked: true } };
  b.relatedDocuments = [l]; b.primaryDocument = l;
  expect(p23V4Evidence(b, warehouse, permissions).primaryDocument?.id).toBe(id(5));
  expect(() => p23V4Evidence({ ...b, relatedDocuments: [{ ...l, warehouseId: id(9) }] }, warehouse, permissions)).toThrow();
  expect(() => p23V4Evidence({ ...b, primaryDocument: { ...l, readTarget: { ...l.readTarget, path: 'https://example.test/private' } } }, warehouse, permissions)).toThrow();
});
test('the opt-in client sends v4 on list/detail while legacy P08 events stay redacted', async () => {
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  const c: any = context();
  c.session = { ...c.session, userId: actorId, authSessionId: id(99), activeWarehouseId: warehouse };
  c.user = { ...c.user, id: actorId, auth_session_id: id(99), active_warehouse_id: warehouse,
    available_warehouses: [{ warehouse_id: warehouse, status: 'ACTIVE' }], permissions };
  clearSession(); setSession(c.session);
  const b: any = { ...p23BatchFixture(), ...batch() };
  b.summary.verifiedValidCodes.value = 0; b.summary.duplicateAttempts.value = 0;
  const e = { ...event(), sourceTable: 'scan_record_events', reason: null, serial: null, sku: null, issuedQuantity: null, displayName: null };
  b.latestEvent = e; b.latestEventStatus = 'AVAILABLE_RETAINED_EVENTS';
  const get = jest.fn(async (path: string) => path === '/api/v1/health'
    ? { status: 200, data: { data: { build: { sha: 'a'.repeat(40) } } }, header: () => 'dev-test' }
    : path.endsWith('/scan-sessions')
      ? { status: 200, data: { success: true, data: [b], meta: { ...p23MetaFixture(), contract: P23_V4_CONTRACT, revision:'p23-session-evidence-r2', warehouseId: warehouse } } }
      : { status: 200, data: { success: true, data: { sessionId: session,
        events: [{ recordId: 'SCAN:' + session, eventId: e.eventId, activityId: e.activityId, status: 'RESOLVED', action: 'SCAN', time: e.occurredAt,
          rawCode: null, quantity: null, isConfirmationReceipt: false }],
        p23: { contract: P23_V4_CONTRACT,revision:'p23-session-evidence-r2',summary:b.summary,isConfirmationReceipt:false, batch: b, counts: p23CountsFixture(), events: [e] } },
        meta: { contract: 'mini-app-p08-v1', p23_contract: P23_V4_CONTRACT, p23_revision:'p23-session-evidence-r2', warehouseId: warehouse, total: 1, hasMore: false, nextCursor: null } } });
  try {
    const api = createLinkedHistoryRead(() => c, { get } as any, { p23Contract: P23_V4_CONTRACT });
    expect((await api.sessions()).items[0].evidence?.summary.verifiedValidCodes.value).toBe(0);
    const result = await api.session(session);
    expect(result.evidence?.warehouse.warehouseId).toBe(warehouse);
    expect(result.events[0].eventId).toBe(e.eventId);
    expect(get.mock.calls.filter(([p]) => p !== '/api/v1/health').length).toBe(2);
    for (const [, options] of (get.mock.calls as any).filter(([p]: any) => p !== '/api/v1/health'))
      expect(options.headers).toEqual({ 'X-Scan-Session-Contract': P23_V4_CONTRACT });
  } finally { clearSession(); }
});
