import { verifyP02Runtime } from '../src/config/p02Release';
import { verifyP12Runtime } from '../src/config/p12Release';
import { ENVIRONMENTS, getCurrentEnvironment } from '../src/config/env';
import { setSession, clearSession } from '../src/auth/session';
import { createMemoryBackend, createStorage, setAppStorageForTesting } from '../src/storage/storage';
import { createLinkedHistoryRead } from '../src/services/wms/linkedHistoryRead';
import { context } from './fixtures/p09Mock';
import { readRuntimeIdentity, READ_RUNTIME_IDENTITY_LEASE_MS } from '../src/config/readRuntimeIdentity';
import { createApiClient } from '../src/api/client';

jest.mock('../src/config/env', () => {
  const actual = jest.requireActual('../src/config/env');
  return { ...actual, getCurrentEnvironment: jest.fn(() => actual.ENVIRONMENTS['dev-test']) };
});
const env = { ...ENVIRONMENTS['dev-test'], name: 'dev-test' as const,
  expectedTier: 'dev-test' as const, environmentClassVerified: true,
  apiBaseUrl: 'https://khohoanamdev.lptech.info.vn' };
const publicSha = 'a'.repeat(40);
const response = (sha: unknown = publicSha, tier = 'dev-test') => ({ ok: true, redirected: false,
  headers: { get: () => tier }, json: async () => ({ data: { build: { sha } } }) });
const originalFetch = global.fetch;
const stop = new Error('STOP_AFTER_FRESH_DATA_GET');
function linked() {
  const original = context();
  const c = { session: original.session, user: { ...original.user!,
    permissions: [...original.user!.permissions!, 'history.read', 'inventory.view', 'inventory.trace'] } };
  const get = jest.fn(async (path: string) => {
    if (path === '/api/v1/health') return { status: 200,
      data: { data: { build: { sha: publicSha } } }, header: () => 'dev-test' };
    throw stop;
  });
  return { c, get, api: createLinkedHistoryRead(() => c, { get } as any) };
}
beforeEach(() => {
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  clearSession();
  setSession(context().session!);
  (getCurrentEnvironment as jest.Mock).mockReturnValue(env);
});
afterEach(() => { clearSession(); global.fetch = originalFetch; jest.useRealTimers(); });

test('P12 repeated GET admission reuses only a positive public identity proof', async () => {
  const fetcher = jest.fn(async () => response()) as unknown as typeof fetch;
  await verifyP12Runtime(fetcher, env);
  await verifyP12Runtime(fetcher, env);
  expect(fetcher).toHaveBeenCalledTimes(1);
});

test('P02 and P12 coalesce the same transport while keeping local read gates', async () => {
  const fetcher = jest.fn(async () => response()) as unknown as typeof fetch;
  global.fetch = fetcher;
  await Promise.all([verifyP02Runtime(fetcher), verifyP12Runtime(fetcher, env)]);
  expect(fetcher).toHaveBeenCalledTimes(1);
  (getCurrentEnvironment as jest.Mock).mockReturnValue({ ...env, expectedTier: 'customer-production' });
  await expect(verifyP02Runtime(fetcher)).rejects.toMatchObject({ code: 'P02_DEV_CLOSED' });
  await expect(verifyP12Runtime(fetcher, { ...env, expectedTier: 'customer-production' } as any))
    .rejects.toMatchObject({ code: 'P12_DEV_CLOSED' });
  expect(fetcher).toHaveBeenCalledTimes(1);
});

test('P23 health is shared but every business read is still dispatched afresh', async () => {
  const h = linked();
  await expect(h.api.sessions()).rejects.toBe(stop);
  await expect(h.api.sessions()).rejects.toBe(stop);
  expect(h.get.mock.calls.filter(([path]) => path === '/api/v1/health')).toHaveLength(1);
  expect(h.get.mock.calls.filter(([path]) => path !== '/api/v1/health')).toHaveLength(2);
  h.c.user!.permissions = h.c.user!.permissions!.filter(p => p !== 'inventory.view');
  await expect(h.api.sessions()).rejects.toMatchObject({ code: 'OWNER_READ_FORBIDDEN' });
  expect(h.get).toHaveBeenCalledTimes(3);
});

