/** Isolated contracts: no local server, network, physical device, or stock writes. */
import { createP04Flow } from '../src/features/inbound/p04Flow';
import { createP04Service, P04_BASE } from '../src/services/wms/p04Inbound';
import { createMemoryBackend, createStorage } from '../src/storage/storage';
import { AppError } from '../src/errors/AppError';
import { logger } from '../src/logging/logger';
import type { P03Client } from '../src/services/wms/p03Drafts';
import type { RequestOptions } from '../src/api/client';
import { createP04ReviewService, P04_REVIEW_SESSION } from '../src/web/p04ReviewService';

const session = P04_REVIEW_SESSION;
function fixture() {
  const storage = createStorage(createMemoryBackend());
  const context = {
    actor_id: session.userId, auth_session_id: session.authSessionId,
    active_warehouse_id: session.activeWarehouseId,
    warehouse_context: { status: 'READY' }, warehouse_status: 'ACTIVE',
    inbound_supported: true,
    permissions: { read: true, save: true, cancel: true, record: true },
    available_warehouses: [{ warehouse_id: session.activeWarehouseId, status: 'ACTIVE', name: 'Kho fixture' }],
  };
  let types: unknown = [{ id: 'receipt', code: 'receipt', label: 'Nhập kho', allowed: true }];
  let failure: AppError | undefined;
  let preflightFailure: AppError | undefined;
  let numbered = false;
  let contextCount = 0;
  const calls: RequestOptions[] = [];
  const client = { request: jest.fn(async (options: RequestOptions) => {
    calls.push(options);
    if (options.path === P04_BASE + '/context') {
      if (++contextCount > 1 && preflightFailure) throw preflightFailure;
      return { status: 200, data: { success: true, data: { ...context, ...(numbered ? { document_number_assignment: 'WITH_DRAFT_SAVE' } : {}) }, meta: { contract: 'mini-app-p04-v1' } } };
    }
    if (options.path === P04_BASE + '/types') {
      if (failure) throw failure;
      return { status: 200, data: { success: true, data: types, meta: { contract: 'mini-app-p04-v1' } } };
    }
    throw new Error('Unexpected route in isolated GET fixture');
  }) } as unknown as P03Client;
  const service = createP04Service(client, () => session);
  const capacity = jest.fn(async () => undefined);
  const make = () => createP04Flow({ service, storage, getSession: () => session, checkDraftLimit: capacity });
  return { storage, calls, service, capacity, make, fail: (e: AppError | undefined) => { failure = e; }, invalidTypes: () => { types = [{ id: 'wrong' }]; }, failNumberPreflight: () => { numbered = true; preflightFailure = new AppError({ kind: 'timeout', message: 'fixture context preflight timeout' }); } };
}
beforeEach(() => jest.spyOn(logger, 'warn').mockImplementation(() => undefined));
afterEach(() => jest.restoreAllMocks());

test('fresh store accepts backend-shaped context and types HTTP200 before creating a local run', async () => {
  const f = fixture(), flow = f.make();
  expect(await flow.begin()).toBe(true);
  expect(flow.snapshot().phase).toBe('ready');
  expect(flow.snapshot().run!.scope.authSessionId).toBe(session.authSessionId);
  expect(f.capacity).toHaveBeenCalledTimes(1);
  expect(f.calls.every(c => (c.method ?? 'GET') === 'GET')).toBe(true);
  flow.dispose();
});

test.each(['network', 'timeout', 'parse', 'unknown', 'cancelled', 'blocked_by_edge', 'http'] as const)(
  'initial %s read failure identifies the failed read, without inventing an uncertain submitted command', async kind => {
    const f = fixture();
    f.fail(new AppError({ kind, ...(kind === 'http' ? { status: 503 } : {}), code: 'FIXTURE_READ_FAILURE', message: 'private body should never be logged' }));
    const flow = f.make();
    expect(await flow.begin()).toBe(false);
    const state = flow.snapshot();
    expect(state.message).toMatch(/loại phiếu nhập/i);
    expect(state.message).not.toContain('Chưa xác định kết quả');
    expect(state.message).not.toContain('private body');
    expect(state.run).toBeUndefined();
    expect(state.bootstrapFailure).toMatchObject({ stage: 'types', kind, code: 'FIXTURE_READ_FAILURE' });
    expect(f.capacity).not.toHaveBeenCalled();
    expect(f.storage.keys()).toEqual([]);
    expect(JSON.stringify((logger.warn as jest.Mock).mock.calls)).not.toContain('private body');
    flow.dispose();
  },
);

test('HTTP200 with a rejected types contract reports a types read error and retains the decoder code', async () => {
  const f = fixture(); f.invalidTypes(); const flow = f.make();
  expect(await flow.begin()).toBe(false);
  expect(flow.snapshot().message).toMatch(/loại phiếu nhập/i);
  expect(flow.snapshot().bootstrapFailure).toMatchObject({ stage: 'types', kind: 'parse', code: 'INVALID_P04_RESPONSE' });
  expect(f.calls).toHaveLength(2);
  expect(f.capacity).not.toHaveBeenCalled();
  flow.dispose();
});

