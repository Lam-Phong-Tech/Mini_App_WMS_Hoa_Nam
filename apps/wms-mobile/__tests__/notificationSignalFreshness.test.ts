import { handleNotificationSignal } from '../src/features/notifications/delivery/handleSignal';
import { subscribeNotificationFreshness, type NotificationFreshness } from '../src/features/notifications/delivery/freshness';
import { captureDeliveryOwner } from '../src/features/notifications/delivery/ownerScope';
import { clearSession, setSession } from '../src/auth/session';
import { createMemoryBackend, createStorage, setAppStorageForTesting } from '../src/storage/storage';

const original = { accessToken: 'test-only', userId: 'actor', authSessionId: 'family', activeWarehouseId: 'warehouse' };
let events: NotificationFreshness[];
let stop: () => void;
beforeEach(() => {
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  setSession(original);
  events = [];
  stop = subscribeNotificationFreshness(event => events.push(event));
});
afterEach(() => { stop(); clearSession(); });

test('push immediately invalidates business data before an unread-count request settles', async () => {
  let finish!: (count: number) => void;
  const read = jest.fn(() => new Promise<number>(resolve => { finish = resolve; }));
  const work = handleNotificationSignal(captureDeliveryOwner(), 'recipient', jest.fn(), read);
  expect(events).toHaveLength(1);
  expect(events[0].dataChanged).toBe(true);
  expect(events[0].unreadCount).toBeUndefined();
  finish(7);
  await work;
  expect(events[1]).toMatchObject({ unreadCount: 7, dataChanged: false });
});

test('unread endpoint failure cannot swallow a received business notification', async () => {
  await expect(handleNotificationSignal(captureDeliveryOwner(), 'recipient', jest.fn(), async () => { throw new Error('offline'); })).resolves.toBeUndefined();
  expect(events).toHaveLength(1);
  expect(events[0].dataChanged).toBe(true);
  expect(events[0].unreadCount).toBeUndefined();
});

test('does not publish or query unread data for a stale delivery owner', async () => {
  const owner = captureDeliveryOwner();
  setSession({ ...original, authSessionId: 'other-family' });
  const read = jest.fn(async () => 1);
  await handleNotificationSignal(owner, 'recipient', jest.fn(), read);
  expect(read).not.toHaveBeenCalled();
  expect(events).toHaveLength(0);
});

test('late unread replies cannot update a replacement login', async () => {
  let finish!: (count: number) => void;
  const work = handleNotificationSignal(captureDeliveryOwner(), 'recipient', jest.fn(), () => new Promise(resolve => { finish = resolve; }));
  setSession({ ...original, authSessionId: 'other-family' });
  finish(91);
  await work;
  expect(events).toHaveLength(1);
  expect(events[0].unreadCount).toBeUndefined();
});
