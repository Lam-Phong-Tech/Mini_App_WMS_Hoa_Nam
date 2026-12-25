import {
  clearSession, decodeAccountSessionPolicy, getSession, getSessionGeneration,
  observeAccountSessionPolicy, setSession, updateSessionIdentity, hydrateSession,
  type Session,
} from '../src/auth/session';
import { createMemoryBackend, createStorage, getAppStorage, setAppStorageForTesting } from '../src/storage/storage';
import { createApiClient } from '../src/api/client';
import { ENVIRONMENTS } from '../src/config/env';
import { AppError, messageForUser } from '../src/errors/AppError';
import { classifyLoginError, login } from '../src/services/wms/auth';
import { sessionFromRefresh } from '../src/auth/tokenRefresh';

const family = { accessToken: 'fixture-A', refreshToken: 'fixture-RA', userId: 'actor-a', authSessionId: 'family-a', activeWarehouseId: 'warehouse-a' };
const v1 = () => ({ version: 'auth-session-replacement-v1', enabled: true,
  scope: 'ACCOUNT_ALL_CLIENTS', replacement_error: 'AUTH_SESSION_REPLACED' });
const v2 = (mode = 'CONTROLLED_MULTI_SESSION') => ({
  version: 'auth-session-policy-v2', revision: 'controlled-multi-session-r1', enabled: true,
  mode, scope: 'ACCOUNT_AUTH_SESSION_FAMILIES', count_unit: 'ACTIVE_AUTH_SESSION_FAMILY',
  max_active_families: 2, stable_session_required: true, automatic_eviction: false, role_exemptions: [],
  limit_error: 'AUTH_SESSION_LIMIT_REACHED', logout_scope: 'CURRENT_AUTH_SESSION_FAMILY',
  replay_scope: 'PERSISTED_PRESENTED_TOKEN_FAMILY_ONLY', global_security_revocation_preserved: true,
  replacement_error: 'AUTH_SESSION_REPLACED', automatic_login_retry: false,
});
const me = (policy: unknown = v1()) => ({ id: family.userId, auth_session_id: family.authSessionId,
  active_warehouse_id: family.activeWarehouseId, account_session_policy: policy });
const response = (status: number, body: unknown) => ({ ok: status < 400, status,
  headers: { get: () => null }, text: async () => JSON.stringify(body) } as unknown as Response);
const environment = { ...ENVIRONMENTS['dev-test'], wmsGateApproved: true };
const staleV2Session = () => ({ ...family, accountSessionPolicy: 'auth-session-policy-v2' } as unknown as Session);
beforeEach(() => {
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  setSession(family);
  getAppStorage().setObject('test.owner.UNKNOWN', { key: 'original-command', version: 7, warehouse: 'warehouse-a' });
});
afterEach(() => clearSession());

