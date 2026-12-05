import { createHash } from 'crypto';
import { NativeModules, Platform } from 'react-native';
import {
  nativeAuthHeaders,
  nativeTrustAccountKey,
  nativeTrustFromAuthResponse,
  saveNativeDeviceTrust,
  type NativeDeviceTrustRecord,
} from '../src/auth/nativeDeviceTrust';
import {
  login,
  verifyDeviceOtp,
  DeviceVerificationRequiredError,
} from '../src/services/wms/auth';
import { clearSession, getSession } from '../src/auth/session';
import {
  createMemoryBackend,
  createStorage,
  setAppStorageForTesting,
} from '../src/storage/storage';
import { redact, REDACTED, createLogger } from '../src/logging/logger';

const id = '11111111-1111-4111-8111-111111111111';
const user = '22222222-2222-4222-8222-222222222222';
const family = '33333333-3333-4333-8333-333333333333';
const email = 'fixture@example.test';
const secret = 'n1.' + 'A'.repeat(43);
const originalOs = Object.getOwnPropertyDescriptor(Platform, 'OS');
const originalModule = NativeModules.WmsSecureSession;
let records: Map<string, string>;
let module: typeof NativeModules.WmsSecureSession;
let storage: ReturnType<typeof createStorage>;
function record(): NativeDeviceTrustRecord {
  return {
    contract: 'native-device-trust-v1',
    account_key: nativeTrustAccountKey(email),
    user_id: user,
    client_device_id: id,
    installation_id: '44444444-4444-4444-8444-444444444444',
    token: secret,
    expires_at: '2030-01-01T00:00:00Z',
  };
}
function response(trust: unknown = record()) {
  return {
    success: true,
    data: {
      access_token: 'access-fixture-only',
      refresh_token: 'refresh-fixture-only',
      expires_in: 3600,
      user: { id: user, email, auth_session_id: family },
      ...(trust === undefined ? {} : { native_device_trust: trust }),
    },
  };
}
beforeEach(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
  clearSession();
  storage = createStorage(createMemoryBackend());
  setAppStorageForTesting(storage);
  records = new Map();
  let refresh: string | null = null;
  module = {
    getDeviceIdentity: jest.fn(async () => id),
    getDeviceTrust: jest.fn(async (key: string) => records.get(key) ?? null),
    setDeviceTrust: jest.fn(async (key: string, value: string) => {
      records.set(key, value);
    }),
    clearDeviceTrust: jest.fn(async (key: string) => {
      records.delete(key);
    }),
    getRefreshToken: jest.fn(async () => refresh),
    setRefreshToken: jest.fn(async (value: string) => {
      refresh = value;
    }),
    clearRefreshToken: jest.fn(async () => {
      refresh = null;
    }),
  };
  NativeModules.WmsSecureSession = module;
});
afterEach(() => {
  clearSession();
  NativeModules.WmsSecureSession = originalModule;
  if (originalOs) Object.defineProperty(Platform, 'OS', originalOs);
  jest.restoreAllMocks();
});

