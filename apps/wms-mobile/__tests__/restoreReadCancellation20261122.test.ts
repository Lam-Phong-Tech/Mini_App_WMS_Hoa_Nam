/** Offline regression tests: real services/client, deferred fake HTTP only. */
import {apiClient, createApiClient, type ApiResponse} from '../src/api/client';
import {AppError} from '../src/errors/AppError';
import {
  clearRefreshInFlight, clearSession, getRefreshInFlight, getSession,
  persistSession,
} from '../src/auth/session';
import {readSecureRefreshToken, clearSecureRefreshToken} from '../src/auth/secureRefreshToken';
import {getRefreshAttempts, resetRefreshState} from '../src/auth/tokenRefresh';
import {hasServerTime, resetServerClock} from '../src/auth/serverClock';
import {createMemoryBackend, createStorage, getAppStorage, setAppStorageForTesting} from '../src/storage/storage';
import {fetchCurrentWorkShift, type WorkShift} from '../src/services/wms/workShift';
import {getShiftState, resetShiftState} from '../src/shift/shiftState';

const actor = '22222222-2222-4222-8222-222222222222';
const family = '33333333-3333-4333-8333-333333333333';
const warehouse = '11111111-1111-4111-8111-111111111111';
const initialSession = {accessToken: 'offline-access', refreshToken: 'offline-refresh',
  userId: actor, authSessionId: family, activeWarehouseId: warehouse};
const environment = {name: 'dev-test', label: 'Offline QA', apiBaseUrl: 'https://example.invalid',
  requestTimeoutMs: 30000, expectedTier: 'dev-test', environmentClassVerified: true,
  wmsGateApproved: true, behindEdgeProxy: false} as const;
const log = {debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn()};
const timestamp = '2026-11-22T10:00:00Z';
const rotated = {data: {access_token: 'rotated-access', refresh_token: 'rotated-refresh', expires_in: 3600}};
const active: WorkShift = {shift_id: '44444444-4444-4444-8444-444444444444',
  actor_id: actor, auth_session_id: family, warehouse_id: warehouse,
  status: 'ACTIVE', started_at: timestamp, preview_ready: true};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (cause: Error) => void;
  const promise = new Promise<T>((yes, no) => {resolve = yes; reject = no;});
  return {promise, resolve, reject};
}
const outcome = <T,>(promise: Promise<T>) => promise.then(
  value => ({value, error: undefined}), error => ({value: undefined, error}),
);
function response(status: number, body: unknown): Response {
  return {ok: status >= 200 && status < 300, status, headers: {get: () => null},
    text: async () => JSON.stringify(body)} as unknown as Response;
}
function storageSnapshot() {
  const storage = getAppStorage();
  return Object.fromEntries(storage.keys().sort().map(key => [key, storage.getString(key)]));
}
function currentNull(mode: 'ENABLED' | 'DRAINING'): ApiResponse<unknown> {
  return {status: 200, data: {success: true, data: null, meta: {shift_admission: {
    contract: 'p01-p14-admission-v1', revision: 'p01-p14-admission-r1',
    actor_id: actor, auth_session_id: family, warehouse_id: warehouse,
    warehouse_context: {status: 'READY'}, mode, tracked_family: true,
    owner_fence_required: true, current_state: 'NO_ACTIVE_SHIFT',
    current_state_source: 'OWNED_ACTIVE_SHIFT_QUERY', current_shift_id: null,
    current_tracking_contract: null, new_tracked_start_supported: mode === 'ENABLED',
    new_shift_tracking_contract: mode === 'ENABLED' ? 'p14-shift-v1' : null,
    unavailable_reason: mode === 'ENABLED' ? null : 'SHIFT_START_PAUSED',
    local_state_verified: false, legacy_upgrade_allowed: false,
    legacy_fallback_authorized: false, owner_coverage: 'PARTIAL_EXPLICIT_OWNER_PROTOCOLS',
    pending_start_end_policy: 'RECONCILE_ORIGINAL_IDENTITY_BEFORE_NEW_START',
    admission_scope: 'SERVER_CHECK_ONLY_REQUIRES_LOCAL_RECONCILIATION_AND_USER_INTENT',
    freshness: 'REOBSERVE_BEFORE_START_SERVER_REVALIDATES', observed_at: timestamp,
  }}}};
}

