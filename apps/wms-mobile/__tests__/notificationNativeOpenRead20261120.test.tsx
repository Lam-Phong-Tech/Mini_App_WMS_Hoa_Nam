jest.mock('../src/native/notificationPush', () => ({ notificationPush: {
  platform: 'ANDROID', support: async () => 'granted',
  identity: async () => ({ installationId: mockId(1), proof: 'A'.repeat(43) }),
  getBinding: async () => mockBinding, clearBinding: async () => true,
  onMessage: (f: any) => { mockMessage = f; return () => {}; },
  onClick: (f: any) => { mockClick = f; return () => {}; },
} }));
jest.mock('../src/features/notifications/delivery/registrationService', () => ({
  createDeliveryService: () => mockRegistry,
}));
jest.mock('../src/services/wms/notifications', () => ({
  ...jest.requireActual('../src/services/wms/notifications'),
  fetchNotifications: jest.fn(), fetchNotification: jest.fn(),
  fetchUnreadNotificationCount: jest.fn(), markNotificationRead: jest.fn(),
  reconcileNotificationRead: jest.fn(),
}));
import React, { useState } from 'react';
import Renderer, { act } from 'react-test-renderer';
import { ThemeProvider } from '../src/theme/ThemeProvider';
import { P13NotificationsScreen } from '../src/features/notifications/P13NotificationsScreen';
import { P13NotificationDetail, P13NotificationRow, P13NotificationFilters } from '../src/features/notifications/P13NotificationPresentation';
import { P13NotificationFrame } from '../src/features/notifications/P13NotificationFrame';
import { useNotificationDelivery } from '../src/features/notifications/delivery/useNotificationDelivery';
import * as api from '../src/services/wms/notifications';
import { clearSession, getSession, setSession } from '../src/auth/session';
import { createMemoryBackend, createStorage, setAppStorageForTesting } from '../src/storage/storage';
import { AppError } from '../src/errors/AppError';

function mockId(n: number) { return `50505050-5050-4505-8505-${String(n).padStart(12,'0')}`; }
const mockBinding = { registrationId: mockId(2), bindingVersion: 22 };
let mockClick: (d: unknown) => Promise<void> | void;
let mockMessage: (d: unknown) => Promise<void> | void;
const mockRegistry = {
  // No enrollment/test mutation is needed to open an existing delivered notification.
  capabilities: async () => ({ enabled: false, configurationStatus: 'DISABLED',
    platforms: ['ANDROID'], projectId: 'hoa-nam-scanner-devtest',
    androidPackage: 'vn.info.lptech.wmshoanam', selfTestEnabled: false }),
  read: async () => ({ ...mockBinding, exists: true, active: true, ownership: 'OWN', state: 'ACTIVE' }),
};
const payload = (recipient = mockId(20), delivery = mockId(30)) => ({
  contract: 'notification-delivery-v1', delivery_id: delivery, recipient_id: recipient,
  registration_id: mockBinding.registrationId, binding_version: String(mockBinding.bindingVersion),
  expires_at: '2026-11-20T03:00:00Z',
});
const item = (id = mockId(20)) => ({ id, title: 'Native OPEN QA', message: 'Own recipient',
  severity: null, read: false, readAt: null, createdAt: null, type: null, subject: null });
type Route = { id: string; intent?: unknown };
let updateRoute: React.Dispatch<React.SetStateAction<Route | undefined>>;
let captured: Route | undefined;
let tree: Renderer.ReactTestRenderer | undefined;
function Host({ seed, retarget }: { seed?: Route; retarget?: string }) {
  const [route, setRoute] = useState(seed); updateRoute = setRoute;
  useNotificationDelivery(true, (id, intent?: unknown) => {
    captured = { id, intent }; setRoute({ id: retarget ?? id, intent });
  });
  return <ThemeProvider><P13NotificationsScreen onBack={() => {}} onOpenDocument={() => {}}
    initialRecipientId={route?.id} {...({ initialOpenIntent: route?.intent } as any)} />
  </ThemeProvider>;
}
async function mount(props: React.ComponentProps<typeof Host> = {}) {
  await act(async () => { tree = Renderer.create(<Host {...props} />); });
}
async function click(d = payload()) { await act(async () => { await mockClick(d); }); }
function deferred<T>() { let resolve!: (v: T) => void; return { promise: new Promise<T>(r => { resolve = r; }), resolve: (v:T) => resolve(v) }; }
beforeEach(() => {
  jest.clearAllMocks(); captured = undefined;
  setAppStorageForTesting(createStorage(createMemoryBackend())); clearSession();
  setSession({ accessToken: 'synthetic-only', userId: mockId(10), authSessionId: mockId(11), activeWarehouseId: mockId(12) });
  (api.fetchNotifications as jest.Mock).mockReset().mockResolvedValue({ items: [item()], total: 1, hasMore: false, nextCursor: null, perPage: 10 });
  (api.fetchUnreadNotificationCount as jest.Mock).mockReset().mockResolvedValue(1);
  (api.fetchNotification as jest.Mock).mockReset().mockImplementation(async id => item(id));
  (api.markNotificationRead as jest.Mock).mockReset().mockImplementation(async id => ({
    item: { ...item(id), read: true, readAt: '2026-11-19T17:12:01Z' }, changed: true, unreadCount: 0,
  }));
  (api.reconcileNotificationRead as jest.Mock).mockReset();
});
afterEach(async () => { if (tree) await act(async () => tree!.unmount()); tree = undefined; clearSession(); });

