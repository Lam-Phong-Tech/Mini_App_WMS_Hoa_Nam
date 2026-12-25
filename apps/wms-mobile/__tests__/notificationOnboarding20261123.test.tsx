jest.mock('../src/navigation/RootNavigator', () => ({RootNavigator: () => null}));
jest.mock('../src/sync/bootstrap', () => ({initDataLayer: jest.fn()}));
import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {AppState, NativeModules, PermissionsAndroid, Platform, type AppStateStatus} from 'react-native';
import App from '../src/app/App';
import {notificationPush} from '../src/native/notificationPush';

const originalVersion = Platform.Version;
const originalAppState = AppState.currentState;
let tree: Renderer.ReactTestRenderer | undefined;
let listeners: Set<(state: AppStateStatus) => void>;
beforeEach(() => {
  jest.replaceProperty(Platform, 'OS', 'android');
  Object.defineProperty(Platform, 'Version', {configurable: true, value: 33});
  Object.defineProperty(AppState, 'currentState', {configurable: true, writable: true, value: 'active'});
  listeners = new Set();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((event, listener) => {
    if (event === 'change') listeners.add(listener);
    return {remove: () => listeners.delete(listener)};
  });
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  delete NativeModules.HnNotificationPush;
  Object.defineProperty(Platform, 'Version', {configurable: true, value: originalVersion});
  Object.defineProperty(AppState, 'currentState', {configurable: true, writable: true, value: originalAppState});
  jest.restoreAllMocks();
  expect(global.fetch).not.toHaveBeenCalled();
});
async function launch() {
  await act(async () => {tree = Renderer.create(<App/>);});
}
async function resume() {
  await act(async () => {
    AppState.currentState = 'background';
    listeners.forEach(listener => listener('background'));
    AppState.currentState = 'active';
    listeners.forEach(listener => listener('active'));
  });
}
function nativeFixture(initialClaimed = false) {
  let claimed = initialClaimed;
  let attempt: string | null = null;
  let freshClaim = false;
  let sequence = 0;
  const flags = {ready: true, activityReady: true, granted: false};
  // The fake only models the native boundary. Kotlin policy tests separately
  // exercise persistence/ownership, without a device or real preferences.
  const bridge = {
    support: jest.fn(async () => flags.ready ? (flags.granted ? 'granted' : 'default') : 'unsupported'),
    claimPermissionPrompt: jest.fn(async () => {
      if (claimed) return false;
      claimed = true;
      return true;
    }),
    beginPermissionPrompt: jest.fn(async (automatic: boolean) => {
      if (!flags.activityReady) throw Object.assign(new Error('Activity not ready'), {code: 'PUSH_ACTIVITY_NOT_READY'});
      if (attempt || (automatic && claimed)) return null;
      freshClaim = !claimed;
      claimed = true;
      attempt = 'fixture-attempt-' + ++sequence;
      return attempt;
    }),
    finishPermissionPrompt: jest.fn(async (id: string, outcome: string) => {
      if (attempt !== id) return false;
      if (outcome === 'E_INVALID_ACTIVITY' && freshClaim) claimed = false;
      attempt = null;
      return true;
    }),
  };
  NativeModules.HnNotificationPush = bridge;
  const request = jest.spyOn(PermissionsAndroid, 'request').mockImplementation(async () => {
    flags.granted = true;
    return PermissionsAndroid.RESULTS.GRANTED;
  });
  return {flags, bridge, request, claimed: () => claimed};
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {resolve = yes; reject = no;});
  return {promise, resolve, reject};
}

test('transient native readiness retries the first OS ask on foreground without backend work', async () => {
  const f = nativeFixture();
  f.flags.ready = false;
  await launch();
  expect(f.request).not.toHaveBeenCalled();
  f.flags.ready = true;
  await resume();
  expect(f.request).toHaveBeenCalledTimes(1);
  expect(f.flags.granted).toBe(true);
});

