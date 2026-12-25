/** Shared live Home/picker inventory seam; memory storage + injected GET only. */
import { apiClient } from '../src/api/client';
import { clearSession, setSession } from '../src/auth/session';
import { createMemoryBackend, createStorage, getAppStorage, setAppStorageForTesting } from '../src/storage/storage';
import { readActiveP03Drafts, assertCanCreateP03Draft, p03DraftDisplayTitle, p03DraftDocumentNumber, workflowDraftToP03Summary } from '../src/services/wms/p03DraftPolicy';
import type { WorkflowDraft } from '../src/sync/draftStore';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const scope = { actorId: id(1), authSessionId: id(2), warehouseId: id(3) };
const oldScope = { ...scope, authSessionId: id(4), warehouseId: id(5) };
const pending = { key: id(90), requestId: id(90), outcome: 'UNKNOWN', command: 'RECORD', body: { note: 'held original' } };
const remote = (n = 20, operation = 'INBOUND', owned = scope): any => ({
  document_id: id(n), scan_session_id: id(n + 100), auth_session_id: owned.authSessionId,
  warehouse_id: owned.warehouseId, document_kind: 'STAGING_DRAFT', operation,
  version: 2, status: 'DRAFT', codes: [], form: {}, title: null,
  codes_validated: false, stock_effect: 'NONE', business_document_id: null,
  business_status: null, last_request_id: null,
});
let rows: any[], total: number, page: number;
function pageResponse() {
  return { status: 200, data: { success: true, data: rows, meta: {
    contract: 'mini-app-p03-v1', warehouse_id: scope.warehouseId, auth_session_id: scope.authSessionId,
    total, page, per_page: 20, last_page: Math.max(1, Math.ceil(total / 20)),
  } } } as never;
}
function retain(owned = scope, state = 'UNKNOWN') {
  const store = getAppStorage();
  store.setObject('p04.runs.v1/' + id(20), {
    id: id(20), scope: owned, identity: { documentId: id(20), scanSessionId: id(120) },
    server: remote(20, 'INBOUND', owned), items: [{ raw: 'held-code', quantity: 4 }],
    ui: { name: '', note: 'unsaved inbound' }, closed: false,
    ...(state === 'UNKNOWN' ? { pending } : {}),
  });
  store.setObject('hn-p05-create-v1:' + id(21), { scope: owned, state: {
    draftId: id(21), scanSessionId: id(121), version: 2, serverDraft: remote(21, 'OUTBOUND', owned),
    form: { name: '', note: 'unsaved outbound' }, accepted: [{ raw: 'held-outbound' }], dirty: true,
    ...(state === 'UNKNOWN' ? { pending, unknown: true } : {}),
  } });
}
const inventory = () => Object.fromEntries(getAppStorage().keys().map(key => [key, getAppStorage().getString(key)]));
beforeEach(() => {
  clearSession();
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  setSession({ accessToken: 'offline-only', userId: scope.actorId, authSessionId: scope.authSessionId, activeWarehouseId: scope.warehouseId });
  rows = []; total = 0; page = 1;
  jest.spyOn(apiClient, 'request').mockImplementation(async () => pageResponse());
});
afterEach(() => { jest.restoreAllMocks(); clearSession(); });

test.each(['UNKNOWN', 'DIRTY'])('Home/picker inventory read retains %s old-scope journals despite a valid empty scoped page', async state => {
  retain(oldScope, state);
  const before = inventory();
  const result = await readActiveP03Drafts(scope);
  expect(inventory()).toEqual(before);
  expect(result.items).toEqual([]);
  expect(result.total).toBe(0);
  expect((result as any).retained).toEqual(expect.arrayContaining([
    expect.objectContaining({ localRef: id(20), originalScope: oldScope, reason: 'OTHER_SCOPE' }),
    expect.objectContaining({ localRef: id(21), originalScope: oldScope, reason: 'OTHER_SCOPE' }),
  ]));
  await expect(assertCanCreateP03Draft(scope)).resolves.toBeUndefined();
});

test('same-scope missing-from-page UNKNOWN work retains key/body and is not certified clean for a new draft', async () => {
  retain();
  const before = inventory(), result = await readActiveP03Drafts(scope);
  expect(inventory()).toEqual(before);
  expect(result.items.find(row => row.document_id === id(20))).toMatchObject({
    auth_session_id: scope.authSessionId, warehouse_id: scope.warehouseId, pending,
  });
  expect((result as any).coverageComplete).toBe(false);
  await expect(assertCanCreateP03Draft(scope)).rejects.toMatchObject({ code: 'P03_INVENTORY_UNVERIFIED' });
  await expect(assertCanCreateP03Draft(scope, id(20))).resolves.toBeUndefined();
});

test('a paged result cannot close an off-page journal or certify its absence', async () => {
  retain(scope, 'DIRTY'); rows = [remote(22)]; total = 25; page = 2;
  const before = inventory(), result = await readActiveP03Drafts(scope, { page: 2 });
  expect(inventory()).toEqual(before);
  expect(result.total).toBeGreaterThanOrEqual(25);
  expect((result as any).coverageComplete).toBe(false);
});

test('current local UNKNOWN evidence wins over a clean remote copy without double counting', async () => {
  retain(); rows = [remote(20), remote(21, 'OUTBOUND')]; total = 2;
  const result = await readActiveP03Drafts(scope);
  expect(result.total).toBe(2);
  expect(result.items.find(row => row.document_id === id(20))).toMatchObject({ pending });
  expect((result as any).coverageComplete).toBe(false);
});

