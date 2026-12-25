/** Offline clock/storage contracts, not a native installation or live login. */
jest.mock('../src/auth/secureRefreshToken', () => ({
  readSecureRefreshToken: jest.fn(async () => 'fixture-secure-refresh'),
  writeSecureRefreshToken: jest.fn(async () => undefined),
  clearSecureRefreshToken: jest.fn(async () => undefined),
}));
import { clearSession, getSession, getActiveSession, isSessionExpired, setSession, hydrateSession, type Session } from '../src/auth/session';
import { recordServerTime, resetServerClock, serverNow } from '../src/auth/serverClock';
import { createMemoryBackend, createStorage, getAppStorage, setAppStorageForTesting } from '../src/storage/storage';
import { sessionFromRefresh } from '../src/auth/tokenRefresh';
import { p03Scope } from '../src/services/wms/p03Drafts';
import { seedInstallUpgradeJournals } from '../test-utils/installUpgradeJournals';

const realNow = Date.parse('2026-11-23T02:00:00Z');
const day = 86_400_000;
const identity = { userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', authSessionId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', activeWarehouseId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' };
const session = (expiresAtMs = realNow + 3_600_000): Session => ({ ...identity, accessToken: 'fixture-access', expiresAtMs, issuedAtMs: realNow });
function sync(deviceNow: number) {
  jest.spyOn(Date, 'now').mockReturnValue(deviceNow);
  recordServerTime('2026-11-23T02:00:00Z');
  expect(serverNow()).toBe(realNow);
}
function retainJournals() {
  return seedInstallUpgradeJournals(identity);
}
beforeEach(() => { setAppStorageForTesting(createStorage(createMemoryBackend())); clearSession(); resetServerClock(); });
afterEach(() => { clearSession(); resetServerClock(); jest.restoreAllMocks(); });

test('newly issued session remains available to inbound scope when device clock is two days fast but server time is known', () => {
  sync(realNow + 2 * day);
  const next = { ...sessionFromRefresh({ access_token: 'fixture-access', refresh_token: 'fixture-refresh', expires_in: 3600 }, serverNow()), ...identity };
  setSession(next);
  const before = retainJournals();
  expect(isSessionExpired(next)).toBe(false);
  expect(getActiveSession()).toEqual(next);
  expect(() => p03Scope()).not.toThrow();
  for (const [key, bytes] of Object.entries(before)) expect(getAppStorage().getString(key)).toBe(bytes);
});

test('expired session is not exposed as active when the device is two days slow but server time is known', () => {
  sync(realNow - 2 * day);
  const expired = session(realNow - 1000); setSession(expired);
  const before = retainJournals();
  expect(isSessionExpired(expired)).toBe(true);
  expect(getActiveSession()).toBeUndefined();
  expect(getSession()).toEqual(expired); // eligibility is not destructive logout
  for (const [key, bytes] of Object.entries(before)) expect(getAppStorage().getString(key)).toBe(bytes);
});

test('upgrade hydration preserves original scope and drafts and uses the known server clock for subsequent active reads', async () => {
  sync(realNow + 2 * day);
  getAppStorage().setObject('auth.session', session());
  const before = retainJournals();
  const hydrated = await hydrateSession();
  expect(hydrated).toMatchObject(identity);
  expect(getActiveSession()).toEqual(hydrated);
  expect(p03Scope()).toEqual({ actorId: identity.userId, authSessionId: identity.authSessionId, warehouseId: identity.activeWarehouseId });
  for (const [key, bytes] of Object.entries(before)) expect(getAppStorage().getString(key)).toBe(bytes);
  expect(getAppStorage().getObject<Record<string, unknown>>('auth.session')!.refreshToken).toBeUndefined();
});

test('explicit caller instant keeps its contract and is not corrected twice', () => {
  sync(realNow + 2 * day); const value = session(); setSession(value);
  expect(isSessionExpired(value, realNow)).toBe(false);
  expect(isSessionExpired(value, realNow + day)).toBe(true);
  expect(getActiveSession(realNow)).toEqual(value);
  expect(getActiveSession(realNow + day)).toBeUndefined();
});

test('without an observed server time, existing non-destructive clock fallback and absent-expiry behavior are retained', () => {
  jest.spyOn(Date, 'now').mockReturnValue(realNow);
  setSession(session()); expect(getActiveSession()).toBeDefined();
  setSession({ accessToken: 'fixture-no-expiry', ...identity });
  expect(getActiveSession(realNow + 100 * day)).toBeDefined();
});