test('an unready Activity cannot consume the installation claim and foreground can ask once', async () => {
  const f = nativeFixture();
  f.flags.activityReady = false;
  await launch();
  expect(f.request).not.toHaveBeenCalled();
  expect(f.claimed()).toBe(false);
  f.flags.activityReady = true;
  await resume();
  expect(f.request).toHaveBeenCalledTimes(1);
});

test('verified pre-presentation Activity rejection can retry on foreground and then remains granted', async () => {
  const f = nativeFixture();
  f.request.mockRejectedValueOnce(Object.assign(new Error('Not attached'), {code: 'E_INVALID_ACTIVITY'}));
  await launch();
  expect(f.request).toHaveBeenCalledTimes(1);
  await resume();
  expect(f.request).toHaveBeenCalledTimes(2);
  expect(f.bridge.finishPermissionPrompt).toHaveBeenCalledWith('fixture-attempt-1', 'E_INVALID_ACTIVITY');
  await resume();
  await act(async () => tree!.unmount());
  await launch();
  expect(f.request).toHaveBeenCalledTimes(2);
});

test('concurrent root and post-login requests join the same actual OS decision', async () => {
  const f = nativeFixture();
  let resolve!: (result: typeof PermissionsAndroid.RESULTS.GRANTED) => void;
  f.request.mockImplementationOnce(() => new Promise(yes => {resolve = yes;}));
  await launch();
  const postLogin = notificationPush.requestPermission({automatic: true});
  let result: string | undefined;
  await act(async () => {
    f.flags.granted = true;
    resolve(PermissionsAndroid.RESULTS.GRANTED);
    result = await postLogin;
  });
  expect(result).toBe('granted');
  expect(f.request).toHaveBeenCalledTimes(1);
  expect(f.bridge.beginPermissionPrompt).toHaveBeenCalledTimes(1);
});

test.each(['granted', 'denied'] as const)('real %s is not asked again across foreground or root remount', async choice => {
  const f = nativeFixture();
  if (choice === 'granted') f.flags.granted = true;
  else f.request.mockResolvedValue(PermissionsAndroid.RESULTS.DENIED);
  await launch();
  await resume();
  await act(async () => tree!.unmount());
  await launch();
  await resume();
  expect(f.request).toHaveBeenCalledTimes(choice === 'granted' ? 0 : 1);
  expect(f.bridge.finishPermissionPrompt.mock.calls.some(call => call[1] === 'E_INVALID_ACTIVITY')).toBe(false);
});

test('legacy claimed with unknown OS choice stays conservative, while explicit ON remains available', async () => {
  const f = nativeFixture(true);
  await launch();
  await resume();
  expect(f.request).not.toHaveBeenCalled();
  expect(f.claimed()).toBe(true);
  expect(await notificationPush.requestPermission()).toBe('granted');
  expect(f.request).toHaveBeenCalledTimes(1);
});

test('an unclassified OS rejection never blindly releases the persistent claim', async () => {
  const f = nativeFixture();
  f.request.mockRejectedValueOnce(Object.assign(new Error('Unknown presentation outcome'), {code: 'UNKNOWN'}));
  await launch();
  await resume();
  expect(f.request).toHaveBeenCalledTimes(1);
  expect(f.claimed()).toBe(true);
  expect(f.bridge.finishPermissionPrompt).toHaveBeenCalledWith('fixture-attempt-1', 'unknown');
});

test('background launch waits for foreground and a disposed root cannot initiate a later ask', async () => {
  const f = nativeFixture();
  AppState.currentState = 'background';
  await launch();
  expect(f.request).not.toHaveBeenCalled();
  await act(async () => tree!.unmount());
  tree = undefined;
  await resume();
  expect(f.request).not.toHaveBeenCalled();
});