test('P21 recovery retains its fresh public checks', async () => {
  const h = linked();
  await expect(h.api.tasks()).rejects.toBe(stop);
  await expect(h.api.tasks()).rejects.toBe(stop);
  expect(h.get.mock.calls.filter(([path]) => path === '/api/v1/health')).toHaveLength(2);
});

const candidate = () => ({ accepted: true, sha: publicSha, tier: 'dev-test' });
const options = (fetchImpl: object, load: (signal: AbortSignal) => Promise<ReturnType<typeof candidate>>) => ({
  origin: env.apiBaseUrl, tier: 'dev-test', policy: 'OWNER_CONTRACT', fetchImpl, load,
});

test('positive lease expires at30s on a monotonic clock independently of wall time', async () => {
  jest.useFakeTimers();
  const load = jest.fn(async () => candidate());
  const input = options({}, load);
  expect(READ_RUNTIME_IDENTITY_LEASE_MS).toBe(30_000);
  await readRuntimeIdentity(input);
  jest.setSystemTime(new Date('2001-01-01T00:00:00Z'));
  jest.advanceTimersByTime(29_999);
  await readRuntimeIdentity(input);
  expect(load).toHaveBeenCalledTimes(1);
  jest.advanceTimersByTime(1);
  await readRuntimeIdentity(input);
  expect(load).toHaveBeenCalledTimes(2);
});

test('origin, tier, policy and exact transport identity are independent keys', async () => {
  const load = jest.fn(async () => candidate());
  const input = options({}, load);
  await readRuntimeIdentity(input);
  await readRuntimeIdentity({ ...input, origin: input.origin + '/other' });
  await readRuntimeIdentity({ ...input, policy: 'CHANGED_POLICY' });
  await expect(readRuntimeIdentity({ ...input, tier: 'customer-production' })).rejects.toMatchObject({ reason: 'mismatch' });
  await readRuntimeIdentity({ ...input, fetchImpl: {} });
  await readRuntimeIdentity(input);
  expect(load).toHaveBeenCalledTimes(5);
});

test('mismatch and transport failures are never negative-cached', async () => {
  const load = jest.fn().mockResolvedValueOnce({ ...candidate(), sha: 'malformed' })
    .mockRejectedValueOnce(new Error('offline fixture')).mockResolvedValue(candidate());
  const input = options({}, load);
  await expect(readRuntimeIdentity(input)).rejects.toMatchObject({ reason: 'mismatch' });
  await expect(readRuntimeIdentity(input)).rejects.toMatchObject({ reason: 'unavailable' });
  await readRuntimeIdentity(input);
  await readRuntimeIdentity(input);
  expect(load).toHaveBeenCalledTimes(3);
});

test('one waiter aborts promptly without aborting another or caching its cancellation', async () => {
  let finish!: (v: ReturnType<typeof candidate>) => void;
  const load = jest.fn((_signal: AbortSignal) => new Promise<ReturnType<typeof candidate>>(resolve => { finish = resolve; }));
  const input = options({}, load), cancel = new AbortController();
  const first = readRuntimeIdentity({ ...input, signal: cancel.signal });
  const rejected = expect(first).rejects.toMatchObject({ reason: 'cancelled' });
  const second = readRuntimeIdentity(input);
  await Promise.resolve();
  cancel.abort();
  await rejected;
  expect(load.mock.calls[0][0].aborted).toBe(false);
  finish(candidate());
  await expect(second).resolves.toEqual({ sha: publicSha, tier: 'dev-test' });
  await readRuntimeIdentity(input);
  expect(load).toHaveBeenCalledTimes(1);
});

test('all cancelled waiters abandon the flight; a late completion cannot overwrite a fresh proof', async () => {
  let finish!: (v: ReturnType<typeof candidate>) => void;
  const load = jest.fn().mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValue(candidate());
  const input = options({}, load), cancel = new AbortController();
  const pending = readRuntimeIdentity({ ...input, signal: cancel.signal });
  const rejected = expect(pending).rejects.toMatchObject({ reason: 'cancelled' });
  await Promise.resolve(); cancel.abort(); await rejected;
  expect(load.mock.calls[0][0].aborted).toBe(true);
  await readRuntimeIdentity(input);
  finish({ ...candidate(), sha: 'b'.repeat(40) });
  await Promise.resolve();
  await expect(readRuntimeIdentity(input)).resolves.toMatchObject({ sha: publicSha });
  expect(load).toHaveBeenCalledTimes(2);
});

