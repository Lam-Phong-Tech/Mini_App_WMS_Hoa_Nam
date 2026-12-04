import {AppState, NativeEventEmitter, NativeModules} from 'react-native';
import type {DeliveryBinding, NotificationPreferenceScope, NotificationPreferenceSnapshot, PushPlatform, PushPermission} from '../features/notifications/delivery/types';
import {FCM_IOS_BUNDLE, FCM_PROJECT_ID} from '../features/notifications/delivery/types';
type Bridge = {
  support(): Promise<PushPermission>;
  requestPermission(automatic: boolean): Promise<PushPermission>;
  identity(): Promise<{installationId: string; proof: string}>;
  token(): Promise<string>;
  getBinding(): Promise<DeliveryBinding | null>;
  storeBinding(value: DeliveryBinding & {preference?: NotificationPreferenceSnapshot}): Promise<boolean>;
  clearBinding(expected: DeliveryBinding): Promise<boolean>;
  activatePreference(scope: NotificationPreferenceScope): Promise<NotificationPreferenceSnapshot>;
  readPreference(scope: NotificationPreferenceScope): Promise<NotificationPreferenceSnapshot>;
  setPreference(scope: NotificationPreferenceScope & {enabled: boolean}): Promise<NotificationPreferenceSnapshot>;
  deactivatePreference(scope: NotificationPreferenceScope): Promise<void>;
  openNotificationSettings(): Promise<void>;
  newRequestKey(): Promise<string>;
  consumeClick(): Promise<unknown>;
  readTestIntent(): Promise<{requestKey: string; binding: DeliveryBinding} | null>;
  storeTestIntent(value: {requestKey: string; binding: DeliveryBinding}): Promise<void>;
  setForegroundMessageListenerReady(ready: boolean): void;
  addListener(event: string): void;
  removeListeners(count: number): void;
};
const bridge = () => NativeModules.HnNotificationPush as Bridge | undefined;
const required = () => { const b = bridge(); if (!b) throw Error('iOS notifications unavailable'); return b; };
const preference = (value: NotificationPreferenceSnapshot, scope: NotificationPreferenceScope) => {
  if (!scope.userId || !scope.authSessionId || value.userId !== scope.userId || value.authSessionId !== scope.authSessionId ||
      typeof value.enabled !== 'boolean' || typeof value.active !== 'boolean' || !Number.isSafeInteger(value.revision) || value.revision < 0)
    throw Error('Notification preference unavailable');
  return value;
};
const listen = (event: string, callback: (value: unknown) => void) => {
  const b = bridge(); if (!b) return () => {};
  const sub = new NativeEventEmitter(b).addListener(event, callback);
  return () => sub.remove();
};
let messageListeners = 0;
export const notificationPush: PushPlatform = {
  platform: 'IOS',
  configurationReady: cap => cap.projectId === FCM_PROJECT_ID && cap.iosBundle === FCM_IOS_BUNDLE && cap.platforms.includes('IOS'),
  support: async () => bridge()?.support() ?? 'not-configured',
  requestPermission: options => bridge()?.requestPermission(options?.automatic === true) ?? Promise.resolve('not-configured'),
  identity: () => required().identity(),
  token: cap => {
    if (!cap.enabled || cap.projectId !== FCM_PROJECT_ID || cap.iosBundle !== FCM_IOS_BUNDLE || !cap.platforms.includes('IOS'))
      return Promise.reject(Error('iOS notifications not configured'));
    return required().token();
  },
  activatePreference: async scope => preference(await required().activatePreference(scope), scope),
  readPreference: async scope => preference(await required().readPreference(scope), scope),
  setPreference: async (scope, enabled) => preference(await required().setPreference({...scope, enabled}), scope),
  deactivatePreference: scope => required().deactivatePreference(scope),
  getBinding: async () => bridge()?.getBinding() ?? null,
  storeBinding: (binding, pref) => required().storeBinding(pref ? {...binding, preference: preference(pref, pref)} : binding),
  clearBinding: async expected => bridge()?.clearBinding(expected) ?? false,
  openSettings: () => required().openNotificationSettings(),
  newRequestKey: () => required().newRequestKey(),
  readTestIntent: async () => bridge()?.readTestIntent() ?? null,
  storeTestIntent: intent => required().storeTestIntent(intent),
  onTokenChange: callback => listen('HnNotificationToken', callback),
  onMessage: callback => {
    const b = bridge(); if (!b) return () => {};
    const stop = listen('HnNotificationMessage', callback);
    if (messageListeners++ === 0) b.setForegroundMessageListenerReady(true);
    let stopped = false;
    return () => {if (stopped) return; stopped = true; stop(); if (--messageListeners === 0) b.setForegroundMessageListenerReady(false);};
  },
  onClick: callback => {
    let active = true;
    const consume = () => {void bridge()?.consumeClick().then(data => {if (active && data) callback(data);}).catch(() => undefined);};
    const stop = listen('HnNotificationClick', consume);
    const resume = AppState.addEventListener('change', state => {if (state === 'active') consume();});
    consume();
    return () => {active = false; stop(); resume.remove();};
  },
};
