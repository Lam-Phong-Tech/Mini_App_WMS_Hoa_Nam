import {
  NativeModules,
  NativeEventEmitter,
  PermissionsAndroid,
  Platform,
  AppState,
} from 'react-native';
import type {
  DeliveryBinding,
  InstallationIdentity,
  NotificationPreferenceScope,
  NotificationPreferenceSnapshot,
  PushPlatform,
  PushPermission,
} from '../features/notifications/delivery/types';
import {
  FCM_ANDROID_PACKAGE,
  FCM_PROJECT_ID,
} from '../features/notifications/delivery/types';
type Bridge = {
  support(): Promise<PushPermission>;
  activatePreference(scope: NotificationPreferenceScope): Promise<unknown>;
  readPreference(scope: NotificationPreferenceScope): Promise<unknown>;
  deactivatePreference(scope: NotificationPreferenceScope): Promise<void>;
  setPreference(
    scope: NotificationPreferenceScope & { enabled: boolean },
  ): Promise<unknown>;
  claimPermissionPrompt(): Promise<boolean>;
  beginPermissionPrompt?(automatic: boolean): Promise<string | null>;
  finishPermissionPrompt?(attempt: string, outcome: string): Promise<boolean>;
  openNotificationSettings(): Promise<void>;
  identity(): Promise<InstallationIdentity>;
  token(): Promise<string>;
  getBinding(): Promise<DeliveryBinding | null>;
  storeBinding(
    b: DeliveryBinding & { preference?: NotificationPreferenceSnapshot },
  ): Promise<void | boolean>;
  clearBinding(b: DeliveryBinding): Promise<boolean>;
  newRequestKey(): Promise<string>;
  consumeClick(): Promise<unknown>;
  readTestIntent(): Promise<{
    requestKey: string;
    binding: DeliveryBinding;
  } | null>;
  storeTestIntent(value: {
    requestKey: string;
    binding: DeliveryBinding;
  }): Promise<void>;
  setForegroundMessageListenerReady(ready: boolean): void;
  addListener(e: string): void;
  removeListeners(n: number): void;
};
const bridge = () => NativeModules.HnNotificationPush as Bridge | undefined;
const required = () => {
  const b = bridge();
  if (!b) throw Error('Notification native module not configured');
  return b;
};
const listen = (name: string, f: (v: unknown) => void, b = bridge()) => {
  if (!b) return () => {};
  const event = new NativeEventEmitter(b).addListener(name, f);
  return () => event.remove();
};
// NativeEventEmitter.removeListeners supplies only a total, without event names.
// Track message subscriptions separately so token/click listeners cannot hide
// a background notification when no foreground consumer exists.
const messageListenerCounts = new WeakMap<Bridge, number>();
type PermissionFlight = {
  automatic: boolean;
  dispatched: boolean;
  unpresentedFailure: boolean;
  promise: Promise<PushPermission>;
  explicitFollowUp?: Promise<PushPermission>;
};
const permissionRequests = new WeakMap<Bridge, PermissionFlight>();
const observedRuntimeGrants = new WeakSet<Bridge>();

async function performPermissionRequest(b: Bridge, flight: PermissionFlight): Promise<PushPermission> {
  const status = await b.support();
  const runtimePermission = Number(Platform.Version) >= 33;
  if (status === 'granted' && runtimePermission) {
    observedRuntimeGrants.add(b);
    // Existing installs may predate once-only onboarding. A known runtime
    // grant consumes that opportunity; a later revocation must be respected.
    try { await b.claimPermissionPrompt(); } catch { /* OS grant remains authoritative. */ }
    return status;
  }
  if (status !== 'default') return status;
  if (runtimePermission) {
    // Preserve the observed choice in this process even if journaling failed.
    if (flight.automatic && observedRuntimeGrants.has(b)) return status;
    let attempt: string | null = null;
    if (b.beginPermissionPrompt && b.finishPermissionPrompt) {
      attempt = await b.beginPermissionPrompt(flight.automatic);
      if (!attempt) return b.support();
    } else {
      // Older bridges retain their conservative persisted once-only behavior.
      const claimed = await b.claimPermissionPrompt();
      if (flight.automatic && !claimed) return status;
    }
    try {
      flight.dispatched = true;
      const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      if (attempt && b.finishPermissionPrompt) await b.finishPermissionPrompt(attempt, result);
      if (result !== PermissionsAndroid.RESULTS.GRANTED) return 'denied';
    } catch (error) {
      if (attempt && b.finishPermissionPrompt) {
        // RN rejects this code before a valid Activity can present the request.
        // Unknown errors retain the claim; never infer a user choice from it.
        const code = (error as {code?: unknown} | null)?.code;
        const acknowledged = await b.finishPermissionPrompt(attempt,
          code === 'E_INVALID_ACTIVITY' ? 'E_INVALID_ACTIVITY' : 'unknown').catch(() => false);
        flight.unpresentedFailure = code === 'E_INVALID_ACTIVITY' && acknowledged;
      }
      throw error;
    }
  }
  return b.support();
}