test('the8s health timeout settles even when a loader ignores abort and is not cached', async () => {
  jest.useFakeTimers();
  const load = jest.fn().mockImplementationOnce(() => new Promise(() => {})).mockResolvedValue(candidate());
  const input = options({}, load);
  const rejected = expect(readRuntimeIdentity(input)).rejects.toMatchObject({ reason: 'unavailable' });
  await Promise.resolve(); jest.advanceTimersByTime(8000); await rejected;
  expect(load.mock.calls[0][0].aborted).toBe(true);
  await readRuntimeIdentity(input);
  expect(load).toHaveBeenCalledTimes(2);
});

test('cached proof delivery still observes caller cancellation', async () => {
  const load = jest.fn(async () => candidate()), input = options({}, load);
  await readRuntimeIdentity(input);
  const cancel = new AbortController();
  const pending = readRuntimeIdentity({ ...input, signal: cancel.signal });
  cancel.abort();
  await expect(pending).rejects.toMatchObject({ reason: 'cancelled' });
  await readRuntimeIdentity(input);
  expect(load).toHaveBeenCalledTimes(1);
});

test('shared validation failure keeps each caller concrete error code', async () => {
  const fetcher = jest.fn(async () => response(publicSha, 'wrong-tier')) as unknown as typeof fetch;
  const result = await Promise.allSettled([verifyP02Runtime(fetcher), verifyP12Runtime(fetcher, env)]);
  expect(result[0]).toMatchObject({ status: 'rejected', reason: { code: 'P02_RUNTIME_MISMATCH' } });
  expect(result[1]).toMatchObject({ status: 'rejected', reason: { code: 'P12_RUNTIME_MISMATCH' } });
  expect(fetcher).toHaveBeenCalledTimes(1);
});

test('cached public identity never permits an old session generation', async () => {
  const fetcher = jest.fn(async () => response()) as unknown as typeof fetch;
  await verifyP12Runtime(fetcher, env);
  const pending = verifyP12Runtime(fetcher, env);
  setSession({ ...context().session!, authSessionId: 'other-offline-family' });
  await expect(pending).rejects.toMatchObject({ code: 'P12_STALE_SCOPE' });
  expect(fetcher).toHaveBeenCalledTimes(1);
});

test('P23 abort during health prevents data dispatch while a surviving reader still completes', async () => {
  const h = linked();
  let finish!: (v: any) => void;
  h.get.mockImplementation(async (path: string) => {
    if (path === '/api/v1/health') return await new Promise<any>(resolve => { finish = resolve; });
    throw stop;
  });
  const cancel = new AbortController();
  const first = expect(h.api.sessions({}, cancel.signal)).rejects.toMatchObject({ kind: 'cancelled' });
  const second = expect(h.api.sessions()).rejects.toBe(stop);
  await Promise.resolve(); cancel.abort(); await first;
  expect(h.get.mock.calls.filter(([path]) => path !== '/api/v1/health')).toHaveLength(0);
  finish({ status: 200, data: { data: { build: { sha: publicSha } } }, header: () => 'dev-test' });
  await second;
  expect(h.get.mock.calls.filter(([path]) => path !== '/api/v1/health')).toHaveLength(1);
});

test('a positive proof cannot bypass the existing GET-only P12 admission for POST', async () => {
  const fetcher = jest.fn(async () => response()) as unknown as typeof fetch;
  await verifyP12Runtime(fetcher, env);
  const client = createApiClient({ fetchImpl: fetcher, environment: env });
  await expect(client.request({ path: '/api/v1/mini-app/documents', method: 'POST', p12Read: true }))
    .rejects.toMatchObject({ code: 'P12_GET_ONLY' });
  expect(fetcher).toHaveBeenCalledTimes(1);
});