test('validated native OPEN follows fresh exact detail GET with one canonical mark-read', async () => {
  await mount(); expect(api.markNotificationRead).not.toHaveBeenCalled();
  await click();
  expect(api.markNotificationRead).toHaveBeenCalledTimes(1);
  expect(api.markNotificationRead).toHaveBeenCalledWith(mockId(20));
  const detail = tree!.root.findByType(P13NotificationDetail);
  expect(detail.props.item.readAt).toBe('2026-11-19T17:12:01Z');
  expect(api.fetchNotification).toHaveBeenCalledTimes(2); // protected delivery GET + fresh screen GET
  await act(async () => tree!.root.findByType(P13NotificationFrame).props.onBack());
  expect(tree!.root.findAllByType(P13NotificationRow).some(n => n.props.item.id === mockId(20))).toBe(false);
  expect(tree!.root.findByType(P13NotificationFilters).props.count).toBe(0);
});

test('duplicate native OPEN callbacks do not create duplicate marking or detail intents', async () => {
  await mount(); await act(async () => { await Promise.all([mockClick(payload()), mockClick(payload())]); });
  expect(api.markNotificationRead).toHaveBeenCalledTimes(1);
  expect(api.fetchNotification).toHaveBeenCalledTimes(2);
});

test('mount/restore recipient and forged JSON intent stay GET-only', async () => {
  await mount({ seed: { id: mockId(20), intent: { recipientId: mockId(20), sequence: 1 } } });
  expect(api.fetchNotification).toHaveBeenCalledWith(mockId(20));
  expect(api.markNotificationRead).not.toHaveBeenCalled();
});

test('receipt/freshness GET never marks; later user OPEN of the same delivery still can', async () => {
  await mount(); await act(async () => { await mockMessage(payload()); });
  expect(api.markNotificationRead).not.toHaveBeenCalled();
  await click(); expect(api.markNotificationRead).toHaveBeenCalledTimes(1);
});

test('a consumed OPEN cannot mark again when restored through another recipient', async () => {
  await mount(); await click(); const original = captured!;
  await act(async () => updateRoute({ id: mockId(21) }));
  await act(async () => updateRoute(original));
  expect(api.markNotificationRead).toHaveBeenCalledTimes(1);
  expect(api.markNotificationRead).not.toHaveBeenCalledWith(mockId(21));
});

test('retargeting an intent burns it rather than authorizing a future recipient', async () => {
  await mount({ retarget: mockId(21) }); await click(); const original = captured!;
  expect(api.markNotificationRead).not.toHaveBeenCalled();
  await act(async () => updateRoute(original));
  expect(api.markNotificationRead).not.toHaveBeenCalled();
});

test.each(['unmount','family','warehouse'] as const)('late fresh GET cannot mark after %s replacement', async mode => {
  const gate = deferred<ReturnType<typeof item>>();
  (api.fetchNotification as jest.Mock).mockResolvedValueOnce(item()).mockReturnValueOnce(gate.promise);
  await mount(); await click(); expect(api.markNotificationRead).not.toHaveBeenCalled();
  if (mode === 'unmount') { await act(async () => tree!.unmount()); tree = undefined; }
  else await act(async () => setSession({ ...getSession()!, ...(mode === 'family'
    ? { authSessionId: mockId(111) } : { activeWarehouseId: mockId(112) }) }));
  await act(async () => gate.resolve(item()));
  expect(api.markNotificationRead).not.toHaveBeenCalled();
});

test('recipient replacement discards the old GET and marks only the fresh matching OPEN', async () => {
  const gate = deferred<ReturnType<typeof item>>();
  (api.fetchNotification as jest.Mock).mockResolvedValueOnce(item()).mockReturnValueOnce(gate.promise);
  await mount(); await click(); await click(payload(mockId(21), mockId(31)));
  await act(async () => gate.resolve(item()));
  expect(api.markNotificationRead).toHaveBeenCalledTimes(1);
  expect(api.markNotificationRead).toHaveBeenCalledWith(mockId(21));
});

test('already-read canonical GET does not send a redundant mark', async () => {
  (api.fetchNotification as jest.Mock).mockImplementation(async id => ({ ...item(id), read: true, readAt: '2026-11-19T17:12:01Z' }));
  await mount(); await click(); expect(api.markNotificationRead).not.toHaveBeenCalled();
});

test('UNKNOWN mark remains bound to the original recipient and blocks a later OPEN write', async () => {
  (api.markNotificationRead as jest.Mock).mockRejectedValue(new AppError({ kind: 'timeout', message: 'Unknown read result' }));
  await mount(); await click();
  expect(tree!.root.findByType(P13NotificationDetail).props.unknown).toBe(true);
  await click(payload(mockId(21), mockId(31)));
  expect(api.markNotificationRead).toHaveBeenCalledTimes(1);
  expect(api.markNotificationRead).toHaveBeenCalledWith(mockId(20));
  expect(api.reconcileNotificationRead).not.toHaveBeenCalled();
});

test('foreign registration cannot mint an OPEN action', async () => {
  await mount(); await click({ ...payload(), registration_id: mockId(99) });
  expect(api.fetchNotification).not.toHaveBeenCalled(); expect(api.markNotificationRead).not.toHaveBeenCalled();
});