function startPermissionRequest(b: Bridge, automatic: boolean): PermissionFlight {
  let flight: PermissionFlight;
  const pending: Promise<PushPermission> = Promise.resolve()
    .then(() => performPermissionRequest(b, flight))
    .finally(() => {
      // A queued explicit caller reserves this slot until it runs or settles.
      if (permissionRequests.get(b) === flight && !flight.explicitFollowUp) permissionRequests.delete(b);
    });
  flight = {automatic, dispatched: false, unpresentedFailure: false, promise: pending};
  permissionRequests.set(b, flight);
  return flight;
}

function requestPermission(options?: {automatic?: boolean}): Promise<PushPermission> {
  const b = bridge();
  if (!b) return Promise.resolve('not-configured');
  const automatic = options?.automatic === true;
  const current = permissionRequests.get(b);
  if (!current) return startPermissionRequest(b, automatic).promise;
  if (current.explicitFollowUp) return current.explicitFollowUp;
  if (automatic || !current.automatic) return current.promise;
  // Keep the user's explicit ON intent when automatic onboarding skipped.
  // A real OS decision or an unknown error must never cause a second prompt.
  current.explicitFollowUp = current.promise.then(
    status => status === 'default' && !current.dispatched
      ? startPermissionRequest(b, false).promise : status,
    error => {
      if (current.unpresentedFailure) return startPermissionRequest(b, false).promise;
      throw error;
    },
  ).finally(() => { if (permissionRequests.get(b) === current) permissionRequests.delete(b); });
  return current.explicitFollowUp;
}
const validScope = (scope: NotificationPreferenceScope) =>
  typeof scope?.userId === 'string' &&
  scope.userId.trim().length > 0 &&
  typeof scope?.authSessionId === 'string' &&
  scope.authSessionId.trim().length > 0;
const preference = (
  value: unknown,
  scope: NotificationPreferenceScope,
): NotificationPreferenceSnapshot => {
  const v = value as NotificationPreferenceSnapshot | null;
  if (
    !validScope(scope) ||
    !v ||
    v.userId !== scope.userId ||
    v.authSessionId !== scope.authSessionId ||
    typeof v.enabled !== 'boolean' ||
    typeof v.active !== 'boolean' ||
    !Number.isSafeInteger(v.revision) ||
    v.revision < 0 ||
    (v.channelId !== undefined &&
      (typeof v.channelId !== 'string' || !v.channelId)) ||
    (v.channelImportance !== undefined &&
      v.channelImportance !== null &&
      (!Number.isInteger(v.channelImportance) ||
        v.channelImportance < 0 ||
        v.channelImportance > 5))
  ) {
    throw Error('Notification preference unavailable');
  }
  return v;
};
export const notificationPush: PushPlatform = {
  platform: 'ANDROID',
  onTokenChange: f => listen('HnNotificationToken', f),
  readTestIntent: async () => bridge()?.readTestIntent() ?? null,
  storeTestIntent: value => required().storeTestIntent(value),
  support: async () => bridge()?.support() ?? 'not-configured',
  activatePreference: async scope =>
    preference(await required().activatePreference(scope), scope),
  readPreference: async scope =>
    preference(await required().readPreference(scope), scope),
  deactivatePreference: scope => required().deactivatePreference(scope),
  setPreference: async (scope, enabled) =>
    preference(await required().setPreference({ ...scope, enabled }), scope),
  openSettings: () => required().openNotificationSettings(),
  requestPermission,
  identity: () => required().identity(),
  getBinding: async () => bridge()?.getBinding() ?? null,
  storeBinding: (b, p) =>
    required().storeBinding(p ? { ...b, preference: preference(p, p) } : b),
  clearBinding: async b => bridge()?.clearBinding(b) ?? false,
  newRequestKey: () => required().newRequestKey(),
  token: async c => {
    if (
      !c.enabled ||
      c.projectId !== FCM_PROJECT_ID ||
      c.androidPackage !== FCM_ANDROID_PACKAGE
    )
      throw Error('Notification not configured');
    return required().token();
  },
  onMessage: f => {
    const b = bridge();
    if (!b) return () => {};
    const stop = listen('HnNotificationMessage', f, b);
    const count = messageListenerCounts.get(b) ?? 0;
    messageListenerCounts.set(b, count + 1);
    if (count === 0) b.setForegroundMessageListenerReady(true);
    let stopped = false;
    return () => {
      if (stopped) return;
      stopped = true;
      const remaining = (messageListenerCounts.get(b) ?? 1) - 1;
      messageListenerCounts.set(b, remaining);
      if (remaining === 0) b.setForegroundMessageListenerReady(false);
      stop();
    };
  },
  onClick: f => {
    let active = true;
    const consume = () => {
      if (!active) return;
      void bridge()
        ?.consumeClick()
        .then(d => {
          if (active && d) f(d);
        })
        .catch(() => undefined);
    };
    const stop = listen('HnNotificationClick', consume);
    // onNewIntent can persist the click before the React bridge is RESUMED.
    // The native store atomically consumes it once, including event/resume races.
    const resume = AppState.addEventListener('change', state => {
      if (state === 'active') consume();
    });
    consume();
    return () => {
      active = false;
      resume.remove();
      stop();
    };
  },
};