beforeEach(async () => {
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  clearSession(); clearRefreshInFlight(); resetRefreshState(); resetServerClock(); resetShiftState();
  await clearSecureRefreshToken();
  await persistSession(initialSession);
  getAppStorage().setObject('work-shift.start.pending', {outcome: 'UNKNOWN', key: 'original-start', body: {warehouse_id: warehouse}});
  getAppStorage().setObject('shift.end.check-only:' + JSON.stringify({actorId: actor, authSessionId: family, warehouseId: warehouse}), {outcome: 'UNKNOWN', key: 'original-end'});
  getAppStorage().setObject('business.UNKNOWN', {key: 'original-command', body: {unchanged: true}});
  getAppStorage().setObject('draft:retained', {lines: [{quantity: 2}]});
});
afterEach(async () => {
  jest.restoreAllMocks();
  clearSession(); clearRefreshInFlight(); resetRefreshState(); resetServerClock(); resetShiftState();
  await clearSecureRefreshToken();
});

test('cancelled older null/ENABLED cannot replace newer null/DRAINING or touch journals', async () => {
  const older = deferred<ApiResponse<unknown>>();
  jest.spyOn(apiClient, 'get').mockImplementationOnce(() => older.promise as never)
    .mockResolvedValueOnce(currentNull('DRAINING') as never);
  const controller = new AbortController();
  const pending = outcome(fetchCurrentWorkShift({signal: controller.signal}));
  controller.abort();
  await expect(fetchCurrentWorkShift()).resolves.toBeNull();
  const state = getShiftState(), stored = storageSnapshot();
  expect(state.admission).toMatchObject({mode: 'DRAINING', new_tracked_start_supported: false});
  older.resolve(currentNull('ENABLED'));
  const result = await pending;
  expect(getShiftState()).toBe(state);
  expect(storageSnapshot()).toEqual(stored);
  expect(result.error).toMatchObject({kind: 'cancelled'});
});

test.each(['ACTIVE', 'malformed'] as const)('cancelled %s current reply is rejected before parse/publication', async kind => {
  const reply = deferred<ApiResponse<unknown>>();
  jest.spyOn(apiClient, 'get').mockImplementation(() => reply.promise as never);
  const controller = new AbortController();
  const state = getShiftState(), stored = storageSnapshot();
  const pending = outcome(fetchCurrentWorkShift({signal: controller.signal}));
  controller.abort();
  reply.resolve({status: 200, data: {success: true, data: kind === 'ACTIVE' ? active : {bad: true}}});
  const result = await pending;
  expect(getShiftState()).toBe(state);
  expect(storageSnapshot()).toEqual(stored);
  expect(result.error).toMatchObject({kind: 'cancelled'});
});

test.each(['GET', 'HEAD'] as const)('cancelled %s rejects an abort-ignoring fetch before response side effects', async method => {
  const fetched = deferred<Response>();
  const fetchImpl = jest.fn(() => fetched.promise);
  const client = createApiClient({environment, fetchImpl, log});
  const controller = new AbortController(), stored = storageSnapshot();
  const pending = outcome(client.request({path: '/read', method, signal: controller.signal}));
  controller.abort();
  fetched.resolve(response(200, {data: {}, meta: {timestamp}}));
  const result = await pending;
  expect(hasServerTime()).toBe(false);
  expect(storageSnapshot()).toEqual(stored);
  expect(result.error).toMatchObject({kind: 'cancelled'});
});

test.each([
  ['identity policy', 200, {data: {id: actor, auth_session_id: family, account_session_policy: {
    enabled: true, version: 'auth-session-replacement-v1', scope: 'ACCOUNT_ALL_CLIENTS', replacement_error: 'AUTH_SESSION_REPLACED'}}}],
  ['nonterminal 401', 401, {error_code: 'UNAUTHENTICATED'}],
  ['terminal 401', 401, {error_code: 'AUTH_SESSION_REPLACED'}],
  ['password gate', 403, {error_code: 'PASSWORD_CHANGE_REQUIRED'}],
] as const)('cancelled JSON body (%s) cannot publish auth state or newly refresh', async (_name, status, body) => {
  const text = deferred<string>(), reading = deferred<void>();
  const calls: string[] = [];
  const fetchImpl: typeof fetch = async input => {
    calls.push(String(input));
    if (String(input).endsWith('/auth/refresh')) return response(200, rotated);
    return {...response(status, {}), text: () => {reading.resolve(); return text.promise;}} as Response;
  };
  const client = createApiClient({environment, fetchImpl, log});
  const controller = new AbortController(), stored = storageSnapshot(), session = getSession();
  const pending = outcome(client.get('/api/v1/auth/me', {signal: controller.signal}));
  await reading.promise;
  controller.abort();
  text.resolve(JSON.stringify({...body, meta: {timestamp}}));
  const result = await pending;
  expect(calls).toEqual(['https://example.invalid/api/v1/auth/me']);
  expect(getRefreshAttempts()).toBe(0);
  expect(getRefreshInFlight()).toBeUndefined();
  expect(getSession()).toBe(session);
  expect(await readSecureRefreshToken()).toBe('offline-refresh');
  expect(storageSnapshot()).toEqual(stored);
  expect(hasServerTime()).toBe(false);
  expect(result.error).toMatchObject({kind: 'cancelled'});
});

