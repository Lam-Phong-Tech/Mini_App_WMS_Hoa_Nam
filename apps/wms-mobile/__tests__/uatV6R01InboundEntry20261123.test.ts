/** Row 10 / TC_UAT_01 only: real decoders and default admission/capacity, no HTTP. */
import { apiClient, type ApiResponse, type RequestOptions } from '../src/api/client';
import { clearSession, getSession, setSession } from '../src/auth/session';
import { createP04Flow, type P04Run } from '../src/features/inbound/p04Flow';
import { initialInboundDraft } from '../src/features/inbound/inboundDraft';
import { logger } from '../src/logging/logger';
import { P04_BASE, type P04Body, type P04Draft } from '../src/services/wms/p04Inbound';
import { P03_DRAFTS_PATH } from '../src/services/wms/p03Drafts';
import { WORK_SHIFT_PATHS } from '../src/services/wms/workShift';
import { resetShiftState } from '../src/shift/shiftState';
import { createMemoryBackend, createStorage, setAppStorageForTesting } from '../src/storage/storage';

const id = (n: number) => `12345678-1234-4234-8234-${String(n).padStart(12, '0')}`;
const ACTOR = id(1), CURRENT_FAMILY = id(2), WAREHOUSE = id(3), SHIFT = id(4);
const OLD_FAMILY = id(5), OLD_DOC = id(10), OLD_SCAN = id(11);
const CURRENT_DOC = id(20), CURRENT_SCAN = id(21), FINISHED_DOC = id(30), BUSINESS = id(31);
const currentScope = { actorId: ACTOR, authSessionId: CURRENT_FAMILY, warehouseId: WAREHOUSE };
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
const keyFor = (documentId: string) => 'p04.runs.v1/' + documentId;

function body(scanSessionId: string, name = 'PN-TEST-R01-OLD'): P04Body {
  return {
    warehouse_id: WAREHOUSE, scan_session_id: scanSessionId, inbound_type: 'receipt',
    supplier_id: id(60), inbound_category: 'COMPONENT', doc_date: '2026-11-20',
    name, note: 'Giữ nguyên dữ liệu cũ — đ 👋', items: [],
  };
}

function document(documentId: string, family: string, value: P04Body, version = 1, requestKey = id(40)): P04Draft {
  return {
    document_id: documentId, document_kind: 'STAGING_DRAFT', actor_id: ACTOR,
    auth_session_id: family, warehouse_id: WAREHOUSE, operation: 'INBOUND',
    scan_session_id: value.scan_session_id, version, status: 'DRAFT', codes: [],
    form: { p04_contract: 'mini-app-p04-v1', metadata: { inbound_type: 'receipt' } },
    codes_validated: false, business_document_id: null, business_status: null,
    last_request_id: requestKey, stock_effect: 'NONE', document_no: value.name || 'PN-TEST-R01-FRESH',
    metadata: {
      inbound_type: 'receipt', name: value.name, note: value.note, supplier_id: value.supplier_id,
      ...(value.inbound_category ? { inbound_category: value.inbound_category } : {}),
      ...(value.doc_date ? { doc_date: value.doc_date } : {}),
    },
    items: copy(value.items),
    scan_session: { status: 'OPEN', document_version: version, expires_at: null, expiry_policy: 'AUTH_SESSION' },
    created_at: '2026-11-20T09:00:00Z', updated_at: '2026-11-20T09:01:00Z',
  };
}

function receipt(doc: P04Draft, requestKey = id(40)) {
  return {
    request_id: requestKey, document_id: doc.document_id, scan_session_id: doc.scan_session_id,
    warehouse_id: WAREHOUSE, operation: 'INBOUND' as const, command: 'SAVE' as const,
    version: doc.version, outcome: 'SUCCEEDED' as const,
  };
}

