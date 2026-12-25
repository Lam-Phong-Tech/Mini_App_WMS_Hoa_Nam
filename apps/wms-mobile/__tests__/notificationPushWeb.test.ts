import 'fake-indexeddb/auto';
import { notificationPush } from '../src/native/notificationPush.web';
import {
  claimPush,
  storePushBinding,
} from '../src/web/notificationPushStore';
import { decodePushPayload } from '../src/features/notifications/delivery/parse';
import type { DeliveryCapabilities } from '../src/features/notifications/delivery/types';

const mockSdkListeners: {
  receive(data: unknown): Promise<void>;
  active: boolean;
}[] = [];
jest.mock('firebase/app', () => ({
  getApps: () => [],
  initializeApp: (options: unknown) => ({ options }),
}));
jest.mock('firebase/messaging', () => ({
  isSupported: async () => true,
  getMessaging: () => ({}),
  getToken: async () => 'unit-test-token',
  onMessage: (_messaging: unknown, receive: (data: unknown) => Promise<void>) => {
    const listener = { receive, active: true };
    mockSdkListeners.push(listener);
    return () => {
      listener.active = false;
    };
  },
}));

const id = (n: number) =>
  `50505050-5050-4505-8505-${String(n).padStart(12, '0')}`;
const capabilities: DeliveryCapabilities = {
  enabled: true,
  configurationStatus: 'CONFIGURED',
  projectId: 'hoa-nam-scanner-devtest',
  webConfig: { projectId: 'hoa-nam-scanner-devtest', appId: 'unit-test-app' },
  vapidPublicKey: 'unit-test-public-key',
  allowedWebOrigins: ['https://appqr.lptech.info.vn'],
  androidPackage: 'vn.info.lptech.wmshoanam',
  platforms: ['WEB'],
  selfTestEnabled: false,
};
const payload = (delivery: number) => ({
  data: {
    contract: 'notification-delivery-v1',
    delivery_id: id(delivery),
    recipient_id: id(2),
    registration_id: id(3),
    binding_version: '2',
    expires_at: new Date(Date.now() + 60000).toISOString(),
  },
});

beforeAll(async () => {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      isSecureContext: true,
      location: {
        origin: 'https://appqr.lptech.info.vn',
        pathname: '/',
        search: '?hn-frame=1',
      },
      Notification: {},
      indexedDB,
    },
  });
  Object.defineProperty(globalThis, 'Notification', {
    configurable: true,
    value: { permission: 'granted' },
  });
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      serviceWorker: {
        register: async () => ({}),
        ready: Promise.resolve({}),
      },
    },
  });
  await storePushBinding({ registrationId: id(3), bindingVersion: 2 });
});

test('a stopped web app leaves the shared delivery claim for another active tab', async () => {
  const stop = notificationPush.onMessage(() => {});
  await notificationPush.token(capabilities);
  const sdk = mockSdkListeners[mockSdkListeners.length - 1];
  stop();

  // An SDK callback already queued before disposal must also leave it unclaimed.
  const raw = payload(1);
  await sdk.receive(raw);
  expect(await claimPush(decodePushPayload(raw.data)!)).toBe(true);
  expect(sdk.active).toBe(false);
});

test('remaining subscribers keep receiving and a fresh token restores a stopped listener', async () => {
  const received: unknown[] = [];
  const stopFirst = notificationPush.onMessage(() => {});
  const stopLast = notificationPush.onMessage(data => received.push(data));
  await notificationPush.token(capabilities);
  const sdk = mockSdkListeners[mockSdkListeners.length - 1];
  stopFirst();
  const raw = payload(4);
  await sdk.receive(raw);
  expect(received).toEqual([raw.data]);
  expect(sdk.active).toBe(true);
  stopLast();
  expect(sdk.active).toBe(false);

  const stopNew = notificationPush.onMessage(data => received.push(data));
  await notificationPush.token(capabilities);
  const freshSdk = mockSdkListeners[mockSdkListeners.length - 1];
  const next = payload(5);
  await freshSdk.receive(next);
  await freshSdk.receive(next);
  expect(received).toHaveLength(2);
  expect(received[1]).toEqual(next.data);
  stopNew();
});