test('recognizes only enabled v1 replacement metadata', () => {
  expect(decodeAccountSessionPolicy(v1())).toBe('auth-session-replacement-v1');
  expect(decodeAccountSessionPolicy({ ...v1(), enabled: false })).toBeUndefined();
  expect(decodeAccountSessionPolicy({ ...v1(), scope: 'OTHER' })).toBeUndefined();
});
test.each(['CONTROLLED_MULTI_SESSION', 'CONTROLLED_MULTI_SESSION_DRAINING'])(
  'ignores removed v2 mode %s without pretending the server is v1', mode => {
    expect(decodeAccountSessionPolicy(v2(mode))).toBeUndefined();
    observeAccountSessionPolicy(me(v2(mode)), getSessionGeneration());
    expect(getSession()?.accountSessionPolicy).toBeUndefined();
  },
);
test('v1 discovery stays scoped to the current actor/family/generation', () => {
  const generation = getSessionGeneration();
  observeAccountSessionPolicy({ ...me(), auth_session_id: 'another-family' }, generation);
  expect(getSession()?.accountSessionPolicy).toBeUndefined();
  observeAccountSessionPolicy(me(), generation);
  expect(getSession()?.accountSessionPolicy).toBe('auth-session-replacement-v1');
  expect(getSessionGeneration()).toBe(generation);
  setSession({ ...family, authSessionId: 'new-family' });
  observeAccountSessionPolicy(me(), generation);
  expect(getSession()?.accountSessionPolicy).toBeUndefined();
});
test.each([['v1', v1(), 'auth-session-replacement-v1'], ['removed v2', v2(), undefined]])(
  'login decodes %s metadata while preserving identity', async (_name, policy, expected) => {
    const session = await login({ email: 'fixture@example.test', password: 'fixture-only' }, {
      post: async () => ({ success: true, data: { access_token: 'fixture-B', refresh_token: 'fixture-RB',
        expires_in: 3600, token_type: 'Bearer', user: { ...me(policy), auth_session_id: 'family-b' } } }),
      now: () => 1794000000000,
    });
    expect(session.accountSessionPolicy).toBe(expected);
    expect(session.authSessionId).toBe('family-b');
  },
);
test('initial identity read can retain v1 when cached tokens lack identity', () => {
  setSession({ accessToken: 'fixture-bootstrap', refreshToken: 'fixture-bootstrap-refresh' });
  updateSessionIdentity({ userId: family.userId, authSessionId: family.authSessionId,
    activeWarehouseId: family.activeWarehouseId, accountSessionPolicy: 'auth-session-replacement-v1' });
  expect(getSession()).toMatchObject({ accountSessionPolicy: 'auth-session-replacement-v1',
    authSessionId: 'family-a', activeWarehouseId: 'warehouse-a', accessToken: 'fixture-bootstrap' });
});
test('stale v2 metadata is removed from persisted sessions without dropping credentials or journals', async () => {
  clearSession();
  getAppStorage().setObject('auth.session', staleV2Session());
  getAppStorage().setObject('auth.refresh.inflight', { startedAtMs: 42 });
  const hydrated = await hydrateSession();
  expect(hydrated).toMatchObject(family);
  expect(hydrated?.accountSessionPolicy).toBeUndefined();
  expect(getAppStorage().getObject<Record<string, unknown>>('auth.session')?.accountSessionPolicy).toBeUndefined();
  expect(getAppStorage().getObject<Record<string, unknown>>('auth.session')?.refreshToken).toBeUndefined();
  expect(getAppStorage().getObject('test.owner.UNKNOWN')).toMatchObject({ key: 'original-command', version: 7 });
  expect(getAppStorage().getObject('auth.refresh.inflight')).toEqual({ startedAtMs: 42 });
});
test('setSession cannot re-persist a removed policy from an old caller', () => {
  const generation = getSessionGeneration();
  setSession(staleV2Session());
  expect(getSession()).toMatchObject(family);
  expect(getSession()?.accountSessionPolicy).toBeUndefined();
  expect(getSessionGeneration()).toBe(generation);
});
test('refresh retains v1 and removes stale v2 metadata', () => {
  const payload = { access_token: 'fixture-B', refresh_token: 'fixture-RB', expires_in: 3600 };
  const next = sessionFromRefresh(payload, 1000, { ...family, accountSessionPolicy: 'auth-session-replacement-v1' });
  expect(next).toMatchObject({ accountSessionPolicy: 'auth-session-replacement-v1',
    userId: 'actor-a', authSessionId: 'family-a', activeWarehouseId: 'warehouse-a' });
  expect(sessionFromRefresh(payload, 1000, staleV2Session()).accountSessionPolicy).toBeUndefined();
});
test('v1 command preflight preserves the exact body/key/version headers', async () => {
  observeAccountSessionPolicy(me(), getSessionGeneration());
  const fetcher = jest.fn(async (url: RequestInfo | URL, _init?: RequestInit) => String(url).endsWith('/auth/me')
    ? response(200, { data: me() }) : response(200, { success: true }));
  const client = createApiClient({ environment, fetchImpl: fetcher });
  const body = { raw_code: 'Exact Case', quantity: 1 };
  await client.request({ method: 'POST', path: '/api/v1/mini-app/outbound-documents/doc-a/post-issue', body,
    headers: { 'Idempotency-Key': 'original-key', 'If-Match': '"7"' } });
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(String(fetcher.mock.calls[0][0])).toContain('/auth/me');
  expect(fetcher.mock.calls[1][1]).toMatchObject({ body: JSON.stringify(body),
    headers: expect.objectContaining({ 'Idempotency-Key': 'original-key', 'If-Match': '"7"' }) });
});
test.each(['AUTH_SESSION_LIMIT_REACHED', 'AUTH_SESSION_ADMISSION_DRAINING'])(
  'a backend still returning %s is reported as awaiting v1 configuration without retry/logout', async code => {
    const fetcher = jest.fn(async () => response(409, { error_code: code, message: 'opaque backend wording' }));
    const client = createApiClient({ environment, fetchImpl: fetcher });
    await expect(client.request({ method: 'POST', path: '/api/v1/auth/login', body: { email: 'fixture@example.test', password: 'fixture-only' } }))
      .rejects.toMatchObject({ code, status: 409 });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(getSession()?.authSessionId).toBe('family-a');
    expect(getAppStorage().getObject('test.owner.UNKNOWN')).toMatchObject({ key: 'original-command', version: 7 });
    const error = new AppError({ kind: 'http', status: 409, code, message: 'opaque backend wording' });
    expect(messageForUser(error)).toContain('v1');
    expect(classifyLoginError(error)).toEqual({ kind: 'other', message: messageForUser(error) });
  },
);
