import { NativeModules, PermissionsAndroid, Platform } from 'react-native';
import { notificationPush } from '../src/native/notificationPush';

const scope = { userId: 'fixture-actor', authSessionId: 'fixture-family' };
const snapshot = {
  ...scope,
  enabled: true,
  revision: 3,
  active: true,
  channelId: 'hn_operations_v2',
  channelImportance: 4,
};
const binding = { registrationId: 'fixture-registration', bindingVersion: 5 };
const originalVersion = Platform.Version;
afterEach(() => {
  delete NativeModules.HnNotificationPush;
  Object.defineProperty(Platform, 'Version', {
    configurable: true,
    value: originalVersion,
  });
  jest.restoreAllMocks();
});

test('auth loss forwards only its disposed scope to native deactivation', async () => {
  const deactivatePreference = jest.fn(async () => undefined);
  NativeModules.HnNotificationPush = { deactivatePreference };
  await notificationPush.deactivatePreference!(scope);
  expect(deactivatePreference).toHaveBeenCalledWith(scope);
});

test('preference bridge maps scope and rejects mismatched or malformed native snapshots', async () => {
  const activatePreference = jest.fn(async () => snapshot);
  const readPreference = jest.fn(async () => ({ ...snapshot, active: false }));
  const setPreference = jest.fn(async () => ({
    ...snapshot,
    enabled: false,
    revision: 4,
  }));
  NativeModules.HnNotificationPush = {
    activatePreference,
    readPreference,
    setPreference,
  };
  expect(await notificationPush.activatePreference!(scope)).toEqual(snapshot);
  expect(activatePreference).toHaveBeenCalledWith(scope);
  expect((await notificationPush.readPreference!(scope)).active).toBe(false);
  expect((await notificationPush.setPreference!(scope, false)).enabled).toBe(
    false,
  );
  expect(setPreference).toHaveBeenCalledWith({ ...scope, enabled: false });
  for (const invalid of [
    { ...snapshot, userId: 'other' },
    { ...snapshot, authSessionId: 'old' },
    { ...snapshot, enabled: 'true' },
    { ...snapshot, revision: -1 },
    { ...snapshot, revision: 1.2 },
    { ...snapshot, revision: Number.MAX_SAFE_INTEGER + 1 },
    { ...snapshot, active: undefined },
    { ...snapshot, channelImportance: '4' },
  ]) {
    activatePreference.mockResolvedValueOnce(invalid as typeof snapshot);
    await expect(notificationPush.activatePreference!(scope)).rejects.toThrow(
      'Notification preference unavailable',
    );
  }
});

test('guarded binding includes the validated preference snapshot and exposes CAS refusal', async () => {
  const storeBinding = jest.fn(async () => false);
  NativeModules.HnNotificationPush = { storeBinding };
  expect(await notificationPush.storeBinding(binding, snapshot)).toBe(false);
  expect(storeBinding).toHaveBeenCalledWith({
    ...binding,
    preference: snapshot,
  });
  await notificationPush.storeBinding(binding);
  expect(storeBinding).toHaveBeenLastCalledWith(binding);
});

test('automatic permission requests claim installation prompt once and only ask when default', async () => {
  Object.defineProperty(Platform, 'Version', { configurable: true, value: 33 });
  const support = jest.fn(async () => 'default');
  const claimPermissionPrompt = jest
    .fn()
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce(true);
  const request = jest
    .spyOn(PermissionsAndroid, 'request')
    .mockResolvedValue(PermissionsAndroid.RESULTS.DENIED);
  NativeModules.HnNotificationPush = { support, claimPermissionPrompt };
  expect(await notificationPush.requestPermission({ automatic: true })).toBe(
    'default',
  );
  expect(request).not.toHaveBeenCalled();
  expect(await notificationPush.requestPermission({ automatic: true })).toBe(
    'denied',
  );
  expect(request).toHaveBeenCalledTimes(1);
  support.mockResolvedValue('granted');
  expect(await notificationPush.requestPermission({ automatic: true })).toBe(
    'granted',
  );
  // A definitive existing runtime grant also consumes the automatic opportunity.
  expect(claimPermissionPrompt).toHaveBeenCalledTimes(3);
  expect(request).toHaveBeenCalledTimes(1);
});

test('explicit permission request may prompt after the automatic claim was already used', async () => {
  Object.defineProperty(Platform, 'Version', { configurable: true, value: 33 });
  const support = jest
    .fn()
    .mockResolvedValueOnce('default')
    .mockResolvedValueOnce('granted');
  const claimPermissionPrompt = jest.fn(async () => false);
  const request = jest
    .spyOn(PermissionsAndroid, 'request')
    .mockResolvedValue(PermissionsAndroid.RESULTS.GRANTED);
  NativeModules.HnNotificationPush = { support, claimPermissionPrompt };
  expect(await notificationPush.requestPermission()).toBe('granted');
  expect(request).toHaveBeenCalledTimes(1);
  expect(claimPermissionPrompt).toHaveBeenCalledTimes(1);
});

test('blocked system status never prompts and settings action reaches native settings', async () => {
  Object.defineProperty(Platform, 'Version', { configurable: true, value: 33 });
  const request = jest
    .spyOn(PermissionsAndroid, 'request')
    .mockResolvedValue(PermissionsAndroid.RESULTS.DENIED);
  const openNotificationSettings = jest.fn(async () => undefined);
  NativeModules.HnNotificationPush = {
    support: async () => 'denied',
    openNotificationSettings,
  };
  expect(await notificationPush.requestPermission({ automatic: true })).toBe(
    'denied',
  );
  expect(request).not.toHaveBeenCalled();
  await notificationPush.openSettings!();
  expect(openNotificationSettings).toHaveBeenCalledTimes(1);
});