test('unverified owner metadata stays retained, unresumable and cannot admit a new draft', async () => {
  retain();
  const store = getAppStorage(), key = 'hn-p05-create-v1:' + id(21);
  const entry = store.getObject<any>(key);
  delete entry.scope.authSessionId;
  delete entry.state.serverDraft.auth_session_id;
  store.setObject(key, entry);
  store.remove('p04.runs.v1/' + id(20));
  const before = inventory(), result = await readActiveP03Drafts(scope);
  expect(inventory()).toEqual(before);
  expect(result.items).toEqual([]);
  expect((result as any).retained[0]).toMatchObject({ localRef: id(21), reason: 'UNVERIFIED_SCOPE' });
  await expect(assertCanCreateP03Draft(scope)).rejects.toMatchObject({ code: 'P03_INVENTORY_UNVERIFIED' });
});

test('legacy workflow reads never expire or adopt missing original session evidence', async () => {
  const legacy: WorkflowDraft = { id: 'local-stable-ref', kind: 'inbound', status: 'DRAFT', userId: scope.actorId,
    createdAt: '2020-01-01T00:00:00Z', updatedAt: '2020-01-01T00:00:00Z', expiresAt: '2020-01-02T00:00:00Z',
    payload: { warehouseId: scope.warehouseId, note: 'retained expired work', pending } };
  getAppStorage().setObject('workflow.drafts.v1', [legacy]);
  const before = inventory(), result = await readActiveP03Drafts(scope);
  expect(inventory()).toEqual(before);
  expect(result.items).toEqual([]);
  const summary = workflowDraftToP03Summary(legacy, scope.warehouseId, scope.authSessionId);
  expect(summary.auth_session_id).toBe('');
  expect(p03DraftDocumentNumber(summary)).toBeUndefined();
  expect(p03DraftDisplayTitle(summary)).toContain('Chưa có mã phiếu');
  expect(p03DraftDisplayTitle(summary)).toContain('local-stable-ref');
});

test('a clean remote row cannot hide conflicting retained local scope under the same ID', async () => {
  retain();
  const store = getAppStorage(), key = 'hn-p05-create-v1:' + id(21);
  const entry = store.getObject<any>(key);
  entry.state.serverDraft.auth_session_id = oldScope.authSessionId;
  store.setObject(key, entry);
  store.remove('p04.runs.v1/' + id(20));
  rows = [remote(21, 'OUTBOUND')]; total = 1;
  const before = inventory(), result = await readActiveP03Drafts(scope);
  expect(inventory()).toEqual(before);
  expect(result.items).toEqual([]);
  expect((result as any).coverageComplete).toBe(false);
  await expect(assertCanCreateP03Draft(scope, id(21))).rejects.toMatchObject({ code: 'P03_INVENTORY_UNVERIFIED' });
});

test('unresolved owner checks remain uncertain inventory even without a pending mutation', async () => {
  retain(scope, 'DIRTY');
  const store = getAppStorage(), key = 'p04.runs.v1/' + id(20);
  const run = store.getObject<any>(key);
  run.ownerChecks = [{ requestId: id(99), command: 'REVIEW', outcome: 'UNKNOWN' }];
  store.setObject(key, run);
  store.remove('hn-p05-create-v1:' + id(21));
  const result = await readActiveP03Drafts(scope);
  expect((result as any).coverageComplete).toBe(false);
  expect((result.items[0] as any).ownerChecks).toEqual(run.ownerChecks);
  await expect(assertCanCreateP03Draft(scope)).rejects.toMatchObject({ code: 'P03_INVENTORY_UNVERIFIED' });
});

test.each([2, 3])('legitimate clean remote count %s preserves admission and exact canonical numbering', async count => {
  rows = Array.from({ length: count }, (_, i) => ({ ...remote(30 + i), document_no: 'PN-20261118-' + (i + 1) })); total = count;
  const result = await readActiveP03Drafts(scope);
  expect(result.total).toBe(count);
  expect(result.reached).toBe(count === 3);
  expect((result as any).coverageComplete).toBe(true);
  expect(p03DraftDocumentNumber(result.items[0])).toBe('PN-20261118-1');
  if (count === 2) await expect(assertCanCreateP03Draft(scope)).resolves.toBeUndefined();
  else await expect(assertCanCreateP03Draft(scope)).rejects.toMatchObject({ code: 'P03_DRAFT_LIMIT_REACHED' });
  await expect(assertCanCreateP03Draft(scope, rows[0].document_id)).resolves.toBeUndefined();
});

test('server failure is not verified empty inventory or permission to prepare a new draft', async () => {
  (apiClient.request as jest.Mock).mockRejectedValue(Error('offline only'));
  const result = await readActiveP03Drafts(scope);
  expect((result as any).coverageComplete).toBe(false);
  await expect(assertCanCreateP03Draft(scope)).rejects.toMatchObject({ code: 'P03_INVENTORY_UNVERIFIED' });
});

test.each(['INBOUND', 'OUTBOUND'])('%s missing canonical number has an explicit unnumbered stable reference', operation => {
  const row = { ...remote(40, operation), document_no: null, document_number: 'PN-0005',
    document_no_availability: 'NOT_ASSIGNED', document_no_source: null, document_no_reason: 'NO_PERSISTED_DRAFT_NUMBER' };
  expect(p03DraftDocumentNumber(row)).toBeUndefined();
  expect(p03DraftDisplayTitle(row)).toContain('Chưa có mã phiếu');
  expect(p03DraftDisplayTitle(row)).toContain(id(40));
  expect(p03DraftDisplayTitle(row)).not.toContain('0005');
});