function retainedRun(saved = true, family = OLD_FAMILY, documentId = OLD_DOC, scan = OLD_SCAN): P04Run {
  const value = body(scan, family === CURRENT_FAMILY ? 'PN-TEST-R01-CURRENT' : undefined);
  const server = document(documentId, family, value);
  return {
    id: documentId, nameMode: 'BE_DOCUMENT_NO',
    identity: { documentId, scanSessionId: scan },
    scope: { actorId: ACTOR, authSessionId: family, warehouseId: WAREHOUSE },
    ui: {
      ...initialInboundDraft, warehouseId: WAREHOUSE, name: value.name, note: value.note,
      supplierId: id(60), supplierName: 'NCC cũ', inboundCategory: 'COMPONENT', docDate: '2026-11-20',
    },
    items: [], rows: [], closed: false, updatedAt: 100,
    ...(saved ? { server, savedBody: value, saveReceipt: receipt(server) } : {}),
  };
}

function finishedForeignRun(): P04Run {
  const run = retainedRun(true, OLD_FAMILY, FINISHED_DOC, id(32));
  const recorded = { ...run.server!, status: 'RECORDED' as const, business_document_id: BUSINESS,
    business_status: 'SCANNING', scan_session: { ...run.server!.scan_session, status: 'CLOSED' as const } };
  return {
    ...run, server: recorded, updatedAt: 200,
    result: {
      data: { document_id: BUSINESS, draft_id: FINISHED_DOC, doc_no: 'PN-TEST-R01-FINISHED',
        record_status: 'RECORDED', posted: false, stock_effect: 'NONE', status: 'SCANNING' },
      receipt: { ...receipt(recorded), command: 'RECORD' },
    },
  };
}

function fixture() {
  const storage = createStorage(createMemoryBackend());
  setAppStorageForTesting(storage);
  clearSession();
  setSession({ accessToken: 'synthetic-r01-token', userId: ACTOR, authSessionId: CURRENT_FAMILY, activeWarehouseId: WAREHOUSE });
  resetShiftState();
  const calls: RequestOptions[] = [], unexpected: string[] = [];
  const docs = new Map<string, P04Draft>();
  const control = { incompleteCapacity: false, missingCurrent: false };
  const response = (data: unknown, contract: string, status = 200, meta = {}): ApiResponse<any> => ({
    status, data: { success: true, data, meta: { contract, ...meta } }, header: () => undefined,
  });
  async function dispatch(options: RequestOptions): Promise<ApiResponse<any>> {
    calls.push(copy(options));
    const method = options.method ?? 'GET', path = options.path;
    if (method === 'GET' && path === P04_BASE + '/context') return response({
      actor_id: ACTOR, auth_session_id: CURRENT_FAMILY, active_warehouse_id: WAREHOUSE,
      warehouse_context: { status: 'READY' }, warehouse_status: 'ACTIVE', inbound_supported: true,
      permissions: { read: true, save: true, cancel: true, record: true },
      available_warehouses: [{ warehouse_id: WAREHOUSE, name: 'Kho fixture', code: 'FIXTURE', status: 'ACTIVE' }],
      document_number_assignment: 'WITH_DRAFT_SAVE', ui_metadata_extension: 'p04-ui-options-v1',
      inbound_categories: [{ id: 'COMPONENT', label: 'Nhập linh kiện' }],
    }, 'mini-app-p04-v1');
    if (method === 'GET' && path === P04_BASE + '/types')
      return response([{ id: 'receipt', code: 'receipt', label: 'Nhập kho', allowed: true }], 'mini-app-p04-v1');
    if (method === 'GET' && path === P03_DRAFTS_PATH) return response([], 'mini-app-p03-v1', 200, {
      total: control.incompleteCapacity ? 1 : 0, page: 1, per_page: 20,
      last_page: control.incompleteCapacity ? 2 : 1, warehouse_id: WAREHOUSE, auth_session_id: CURRENT_FAMILY,
    });
    if (method === 'GET' && path === WORK_SHIFT_PATHS.current) return response(control.missingCurrent ? null : {
      shift_id: SHIFT, actor_id: ACTOR, auth_session_id: CURRENT_FAMILY, warehouse_id: WAREHOUSE,
      status: 'ACTIVE', started_at: '2026-11-23T08:00:00Z', ended_at: null, preview_ready: true,
      version: 1, tracking_contract: 'p14-shift-v1', lifecycle: {
        contract: 'p01-p14-lifecycle-v1', mode: 'ENABLED', tracking_status: 'TRACKED',
        end_supported: true, end_unavailable_reason: null,
        end_readiness: 'REQUIRES_CLOSE_CHECK_AND_LOCAL_CLEAN', owner_coverage: 'PARTIAL_EXPLICIT_OWNER_PROTOCOLS',
        local_state_verified: false, legacy_upgrade_allowed: false,
      },
    }, 'p14-shift-v1');
    const match = path.match(/^\/api\/v1\/mini-app\/inbound\/drafts\/([^/]+)$/);
    if (match && method === 'PUT') {
      const version = Number(options.headers!['If-Match'].replaceAll('"', ''));
      const operationKey = options.headers!['Idempotency-Key'];
      const doc = document(match[1], CURRENT_FAMILY, options.body as P04Body, version + 1, operationKey);
      docs.set(match[1], doc);
      return response({ document: doc, receipt: receipt(doc, operationKey) }, 'mini-app-p04-v1', version === 0 ? 201 : 200);
    }
    if (match && method === 'GET' && docs.has(match[1]))
      return response({ document: docs.get(match[1]) }, 'mini-app-p04-v1');
    unexpected.push(`${method} ${path}`);
    throw new Error('Unexpected isolated R1 route: ' + method + ' ' + path);
  }
  jest.spyOn(apiClient, 'request').mockImplementation(dispatch);
  // This API facade closes over request internally; intercept both transport entries.
  jest.spyOn(apiClient, 'get').mockImplementation((path, options = {}) => dispatch({ ...options, path, method: 'GET' }));
  const flows: ReturnType<typeof createP04Flow>[] = [];
  return {
    storage, calls, unexpected, control,
    writes: () => calls.filter(c => !['GET', 'HEAD'].includes(c.method ?? 'GET')),
    seed(run: P04Run) { storage.setObject(keyFor(run.id), run); if (run.server) docs.set(run.id, copy(run.server)); return storage.getString(keyFor(run.id)); },
    make() { const flow = createP04Flow({ autoNameFromDocumentCode: true }); flows.push(flow); return flow; },
    dispose() { flows.forEach(flow => flow.dispose()); },
  };
}