test('read retry is safe and clears the prior stage failure after successful validation', async () => {
  const f = fixture(); f.fail(new AppError({ kind: 'network', message: 'fixture' }));
  const flow = f.make(); await flow.begin(); f.fail(undefined);
  expect(await flow.begin()).toBe(true);
  expect(flow.snapshot()).toMatchObject({ phase: 'ready', busy: false });
  expect(flow.snapshot().bootstrapFailure).toBeUndefined();
  expect(flow.snapshot().message).toBeUndefined();
  expect(f.calls.every(c => (c.method ?? 'GET') === 'GET')).toBe(true);
  flow.dispose();
});

test.each([null, [], 'old row', { id: 'legacy', pending: { outcome: 'UNKNOWN', key: 'held-key', body: { note: 'Giữ nguyên' } } }])(
  'unreadable retained row blocks safely without deleting, replacing, adopting or logging its content: %p', async raw => {
    const f = fixture(), key = 'p04.runs.v1/retained';
    f.storage.setObject(key, raw); const bytes = f.storage.getString(key);
    const flow = f.make();
    expect(await flow.begin()).toBe(false);
    expect(flow.snapshot().messageCode).toBe('P04_LOCAL_RECOVERY_REQUIRED');
    expect(flow.snapshot().message).toMatch(/dữ liệu.*phiếu.*giữ nguyên/i);
    expect(flow.snapshot().bootstrapFailure).toMatchObject({ stage: 'local-drafts' });
    expect(flow.snapshot().run).toBeUndefined();
    expect(f.capacity).not.toHaveBeenCalled();
    expect(f.storage.getString(key)).toBe(bytes);
    expect(f.storage.keys()).toEqual([key]);
    expect(JSON.stringify((logger.warn as jest.Mock).mock.calls)).not.toContain('held-key');
    flow.dispose();
  },
);

test('a real uncertain SAVE keeps its exact intent and existing reconciliation message', async () => {
  const service = createP04ReviewService({ scenario: 'save-timeout' });
  const flow = createP04Flow({ service, storage: createStorage(createMemoryBackend()), getSession: () => session });
  await flow.begin();
  flow.metadata({ ...flow.snapshot().run!.ui, name: 'Fixture', inboundCategory: 'PRODUCT', note: 'Trigger the next isolated SAVE' });
  await flow.next();
  await flow.scan('HN1|SKU=DCJZ2090i|ITEM=LOCAL-01', 'MANUAL');
  const before = flow.snapshot().run!;
  expect(before.pending!.outcome).toBe('UNKNOWN');
  expect(flow.snapshot().message).toContain('Chưa xác định kết quả');
  expect(flow.snapshot().bootstrapFailure).toBeUndefined();
  await flow.begin();
  expect(flow.snapshot().run!.pending).toEqual(before.pending);
  flow.dispose();
});

test('number-allocation preflight read failure remains a read error before any SAVE intent or PUT exists', async () => {
  const f = fixture(); f.failNumberPreflight(); const flow = f.make();
  expect(await flow.begin()).toBe(false);
  expect(flow.snapshot().run!.pending).toBeUndefined();
  expect(flow.snapshot().bootstrapFailure).toMatchObject({ stage: 'prepare-draft', kind: 'timeout' });
  expect(flow.snapshot().message).not.toContain('Chưa xác định kết quả');
  expect(f.calls.every(c => (c.method ?? 'GET') === 'GET')).toBe(true);
  flow.dispose();
});

async function checkpoint() {
  const service = createP04ReviewService(), storage = createStorage(createMemoryBackend());
  const flow = createP04Flow({ service, storage, getSession: () => session });
  await flow.begin(); const run = flow.snapshot().run!; flow.dispose();
  return { storage, run, make: () => createP04Flow({ service, storage, getSession: () => session }) };
}

test('mismatched key/embedded identity cannot overwrite another retained UNKNOWN journal', async () => {
  const f = await checkpoint(), originalKey = 'p04.runs.v1/' + f.run.id;
  const otherId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', otherKey = 'p04.runs.v1/' + otherId;
  const held = { ...f.run, pending: { command: 'SAVE', key: 'held-original-key', version: 0, body: { note: 'Giữ nguyên' }, outcome: 'UNKNOWN' } };
  f.storage.setObject(originalKey, held);
  f.storage.setObject(otherKey, { ...f.run, updatedAt: f.run.updatedAt + 100 });
  const bytes = [f.storage.getString(originalKey), f.storage.getString(otherKey)];
  const flow = f.make(); expect(await flow.begin()).toBe(false);
  expect(flow.snapshot().messageCode).toBe('P04_LOCAL_RECOVERY_REQUIRED');
  expect(flow.snapshot().run).toBeUndefined();
  expect([f.storage.getString(originalKey), f.storage.getString(otherKey)]).toEqual(bytes);
  flow.dispose();
});

test.each([
  { ownerChecks: {} }, { ownerChecks: [null] },
  { pending: [] }, { pending: { outcome: 'UNKNOWN' } },
  { ui: { name: 'Retained', step: 0, codes: [], note: {} } },
])('damaged nested checkpoint is blocked before adoption and byte-preserved: %p', async patch => {
  const f = await checkpoint(), key = 'p04.runs.v1/' + f.run.id;
  f.storage.setObject(key, { ...f.run, ...patch }); const bytes = f.storage.getString(key);
  const flow = f.make(); expect(await flow.begin()).toBe(false);
  expect(flow.snapshot().messageCode).toBe('P04_LOCAL_RECOVERY_REQUIRED');
  expect(flow.snapshot().run).toBeUndefined(); expect(f.storage.getString(key)).toBe(bytes);
  flow.dispose();
});