test('account index matches the independent SHA256 implementation without storing email', () => {
  expect(nativeTrustAccountKey(' Fixture@Example.Test ')).toBe(
    createHash('sha256').update(email).digest('hex'),
  );
});
test('new native installation sends public metadata without fabricating trust', async () => {
  const h = await nativeAuthHeaders(email);
  expect(h['X-Device-Id']).toBe(id);
  expect(h['X-Client-Type']).toBe('app');
  expect(h['X-WMS-Device-Trust']).toBeUndefined();
});
test('known installation reads only this account native credential', async () => {
  const r = record();
  records.set(r.account_key, JSON.stringify(r));
  expect((await nativeAuthHeaders(email))['X-WMS-Device-Trust']).toBe(secret);
  expect(
    (await nativeAuthHeaders('other@example.test'))['X-WMS-Device-Trust'],
  ).toBeUndefined();
});
test('a copied credential from another installation is discarded, never sent', async () => {
  const r = {
    ...record(),
    client_device_id: '55555555-5555-4555-8555-555555555555',
  };
  records.set(r.account_key, JSON.stringify(r));
  expect(
    (await nativeAuthHeaders(email))['X-WMS-Device-Trust'],
  ).toBeUndefined();
  expect(module.clearDeviceTrust).toHaveBeenCalledWith(r.account_key);
});
test('corrupt local trust does not downgrade to public storage or block requesting OTP', async () => {
  records.set(nativeTrustAccountKey(email), 'invalid-json');
  expect(
    (await nativeAuthHeaders(email))['X-WMS-Device-Trust'],
  ).toBeUndefined();
  expect(storage.getObject('native_device_trust')).toBeUndefined();
});
test('expired metadata does not authorize anything client-side; server still validates the credential', async () => {
  const r = { ...record(), expires_at: '2020-01-01T00:00:00Z' };
  records.set(r.account_key, JSON.stringify(r));
  expect((await nativeAuthHeaders(email))['X-WMS-Device-Trust']).toBe(secret);
});
test('missing secure native bridge fails before a password request is sent', async () => {
  NativeModules.WmsSecureSession = undefined;
  const post = jest.fn();
  await expect(
    login({ email, password: 'isolated-fixture-only' }, { post }),
  ).rejects.toMatchObject({ code: 'SECURE_DEVICE_MODULE_UNAVAILABLE' });
  expect(post).not.toHaveBeenCalled();
});
test('no login HTTP dispatch after scope changes during a delayed identity read', async () => {
  let release!: (value: string) => void;
  module.getDeviceIdentity = jest.fn(
    () =>
      new Promise<string>(r => {
        release = r;
      }),
  );
  const post = jest.fn();
  const pending = login({ email, password: 'isolated-fixture-only' }, { post });
  clearSession();
  release(id);
  await expect(pending).rejects.toMatchObject({ code: 'STALE_AUTH_RESPONSE' });
  expect(post).not.toHaveBeenCalled();
});
test('device OTP challenge never publishes a usable session', async () => {
  const post = jest.fn(async () => ({
    success: true,
    data: {
      device_verification_required: true,
      device_token: 'fixture-challenge',
      expires_in: 300,
      masked_email: 'f***@example.test',
    },
  }));
  await expect(
    login({ email, password: 'isolated-fixture-only' }, { post }),
  ).rejects.toBeInstanceOf(DeviceVerificationRequiredError);
  expect(getSession()).toBeUndefined();
  expect(module.setDeviceTrust).not.toHaveBeenCalled();
});
test('valid device verification stores trust only through the native secure module', async () => {
  const post = jest.fn(async () => response());
  await verifyDeviceOtp(
    { deviceToken: 'fixture-challenge', code: '123456' },
    { post },
  );
  expect(getSession()?.authSessionId).toBe(family);
  expect(module.setDeviceTrust).toHaveBeenCalledTimes(1);
  expect(records.get(nativeTrustAccountKey(email))).toContain(secret);
  expect(JSON.stringify(storage.getObject('auth.session'))).not.toContain(
    secret,
  );
  expect(post.mock.calls[0][2]?.headers['X-Device-Id']).toBe(id);
});
test.each([
  [
    'different user',
    { ...record(), user_id: '66666666-6666-4666-8666-666666666666' },
  ],
  [
    'different installation',
    { ...record(), client_device_id: '55555555-5555-4555-8555-555555555555' },
  ],
  ['different email index', { ...record(), account_key: 'b'.repeat(64) }],
  ['Web credential', { ...record(), token: 'v1.' + 'A'.repeat(43) }],
  ['missing expiry', { ...record(), expires_at: '' }],
])(
  'rejects native trust for %s before publishing a session',
  async (_name, trust) => {
    await expect(
      verifyDeviceOtp(
        { deviceToken: 'fixture-challenge', code: '123456' },
        { post: async () => response(trust) },
      ),
    ).rejects.toMatchObject({ code: 'NATIVE_DEVICE_TRUST_CONTRACT_INVALID' });
    expect(getSession()).toBeUndefined();
    expect(module.setDeviceTrust).not.toHaveBeenCalled();
  },
);
test('old server response without native trust keeps its existing auth contract', async () => {
  const raw = response();
  delete (raw.data as Record<string, unknown>).native_device_trust;
  await login(
    { email, password: 'isolated-fixture-only' },
    { post: async () => raw },
  );
  expect(getSession()?.userId).toBe(user);
  expect(module.setDeviceTrust).not.toHaveBeenCalled();
});
test('a failed optional remember-device write does not turn a completed login into a retry', async () => {
  module.setDeviceTrust = jest.fn(async () => {
    throw Error('fixture secure store unavailable');
  });
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  await verifyDeviceOtp(
    { deviceToken: 'fixture-challenge', code: '123456' },
    { post: async () => response() },
  );
  expect(getSession()?.authSessionId).toBe(family);
});
test('a superseded owner cannot enqueue a native trust write', async () => {
  await saveNativeDeviceTrust(record(), () => false);
  expect(module.setDeviceTrust).not.toHaveBeenCalled();
});
test('Web has no native headers and cannot accept a native secret response', async () => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
  expect(await nativeAuthHeaders(email)).toEqual({});
  await expect(
    nativeTrustFromAuthResponse(response(), user),
  ).rejects.toMatchObject({ code: 'NATIVE_DEVICE_TRUST_CONTRACT_INVALID' });
  expect(module.getDeviceIdentity).not.toHaveBeenCalled();
});
test('new credential is redacted in headers, nested response and unstructured log message', () => {
  expect(redact({ 'X-WMS-Device-Trust': secret })).toEqual({
    'X-WMS-Device-Trust': REDACTED,
  });
  expect(redact({ data: { native_device_trust: record() } })).toEqual({
    data: { native_device_trust: REDACTED },
  });
  const sink = jest.fn();
  createLogger({ minLevel: 'debug', sink }).warn('native ' + secret);
  expect(JSON.stringify(sink.mock.calls)).not.toContain(secret);
});
