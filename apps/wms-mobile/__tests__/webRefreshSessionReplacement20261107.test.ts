jest.mock('../src/auth/tokenTransport', () => ({ usesCookieTokenTransport: true, usesBodyTokenTransport: false }));

import { createApiClient } from '../src/api/client';
import { refreshSession, resetRefreshState } from '../src/auth/tokenRefresh';
import { clearSession, getAuthSessionNotice, getSession, getSessionGeneration, setSession } from '../src/auth/session';
import { createMemoryBackend, createStorage, getAppStorage, setAppStorageForTesting } from '../src/storage/storage';
import { ENVIRONMENTS } from '../src/config/env';
import * as secureRefresh from '../src/auth/secureRefreshToken';

const a = { accessToken: 'fixture-access-A', userId: 'actor-A', authSessionId: 'family-A', activeWarehouseId: 'warehouse-A', accountSessionPolicy: 'auth-session-replacement-v1' as const, expiresAtMs: 1 };
const b = { ...a, accessToken: 'fixture-access-B', authSessionId: 'family-B', expiresAtMs: Date.now() + 3600000 };
const response = (status: number, data: unknown) => ({ ok: status < 400, status, headers: { get: () => null }, text: async () => JSON.stringify(data) } as unknown as Response);
const rotated = (userId = a.userId, familyId = a.authSessionId) => ({ data: { access_token: 'fixture-rotated', expires_in: 3600,
  user: { user_id: userId, auth_session_id: familyId } } });
beforeEach(() => {
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  resetRefreshState();
  setSession(a);
  getAppStorage().setObject('owner.UNKNOWN', { key: 'original', version: 7 });
});
afterEach(() => { clearSession(); jest.restoreAllMocks(); });

test.each([[a.userId, 'family-B'], ['actor-B', 'family-B']])(
  'expired A cannot adopt cookie refresh for %s/%s or retry its read', async (actor, family) => {
    let reads = 0;
    const fetcher = jest.fn(async (url: RequestInfo | URL) => String(url).endsWith('/auth/refresh')
      ? response(200, rotated(actor, family)) : ++reads === 1
        ? response(401, { error_code: 'UNAUTHENTICATED' }) : response(200, { data: { user_id: actor, auth_session_id: family } }));
    const client = createApiClient({ environment: ENVIRONMENTS['dev-test'], fetchImpl: fetcher });
    await expect(client.get('/api/v1/auth/me')).rejects.toMatchObject({ code: 'AUTH_SESSION_REPLACED' });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(getSession()).toBeUndefined();
    expect(getAuthSessionNotice()?.code).toBe('AUTH_SESSION_REPLACED');
    expect(getAppStorage().getObject('owner.UNKNOWN')).toEqual({ key: 'original', version: 7 });
  },
);
test('stable cookie session requires returned actor and family instead of trusting a token-only response', async () => {
  await expect(refreshSession({ send: async () => ({ data: { access_token: 'fixture-unknown', expires_in: 3600 } }) }))
    .rejects.toMatchObject({ code: 'AUTH_SESSION_REQUIRED' });
  expect(getSession()).toBeUndefined();
});
test.each([{ accessToken: 'fixture-legacy-A' }, { accessToken: 'fixture-legacy-A', userId: a.userId }])(
  'cookie refresh cannot prove an identity-less legacy session %j and requires explicit login', async legacy => {
    setSession(legacy);
    const send = jest.fn(async () => rotated(a.userId, 'family-B'));
    await expect(refreshSession({ send })).rejects.toMatchObject({ code: 'AUTH_SESSION_REQUIRED' });
    expect(send).not.toHaveBeenCalled();
    expect(getSession()).toBeUndefined();
    expect(getAppStorage().getObject('owner.UNKNOWN')).toEqual({ key: 'original', version: 7 });
  },
);
test('same-family cookie rotation still retries the safe read once and retains identity', async () => {
  const fetcher = jest.fn().mockResolvedValueOnce(response(401, { error_code: 'UNAUTHENTICATED' }))
    .mockResolvedValueOnce(response(200, rotated())).mockResolvedValueOnce(response(200, { data: { user_id: a.userId, auth_session_id: a.authSessionId } }));
  const client = createApiClient({ environment: ENVIRONMENTS['dev-test'], fetchImpl: fetcher });
  await expect(client.get('/api/v1/auth/me')).resolves.toMatchObject({ status: 200 });
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(getSession()).toMatchObject({ userId: a.userId, authSessionId: a.authSessionId, accessToken: 'fixture-rotated' });
});
test('an old tab never starts a refresh or clears the newer public family and marker', async () => {
  getAppStorage().setObject('auth.session', b);
  getAppStorage().setObject('auth.refresh.inflight', { startedAtMs: 42 });
  const send = jest.fn(async () => rotated());
  await expect(refreshSession({ send })).rejects.toMatchObject({ code: 'AUTH_SESSION_REPLACED' });
  expect(send).not.toHaveBeenCalled();
  expect(getSession()).toBeUndefined();
  expect(getAppStorage().getObject('auth.session')).toEqual(b);
  expect(getAppStorage().getObject('auth.refresh.inflight')).toEqual({ startedAtMs: 42 });
});
test('a late successful A refresh cannot overwrite B or its refresh marker', async () => {
  let resolve!: (value: unknown) => void;
  const pending = refreshSession({ send: () => new Promise(r => { resolve = r; }) });
  const generation = getSessionGeneration();
  getAppStorage().setObject('auth.session', b);
  getAppStorage().setObject('auth.refresh.inflight', { startedAtMs: 42 });
  expect(getSessionGeneration()).toBe(generation);
  resolve(rotated());
  await expect(pending).rejects.toMatchObject({ code: 'AUTH_SESSION_REPLACED' });
  expect(getAppStorage().getObject('auth.session')).toEqual(b);
  expect(getAppStorage().getObject('auth.refresh.inflight')).toEqual({ startedAtMs: 42 });
  expect(getAppStorage().getObject('owner.UNKNOWN')).toEqual({ key: 'original', version: 7 });
});
test('B appearing during secure persistence prevents publication of the old response', async () => {
  let finishStorage!: () => void;
  jest.spyOn(secureRefresh, 'clearSecureRefreshToken').mockImplementationOnce(() => new Promise<void>(r => { finishStorage = r; }));
  const pending = refreshSession({ send: async () => rotated() });
  await Promise.resolve();
  expect(finishStorage).toEqual(expect.any(Function));
  getAppStorage().setObject('auth.session', b);
  getAppStorage().setObject('auth.refresh.inflight', { startedAtMs: 42 });
  finishStorage();
  await expect(pending).rejects.toMatchObject({ code: 'STALE_AUTH_RESPONSE' });
  expect(getAppStorage().getObject('auth.session')).toEqual(b);
  expect(getAppStorage().getObject('auth.refresh.inflight')).toEqual({ startedAtMs: 42 });
});