let f: ReturnType<typeof fixture>;
beforeEach(() => { jest.clearAllMocks(); jest.spyOn(logger, 'warn').mockImplementation(() => undefined); f = fixture(); });
afterEach(() => {
  f.dispose(); clearSession(); resetShiftState(); setAppStorageForTesting(undefined); jest.restoreAllMocks();
  expect(f.unexpected).toEqual([]); expect(global.fetch).not.toHaveBeenCalled();
});

test.each([false, true])('R1 default entry after fresh login opens new numbered document with saved=%s foreign work and foreign result byte-preserved', async saved => {
  const old = retainedRun(saved), finished = finishedForeignRun();
  const oldBytes = f.seed(old), finishedBytes = f.seed(finished);
  const flow = f.make();
  expect(await flow.begin()).toBe(true);
  const state = flow.snapshot(), run = state.run!;
  expect(state).toMatchObject({ phase: 'ready', resume: false, busy: false });
  expect(run).toMatchObject({ scope: currentScope, ui: { step: 0, name: 'PN-TEST-R01-FRESH' }, server: { document_no: 'PN-TEST-R01-FRESH', version: 1 } });
  expect(run.id).not.toBe(old.id); expect(run.id).not.toBe(finished.id);
  expect(run.identity.documentId).toBe(run.id); expect(run.identity.scanSessionId).not.toBe(OLD_SCAN);
  expect(run.ui.note).toBeUndefined(); expect(run.ui.supplierId).toBeUndefined();
  expect(run.pending).toBeUndefined();
  expect(f.storage.getString(keyFor(old.id))).toBe(oldBytes);
  expect(f.storage.getString(keyFor(finished.id))).toBe(finishedBytes);
  const [write] = f.writes(); expect(f.writes()).toHaveLength(1);
  expect(write).toMatchObject({ method: 'PUT', path: P04_BASE + '/drafts/' + run.id,
    body: { warehouse_id: WAREHOUSE, scan_session_id: run.identity.scanSessionId, name: '', note: '', items: [], supplier_id: null },
    headers: { 'If-Match': '"0"', 'X-Work-Shift-ID': SHIFT } });
  expect(write.headers!['Idempotency-Key']).not.toBe(id(40));
  expect(write.headers!['Idempotency-Key']).not.toBe(write.headers!['X-Request-ID']);
  expect(f.calls.filter(c => c.path === P03_DRAFTS_PATH)).toHaveLength(2);
  expect(f.calls.filter(c => c.path === WORK_SHIFT_PATHS.current)).toHaveLength(2);
  expect(f.calls.some(c => c.path === P04_BASE + '/drafts/' + old.id)).toBe(false);
});

