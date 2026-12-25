import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { useNotificationDelivery } from '../src/features/notifications/delivery/useNotificationDelivery';
import { notificationPush } from '../src/native/notificationPush';
import { setSession, clearSession } from '../src/auth/session';
import { createMemoryBackend, createStorage, setAppStorageForTesting } from '../src/storage/storage';

jest.mock('../src/native/notificationPush', () => ({ notificationPush: {
  platform: 'ANDROID', support: async () => 'granted', identity: async () => ({ installationId: 'fixture-installation', proof: 'fixture-proof' }),
  activatePreference: jest.fn(async (s: any) => ({ ...s, enabled: true, revision: 1, active: true })),
  readPreference: async (s: any) => ({ ...s, enabled: true, revision: 1, active: true }),
  setPreference: async (s: any, enabled: boolean) => ({ ...s, enabled, revision: 2, active: true }),
  deactivatePreference: jest.fn(async () => {}), token: async () => 'fixture-token',
  getBinding: async () => ({ registrationId: 'fixture-binding', bindingVersion: 1 }), storeBinding: async () => true,
  clearBinding: jest.fn(async () => true),
  onMessage: () => () => {}, onClick: () => () => {}, readTestIntent: async () => null,
} }));
jest.mock('../src/features/notifications/delivery/registrationService', () => ({ createDeliveryService: () => ({
  capabilities: async () => ({ enabled: true, configurationStatus: 'CONFIGURED', platforms: ['ANDROID'], selfTestEnabled: false }),
  read: async () => ({ exists: true, registrationId: 'fixture-binding', bindingVersion: 1, active: true, ownership: 'OWN', state: 'ACTIVE' }),
  register: async () => ({ exists: true, registrationId: 'fixture-binding', bindingVersion: 1, active: true, ownership: 'OWN', state: 'ACTIVE' }),
}) }));

const session = { accessToken: 'fixture-access', userId: 'actor-A', authSessionId: 'family-A', activeWarehouseId: 'warehouse-A' };
let tree: Renderer.ReactTestRenderer | undefined;
function Harness({ enabled = true }: { enabled?: boolean }) { useNotificationDelivery(enabled, () => {}); return null; }
beforeEach(() => { setAppStorageForTesting(createStorage(createMemoryBackend())); setSession(session); jest.clearAllMocks(); });
afterEach(async () => { if (tree) await act(async () => tree!.unmount()); tree = undefined; clearSession(); });

test('real logout deactivates native scope independently of a controller owned marker', async () => {
  await act(async () => { tree = Renderer.create(<Harness />); });
  await act(async () => { clearSession(); tree!.update(<Harness enabled={false} />); });
  expect(notificationPush.deactivatePreference).toHaveBeenCalledWith({ userId: session.userId, authSessionId: session.authSessionId });
});
test('unmount while still authenticated keeps background push enabled', async () => {
  await act(async () => { tree = Renderer.create(<Harness />); });
  await act(async () => tree!.unmount()); tree = undefined;
  expect(notificationPush.deactivatePreference).not.toHaveBeenCalled();
  expect(notificationPush.clearBinding).not.toHaveBeenCalled();
});
test('warehouse-only remount does not deactivate the same authenticated family', async () => {
  await act(async () => { tree = Renderer.create(<Harness />); });
  await act(async () => { setSession({ ...session, activeWarehouseId: 'warehouse-B' }); tree!.update(<Harness />); });
  expect(notificationPush.deactivatePreference).not.toHaveBeenCalled();
});
test('missing or failing native deactivation cannot break logout UI cleanup', async () => {
  await act(async () => { tree = Renderer.create(<Harness />); });
  (notificationPush.deactivatePreference as jest.Mock).mockImplementationOnce(() => { throw Error('native module unavailable'); });
  await act(async () => { clearSession(); tree!.update(<Harness enabled={false} />); });
  expect(notificationPush.deactivatePreference).toHaveBeenCalled();
});
test('same-family credential refresh automatically rechecks delivery without deactivating background binding', async () => {
  await act(async () => { tree = Renderer.create(<Harness />); });
  expect(notificationPush.activatePreference).toHaveBeenCalledTimes(1);
  await act(async () => { setSession({ ...session, accessToken: 'fixture-refreshed', issuedAtMs: 2000 }); tree!.update(<Harness />); });
  expect(notificationPush.activatePreference).toHaveBeenCalledTimes(2);
  expect(notificationPush.deactivatePreference).not.toHaveBeenCalled();
});