test('unknown initial AppState waits for active before any native claim or OS request', async () => {
  const f = nativeFixture();
  Object.defineProperty(AppState, 'currentState', {configurable: true, writable: true, value: null});
  await launch();
  expect(f.bridge.support).not.toHaveBeenCalled();
  expect(f.bridge.beginPermissionPrompt).not.toHaveBeenCalled();
  expect(f.bridge.claimPermissionPrompt).not.toHaveBeenCalled();
  expect(f.request).not.toHaveBeenCalled();
  await resume();
  expect(f.request).toHaveBeenCalledTimes(1);
  expect(f.flags.granted).toBe(true);
  await resume();
  expect(f.request).toHaveBeenCalledTimes(1);
});

test('an active event coalesced with an unready first request gets one follow-up attempt', async () => {
  const f = nativeFixture();
  let rejectFirst!: (error: Error) => void;
  f.bridge.beginPermissionPrompt.mockImplementationOnce(() => new Promise((_, no) => {rejectFirst = no;}));
  await launch();
  await resume();
  await act(async () => rejectFirst(Object.assign(new Error('Not ready'), {code: 'PUSH_ACTIVITY_NOT_READY'})));
  expect(f.request).toHaveBeenCalledTimes(1);
  expect(f.flags.granted).toBe(true);
});

test('coalesced readiness retry is bounded and a later foreground can retry again', async () => {
  const f = nativeFixture();
  let rejectFirst!: (error: Error) => void;
  let rejectSecond!: (error: Error) => void;
  f.bridge.beginPermissionPrompt
    .mockImplementationOnce(() => new Promise((_, no) => {rejectFirst = no;}))
    .mockImplementationOnce(() => new Promise((_, no) => {rejectSecond = no;}));
  await launch();
  await resume();
  await act(async () => rejectFirst(Object.assign(new Error('First not ready'), {code: 'PUSH_ACTIVITY_NOT_READY'})));
  expect(f.bridge.beginPermissionPrompt).toHaveBeenCalledTimes(2);
  await resume();
  await act(async () => rejectSecond(Object.assign(new Error('Still not ready'), {code: 'PUSH_ACTIVITY_NOT_READY'})));
  expect(f.bridge.beginPermissionPrompt).toHaveBeenCalledTimes(2);
  expect(f.request).not.toHaveBeenCalled();
  await resume();
  expect(f.request).toHaveBeenCalledTimes(1);
});

test('concurrent explicit ON escalates one legacy automatic skip and coalesces later callers', async () => {
  const f = nativeFixture(true);
  const support = deferred<'default'>();
  f.bridge.support.mockImplementationOnce(() => support.promise);
  const automatic = notificationPush.requestPermission({automatic: true});
  const firstOn = notificationPush.requestPermission();
  const secondOn = notificationPush.requestPermission();
  const laterAutomatic = notificationPush.requestPermission({automatic: true});
  support.resolve('default');
  const results = await Promise.all([automatic, firstOn, secondOn, laterAutomatic]);
  expect(results.slice(1)).toEqual(['granted', 'granted', 'granted']);
  expect(f.request).toHaveBeenCalledTimes(1);
  expect(f.bridge.beginPermissionPrompt.mock.calls.map(call => call[0])).toEqual([true, false]);
});

test.each(['granted', 'denied', 'never_ask_again'] as const)(
  'explicit ON joining an actual automatic %s decision never issues a second OS request', async choice => {
    const f = nativeFixture();
    const os = deferred<typeof choice>();
    const entered = deferred<void>();
    f.request.mockImplementationOnce(() => {entered.resolve(); return os.promise;});
    const automatic = notificationPush.requestPermission({automatic: true});
    await entered.promise;
    const explicit = notificationPush.requestPermission();
    f.flags.granted = choice === 'granted';
    os.resolve(choice);
    const results = await Promise.all([automatic, explicit]);
    expect(results).toEqual(choice === 'granted' ? ['granted', 'granted'] : ['denied', 'denied']);
    expect(f.request).toHaveBeenCalledTimes(1);
  },
);