test('R1 a foreign completed result alone remains byte-identical when normal entry successfully creates a new document', async () => {
  const finished = finishedForeignRun(), bytes = f.seed(finished);
  const flow = f.make(); expect(await flow.begin()).toBe(true);
  expect(flow.snapshot()).toMatchObject({ phase: 'ready', run: { scope: currentScope, ui: { step: 0 } } });
  expect(f.storage.getString(keyFor(finished.id))).toBe(bytes);
  expect(f.writes()).toHaveLength(1);
  expect(f.writes()[0].path).not.toContain(finished.id);
});

test.each([
  ['SAVE', 'IN_FLIGHT'], ['SAVE', 'UNKNOWN'], ['RECORD', 'IN_FLIGHT'], ['RECORD', 'UNKNOWN'],
  ['SAVE', 'FAILED'], ['SAVE', 'CONFLICT'], ['CANCEL', 'UNKNOWN'],
] as const)('R1 foreign pending %s/%s blocks independent default entry before capacity/make/SAVE and preserves original intent bytes', async (command, outcome) => {
  const old = retainedRun();
  old.pending = { command, outcome, key: id(41), requestId: id(42), shiftId: id(43), version: 1,
    body: command === 'SAVE' ? body(OLD_SCAN) : { warehouse_id: WAREHOUSE, scan_session_id: OLD_SCAN } };
  const bytes = f.seed(old), flow = f.make();
  expect(await flow.begin()).toBe(false);
  expect(flow.snapshot()).toMatchObject({ phase: 'error', messageCode: 'P04_OTHER_DRAFT_PENDING' });
  expect(flow.snapshot().run).toBeUndefined();
  expect(f.storage.getString(keyFor(old.id))).toBe(bytes);
  expect(f.storage.keys().filter(k => k.startsWith('p04.runs.v1/'))).toEqual([keyFor(old.id)]);
  expect(f.calls.map(c => c.path)).toEqual([P04_BASE + '/context', P04_BASE + '/types']);
  expect(f.writes()).toEqual([]);
});

test.each([
  ['VALIDATE', 'IN_FLIGHT'], ['VALIDATE', 'UNKNOWN'], ['REVIEW', 'IN_FLIGHT'], ['REVIEW', 'UNKNOWN'],
] as const)('R1 foreign owner check %s/%s blocks default new entry without replay, normalization or ownership change', async (command, outcome) => {
  const old = retainedRun();
  old.ownerChecks = [{ command, outcome, requestId: id(44), shiftId: id(45), version: 1,
    body: { warehouse_id: WAREHOUSE, scan_session_id: OLD_SCAN, client_event_id: id(46),
      item: { raw_code: 'HN1|SKU=KEEP|ITEM=ORIGINAL', quantity: 1, scan_source: 'CAMERA' } } }];
  const bytes = f.seed(old), flow = f.make();
  expect(await flow.begin()).toBe(false);
  expect(flow.snapshot().messageCode).toBe('P04_OTHER_DRAFT_PENDING');
  expect(flow.snapshot().run).toBeUndefined();
  expect(f.storage.getString(keyFor(old.id))).toBe(bytes);
  expect(f.calls.map(c => c.path)).toEqual([P04_BASE + '/context', P04_BASE + '/types']);
  expect(f.writes()).toEqual([]);
});

