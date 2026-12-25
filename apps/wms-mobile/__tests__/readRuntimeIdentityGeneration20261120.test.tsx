/** Offline public health only. No authentication decisions or business fixtures cached. */
import {verifyP02Runtime} from '../src/config/p02Release';
import {verifyP12Runtime} from '../src/config/p12Release';
import {readRuntimeIdentity} from '../src/config/readRuntimeIdentity';
import {ENVIRONMENTS, getCurrentEnvironment} from '../src/config/env';
import {setSession, clearSession, getSessionGeneration} from '../src/auth/session';
import {createMemoryBackend, createStorage, setAppStorageForTesting} from '../src/storage/storage';
import {createLinkedHistoryRead} from '../src/services/wms/linkedHistoryRead';
import {context, id} from './fixtures/p09Mock';

jest.mock('../src/config/env', () => {
  const actual = jest.requireActual('../src/config/env');
  return {...actual, getCurrentEnvironment: jest.fn(() => actual.ENVIRONMENTS['dev-test'])};
});
const env = {...ENVIRONMENTS['dev-test'], name: 'dev-test' as const,
  expectedTier: 'dev-test' as const, environmentClassVerified: true,
  apiBaseUrl: 'https://khohoanamdev.lptech.info.vn'};
const sha = 'a'.repeat(40);
const candidate = () => ({accepted: true, sha, tier: 'dev-test'});
const response = (tier = 'dev-test') => ({ok: true, redirected: false,
  headers: {get: () => tier}, json: async () => ({data: {build: {sha}}})});
const originalFetch = global.fetch;
const base = () => ({origin: env.apiBaseUrl, tier: 'dev-test', policy: 'OWNER_CONTRACT', fetchImpl: {}});
beforeEach(() => {
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  clearSession(); setSession(context().session!);
  (getCurrentEnvironment as jest.Mock).mockReturnValue(env);
});
afterEach(() => {global.fetch = originalFetch; clearSession();});
function replaceFamily() {
  const before = getSessionGeneration(), next = {...context().session!, authSessionId: id(99)};
  setSession(next);
  expect(getSessionGeneration()).toBeGreaterThan(before);
  return next;
}

test('positive proof is reusable within one generation but cannot authorize the next generation health', async () => {
  const load = jest.fn().mockResolvedValueOnce(candidate())
    .mockResolvedValueOnce({...candidate(), tier: 'wrong-tier'}).mockResolvedValue(candidate());
  const options = {...base(), load};
  await readRuntimeIdentity({...options, scopeGeneration: 1});
  await readRuntimeIdentity({...options, scopeGeneration: 1});
  expect(load).toHaveBeenCalledTimes(1);
  await expect(readRuntimeIdentity({...options, scopeGeneration: 2}))
    .rejects.toMatchObject({reason: 'mismatch'});
  await readRuntimeIdentity({...options, scopeGeneration: 2});
  await readRuntimeIdentity({...options, scopeGeneration: 2});
  expect(load).toHaveBeenCalledTimes(3);
});

test('a new generation neither joins an old flight nor consumes its late positive result', async () => {
  let finish!: (value: ReturnType<typeof candidate>) => void;
  const load = jest.fn().mockImplementationOnce(() => new Promise(resolve => {finish = resolve;}))
    .mockResolvedValue({...candidate(), tier: 'wrong-tier'});
  const options = {...base(), load};
  const first = readRuntimeIdentity({...options, scopeGeneration: 1});
  await Promise.resolve();
  const second = readRuntimeIdentity({...options, scopeGeneration: 2})
    .then(value => ({proof: value, reason: undefined}), error => ({proof: undefined, reason: error.reason}));
  await Promise.resolve();
  finish(candidate());
  await expect(first).resolves.toMatchObject({sha, tier: 'dev-test'});
  expect(await second).toMatchObject({proof: undefined, reason: 'mismatch'});
  expect(load).toHaveBeenCalledTimes(2);
});

const validators: {name: string; verify(fetcher: typeof fetch): Promise<void>; code: string}[] = [
  {name: 'P02', verify: fetcher => verifyP02Runtime(fetcher), code: 'P02_RUNTIME_MISMATCH'},
  {name: 'P12', verify: fetcher => verifyP12Runtime(fetcher, env), code: 'P12_RUNTIME_MISMATCH'},
];
test.each(validators)('$name wrapper passes the captured generation and keeps fresh gate failures visible', async ({verify, code}) => {
  const fetcher = jest.fn().mockResolvedValueOnce(response()).mockResolvedValue(response('wrong-tier'));
  await verify(fetcher as unknown as typeof fetch);
  await verify(fetcher as unknown as typeof fetch);
  expect(fetcher).toHaveBeenCalledTimes(1);
  replaceFamily();
  await expect(verify(fetcher as unknown as typeof fetch)).rejects.toMatchObject({code});
  expect(fetcher).toHaveBeenCalledTimes(2);
});

test('P02 default stable wmsFetch wrapper cannot reuse an earlier family proof after global transport changes', async () => {
  const first = jest.fn(async () => response()), second = jest.fn(async () => response('wrong-tier'));
  global.fetch = first as unknown as typeof fetch;
  await verifyP02Runtime();
  expect(first).toHaveBeenCalledTimes(1);
  replaceFamily();
  global.fetch = second as unknown as typeof fetch;
  await expect(verifyP02Runtime()).rejects.toMatchObject({code: 'P02_RUNTIME_MISMATCH'});
  expect(second).toHaveBeenCalledTimes(1);
});

test('P23 uses the new captured generation; invalid new health blocks the fresh business GET', async () => {
  const original = context();
  let current = {session: original.session, user: {...original.user!,
    permissions: [...original.user!.permissions!, 'history.read', 'inventory.view', 'inventory.trace']}};
  const stop = new Error('FRESH_BUSINESS_GET');
  let healthReads = 0;
  const get = jest.fn(async (path: string) => {
    if (path === '/api/v1/health') {
      healthReads++;
      return {status: 200, data: {data: {build: {sha}}},
        header: () => healthReads === 1 ? 'dev-test' : 'wrong-tier'};
    }
    throw stop;
  });
  const api = createLinkedHistoryRead(() => current, {get} as any);
  await expect(api.sessions()).rejects.toBe(stop);
  const next = replaceFamily();
  current = {...current, session: next, user: {...current.user, auth_session_id: next.authSessionId}};
  await expect(api.sessions()).rejects.toMatchObject({code: 'OWNER_RUNTIME_CHANGED'});
  expect(healthReads).toBe(2);
  expect(get.mock.calls.filter(([path]) => path !== '/api/v1/health')).toHaveLength(1);
});