test('an actual OS choice is not repeated when its subsequent support snapshot is still default', async () => {
  const f = nativeFixture();
  const os = deferred<'granted'>();
  const entered = deferred<void>();
  f.request.mockImplementationOnce(() => {entered.resolve(); return os.promise;});
  const automatic = notificationPush.requestPermission({automatic: true});
  await entered.promise;
  const explicit = notificationPush.requestPermission();
  os.resolve('granted');
  expect(await Promise.all([automatic, explicit])).toEqual(['default', 'default']);
  expect(f.request).toHaveBeenCalledTimes(1);
});

test('explicit ON can follow one acknowledged unpresented automatic Activity failure', async () => {
  const f = nativeFixture();
  const os = deferred<'granted'>();
  const entered = deferred<void>();
  f.request.mockImplementationOnce(() => {entered.resolve(); return os.promise;});
  const automatic = notificationPush.requestPermission({automatic: true});
  await entered.promise;
  const explicit = notificationPush.requestPermission();
  const outcomes = Promise.allSettled([automatic, explicit]);
  os.reject(Object.assign(new Error('Not attached'), {code: 'E_INVALID_ACTIVITY'}));
  const results = await outcomes;
  expect(results[0]!.status).toBe('rejected');
  expect(results[1]).toEqual({status: 'fulfilled', value: 'granted'});
  expect(f.request).toHaveBeenCalledTimes(2);
});

test('explicit ON never chains after an unknown automatic presentation failure', async () => {
  const f = nativeFixture();
  const os = deferred<'granted'>();
  const entered = deferred<void>();
  f.request.mockImplementationOnce(() => {entered.resolve(); return os.promise;});
  const automatic = notificationPush.requestPermission({automatic: true});
  await entered.promise;
  const explicit = notificationPush.requestPermission();
  const outcomes = Promise.allSettled([automatic, explicit]);
  os.reject(Object.assign(new Error('Unknown outcome'), {code: 'UNKNOWN'}));
  expect((await outcomes).map(result => result.status)).toEqual(['rejected', 'rejected']);
  expect(f.request).toHaveBeenCalledTimes(1);
  expect(f.claimed()).toBe(true);
});

test('an observed API33 grant consumes onboarding before external revoke and foreground return', async () => {
  const f = nativeFixture(false);
  f.flags.granted = true;
  await launch();
  expect(f.request).not.toHaveBeenCalled();
  f.flags.granted = false;
  await resume();
  await act(async () => tree!.unmount());
  await launch();
  expect(f.request).not.toHaveBeenCalled();
  expect(f.claimed()).toBe(true);
});

test('known grant stays granted if bookkeeping fails and its observed revocation is not auto-prompted', async () => {
  const f = nativeFixture(false);
  f.flags.granted = true;
  f.bridge.claimPermissionPrompt.mockRejectedValue(new Error('Fixture journal unavailable'));
  expect(await notificationPush.requestPermission({automatic: true})).toBe('granted');
  expect(f.bridge.claimPermissionPrompt).toHaveBeenCalledTimes(1);
  expect(f.request).not.toHaveBeenCalled();
  f.flags.granted = false;
  expect(await notificationPush.requestPermission({automatic: true})).toBe('default');
  expect(f.request).not.toHaveBeenCalled();
});

test('pre-API33 granted notifications do not consume the Android13 runtime prompt opportunity', async () => {
  const f = nativeFixture(false);
  Object.defineProperty(Platform, 'Version', {configurable: true, value: 32});
  f.flags.granted = true;
  expect(await notificationPush.requestPermission({automatic: true})).toBe('granted');
  expect(f.bridge.claimPermissionPrompt).not.toHaveBeenCalled();
  expect(f.claimed()).toBe(false);
  Object.defineProperty(Platform, 'Version', {configurable: true, value: 33});
  f.flags.granted = false;
  expect(await notificationPush.requestPermission({automatic: true})).toBe('granted');
  expect(f.request).toHaveBeenCalledTimes(1);
});