test.each(['resume', 'result'] as const)('R1 explicit foreign %s still rejects its original target rather than hydrating, rebinding or creating a replacement', async mode => {
  const old = mode === 'resume' ? retainedRun() : finishedForeignRun();
  const bytes = f.seed(old), flow = f.make();
  const ok = mode === 'resume' ? await flow.begin(undefined, undefined, old.id) : await flow.begin(BUSINESS);
  expect(ok).toBe(false);
  expect(flow.snapshot().messageCode).toBe('P04_SESSION_CHANGED');
  expect(flow.snapshot().run).toBeUndefined();
  expect(f.storage.getString(keyFor(old.id))).toBe(bytes);
  expect(f.calls.map(c => c.path)).toEqual([P04_BASE + '/context', P04_BASE + '/types']);
  expect(f.writes()).toEqual([]);
});

test.each([false, true])('R1 same-family refresh=%s resumes original IDs even when a newer foreign checkpoint would otherwise win', async refresh => {
  const current = retainedRun(true, CURRENT_FAMILY, CURRENT_DOC, CURRENT_SCAN);
  const foreign = { ...retainedRun(), updatedAt: current.updatedAt + 100 };
  f.seed(current); const bytes = f.seed(foreign);
  if (refresh) setSession({ ...getSession()!, accessToken: 'synthetic-r01-refreshed-token' });
  const flow = f.make(); expect(await flow.begin()).toBe(true);
  expect(flow.snapshot()).toMatchObject({ phase: 'ready', resume: true,
    run: { id: CURRENT_DOC, identity: { documentId: CURRENT_DOC, scanSessionId: CURRENT_SCAN }, scope: currentScope } });
  expect(flow.resume()).toBe(true);
  expect(flow.snapshot().run!.ui).toEqual(current.ui);
  expect(f.storage.getString(keyFor(foreign.id))).toBe(bytes);
  expect(f.calls.map(c => c.path)).toEqual([P04_BASE + '/context', P04_BASE + '/types', P04_BASE + '/drafts/' + CURRENT_DOC]);
  expect(f.writes()).toEqual([]);
});

test.each(['inventory', 'shift'] as const)('R1 independent default entry still blocks unverified %s rather than forcing an information form', async gate => {
  const old = retainedRun(), bytes = f.seed(old);
  f.control.incompleteCapacity = gate === 'inventory'; f.control.missingCurrent = gate === 'shift';
  const flow = f.make(); expect(await flow.begin()).toBe(false);
  expect(flow.snapshot().messageCode).toBe(gate === 'inventory' ? 'P03_INVENTORY_UNVERIFIED' : 'P04_SHIFT_ADMISSION_REQUIRED');
  expect(f.storage.getString(keyFor(old.id))).toBe(bytes);
  expect(f.writes()).toEqual([]);
});

function inFamily(run: P04Run, family: string): P04Run {
  return {
    ...run, scope: { ...run.scope, authSessionId: family },
    ...(run.server ? { server: { ...run.server, auth_session_id: family } } : {}),
  };
}

const hiddenBlockers = (['foreign', 'current'] as const).flatMap(family => ([
  ['closed-pending', 'UNKNOWN'], ['closed-pending', 'IN_FLIGHT'],
  ['result-pending', 'UNKNOWN'], ['result-pending', 'IN_FLIGHT'],
  ['result-owner-check', 'UNKNOWN'], ['result-owner-check', 'IN_FLIGHT'],
] as const).map(([shape, outcome]) => ({ family, shape, outcome })));