test('cancelled body rejection cannot enter the auth retry catch path', async () => {
  const text = deferred<string>(), reading = deferred<void>();
  const fetchImpl = jest.fn(async (input: RequestInfo | URL) => String(input).endsWith('/auth/refresh')
    ? response(200, rotated)
    : {...response(401, {}), text: () => {reading.resolve(); return text.promise;}} as Response);
  const client = createApiClient({environment, fetchImpl, log});
  const controller = new AbortController(), stored = storageSnapshot();
  const pending = outcome(client.get('/read', {signal: controller.signal}));
  await reading.promise;
  controller.abort();
  text.reject(new AppError({kind: 'auth', status: 401, code: 'UNAUTHENTICATED', message: 'Deferred adapter rejection'}));
  const result = await pending;
  expect(fetchImpl).toHaveBeenCalledTimes(1);
  expect(getRefreshAttempts()).toBe(0);
  expect(storageSnapshot()).toEqual(stored);
  expect(result.error).toMatchObject({kind: 'cancelled'});
});

test('cancelled blob read cannot return an abort-ignoring body', async () => {
  const body = deferred<Blob>(), reading = deferred<void>();
  const fetchImpl: typeof fetch = async () => ({...response(200, {}),
    blob: () => {reading.resolve(); return body.promise;}} as Response);
  const client = createApiClient({environment, fetchImpl, log});
  const controller = new AbortController(), stored = storageSnapshot();
  const pending = outcome(client.get('/api/v1/mini-app/warranty-attachments/44444444-4444-4444-8444-444444444444/download', {
    signal: controller.signal, responseType: 'blob',
  }));
  await reading.promise;
  controller.abort();
  body.resolve({size: 7, type: 'application/pdf'} as Blob);
  const result = await pending;
  expect(result.error).toMatchObject({kind: 'cancelled'});
  expect(storageSnapshot()).toEqual(stored);
});

test('cancelling the initiating GET preserves an already dispatched refresh and rotated token persistence', async () => {
  const text = deferred<string>(), refreshing = deferred<void>();
  const calls: string[] = [];
  const fetchImpl: typeof fetch = async input => {
    calls.push(String(input));
    return String(input).endsWith('/auth/refresh')
      ? {...response(200, {}), text: () => {refreshing.resolve(); return text.promise;}} as Response
      : response(401, {error_code: 'UNAUTHENTICATED'});
  };
  const client = createApiClient({environment, fetchImpl, log});
  const controller = new AbortController();
  const journals = Object.fromEntries(Object.entries(storageSnapshot()).filter(([key]) => key !== 'auth.session'));
  const pending = outcome(client.get('/read', {signal: controller.signal}));
  await refreshing.promise;
  expect(getRefreshInFlight()).toBeDefined();
  controller.abort();
  text.resolve(JSON.stringify(rotated));
  const result = await pending;
  expect(result.error).toMatchObject({kind: 'cancelled'});
  expect(calls).toEqual(['https://example.invalid/read', 'https://example.invalid/api/v1/auth/refresh']);
  expect(getRefreshAttempts()).toBe(1);
  expect(getSession()).toMatchObject({accessToken: 'rotated-access', refreshToken: 'rotated-refresh', userId: actor, authSessionId: family});
  expect(await readSecureRefreshToken()).toBe('rotated-refresh');
  expect(getRefreshInFlight()).toBeUndefined();
  for (const [key, value] of Object.entries(journals)) expect(getAppStorage().getString(key)).toBe(value);
});

test.each([
  ['/offline-command', 'fetch'], ['/offline-command', 'body'],
  ['/api/v1/auth/refresh', 'fetch'], ['/api/v1/auth/refresh', 'body'],
] as const)('already sent POST %s retains its receipt after cancellation during %s', async (path, phase) => {
  const fetched = deferred<Response>(), text = deferred<string>(), reading = deferred<void>();
  const receipt = path.endsWith('/refresh') ? rotated : {success: true, data: {receipt: 'original-command'}};
  const fetchImpl: typeof fetch = () => phase === 'fetch' ? fetched.promise : Promise.resolve({
    ...response(200, {}), text: () => {reading.resolve(); return text.promise;},
  } as Response);
  const client = createApiClient({environment, fetchImpl, log});
  const controller = new AbortController();
  const pending = client.request({method: 'POST', path, body: {refresh_token: 'offline-refresh'}, signal: controller.signal});
  if (phase === 'body') await reading.promise;
  controller.abort();
  if (phase === 'fetch') fetched.resolve(response(200, receipt));
  else text.resolve(JSON.stringify(receipt));
  await expect(pending).resolves.toMatchObject({status: 200, data: receipt});
});