test.each(hiddenBlockers)('R1 v2 $family $shape/$outcome fences NEW entry before presentation filtering, capacity or mutation', async ({ family, shape, outcome }) => {
  let retained = shape === 'closed-pending'
    ? { ...retainedRun(), closed: true }
    : finishedForeignRun();
  retained = inFamily(retained, family === 'current' ? CURRENT_FAMILY : OLD_FAMILY);
  if (shape === 'result-owner-check') {
    retained.ownerChecks = [{ command: 'REVIEW', outcome, requestId: id(71), shiftId: id(72), version: 1,
      body: { warehouse_id: WAREHOUSE, scan_session_id: retained.identity.scanSessionId } }];
  } else {
    retained.pending = { command: 'SAVE', outcome, key: id(73), requestId: id(74), shiftId: id(75), version: 1,
      body: body(retained.identity.scanSessionId) };
  }
  const bytes = f.seed(retained), flow = f.make();
  expect(await flow.begin()).toBe(false);
  expect(flow.snapshot()).toMatchObject({ phase: 'error', messageCode: 'P04_OTHER_DRAFT_PENDING' });
  expect(flow.snapshot().run).toBeUndefined();
  expect(f.storage.getString(keyFor(retained.id))).toBe(bytes);
  expect(f.storage.keys().filter(key => key.startsWith('p04.runs.v1/'))).toEqual([keyFor(retained.id)]);
  expect(f.calls.map(call => [call.method ?? 'GET', call.path])).toEqual([
    ['GET', P04_BASE + '/context'], ['GET', P04_BASE + '/types'],
  ]);
  expect(f.writes()).toEqual([]);
});

const settledRows = (['foreign', 'current'] as const).flatMap(family =>
  (['closed', 'result'] as const).map(shape => ({ family, shape })));

test.each(settledRows)('R1 v2 settled $family $shape row with old unsaved metadata does not falsely block NEW entry', async ({ family, shape }) => {
  const retained = inFamily(shape === 'closed'
    ? { ...retainedRun(false), closed: true }
    : finishedForeignRun(), family === 'current' ? CURRENT_FAMILY : OLD_FAMILY);
  // Closed/finished presentation state must not become an unsaved-open-draft gate.
  retained.ui = { ...retained.ui, note: 'Retained final metadata differs from its saved snapshot' };
  const bytes = f.seed(retained), flow = f.make();
  expect(await flow.begin()).toBe(true);
  expect(flow.snapshot()).toMatchObject({ phase: 'ready', run: { scope: currentScope, ui: { step: 0, name: 'PN-TEST-R01-FRESH' } } });
  expect(flow.snapshot().run!.id).not.toBe(retained.id);
  expect(f.writes()).toHaveLength(1);
  expect(f.writes()[0]).toMatchObject({ method: 'PUT', path: P04_BASE + '/drafts/' + flow.snapshot().run!.id });
  if (family === 'foreign') expect(f.storage.getString(keyFor(retained.id))).toBe(bytes);
});

test('R1 v2 exact current-family closed UNKNOWN target can resume for reconciliation without the NEW-document fence adopting foreign work', async () => {
  const target = { ...retainedRun(true, CURRENT_FAMILY, CURRENT_DOC, CURRENT_SCAN), closed: true };
  target.pending = { command: 'SAVE', outcome: 'UNKNOWN', key: id(76), requestId: id(77), shiftId: SHIFT,
    version: 1, body: body(CURRENT_SCAN, target.ui.name) };
  const foreign = { ...retainedRun(), closed: true };
  foreign.pending = { command: 'RECORD', outcome: 'UNKNOWN', key: id(78), requestId: id(79), shiftId: id(80),
    version: 1, body: { warehouse_id: WAREHOUSE, scan_session_id: OLD_SCAN } };
  f.seed(target); const foreignBytes = f.seed(foreign), flow = f.make();
  expect(await flow.begin(undefined, undefined, target.id)).toBe(true);
  expect(flow.snapshot()).toMatchObject({ phase: 'ready', run: {
    id: target.id, identity: target.identity, scope: currentScope, closed: false, pending: target.pending,
  } });
  expect(f.storage.getString(keyFor(foreign.id))).toBe(foreignBytes);
  expect(f.calls.map(call => call.path)).toEqual([P04_BASE + '/context', P04_BASE + '/types']);
  expect(f.writes()).toEqual([]);
});
