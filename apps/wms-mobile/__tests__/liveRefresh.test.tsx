import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { AppState, type AppStateStatus } from 'react-native';
import { useLiveRefresh } from '../src/sync/useLiveRefresh';
import { publishNotificationFreshness } from '../src/features/notifications/delivery/freshness';
import { captureDeliveryOwner } from '../src/features/notifications/delivery/ownerScope';
import { clearSession, setSession } from '../src/auth/session';
import { createMemoryBackend, createStorage, setAppStorageForTesting } from '../src/storage/storage';
import type { ConnectivityState } from '../src/connectivity/connectivity';

let mockNetwork: ((state: ConnectivityState) => void) | undefined;
jest.mock('../src/connectivity/connectivity', () => ({
  subscribeConnectivity: (fn: typeof mockNetwork) => {
    mockNetwork = fn;
    return () => { mockNetwork = undefined; };
  },
  canReachNetwork: (s: ConnectivityState) => s.isConnected && s.isInternetReachable !== false,
}));

let tree: Renderer.ReactTestRenderer | undefined;
let change: (state: AppStateStatus) => void;
const session = { accessToken: 'offline-only', userId: 'actor', authSessionId: 'family', activeWarehouseId: 'warehouse' };
beforeEach(() => {
  jest.useFakeTimers();
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  setSession(session);
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, fn) => {
    change = fn;
    return { remove: jest.fn() };
  });
});
afterEach(async () => {
  await act(async () => tree?.unmount());
  tree = undefined;
  clearSession();
  jest.restoreAllMocks();
  jest.useRealTimers();
});
function Harness({ refresh, enabled = true, scope = 'documents' }: {
  refresh: (signal: AbortSignal) => Promise<unknown>; enabled?: boolean; scope?: string;
}) {
  useLiveRefresh(refresh, { enabled, scopeKey: scope });
  return null;
}
async function mount(refresh: (signal: AbortSignal) => Promise<unknown>) {
  await act(async () => { tree = Renderer.create(<Harness refresh={refresh} />); });
}
async function advance(ms = 5000) { await act(async () => { jest.advanceTimersByTime(ms); }); }
const network = (online: boolean) => mockNetwork?.({ isConnected: online, isInternetReachable: online, type: online ? 'wifi' : 'none' });

test('reads again while an approved document stays open, without a duplicate mount read', async () => {
  const refresh = jest.fn(async () => undefined);
  await mount(refresh);
  expect(refresh).not.toHaveBeenCalled();
  await advance();
  expect(refresh).toHaveBeenCalledTimes(1);
  await advance();
  expect(refresh).toHaveBeenCalledTimes(2);
});

test('pauses offline/background and immediately reads on resume/reconnect', async () => {
  const refresh = jest.fn(async () => undefined);
  await mount(refresh);
  await act(async () => { network(false); });
  await advance(20000);
  expect(refresh).not.toHaveBeenCalled();
  await act(async () => { network(true); });
  expect(refresh).toHaveBeenCalledTimes(1);
  await act(async () => { change('background'); });
  await advance(20000);
  expect(refresh).toHaveBeenCalledTimes(1);
  await act(async () => { change('active'); });
  expect(refresh).toHaveBeenCalledTimes(2);
});

test('coalesces push bursts during an in-flight read and follows with fresh data', async () => {
  let finish!: () => void;
  const refresh = jest.fn().mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; })).mockResolvedValue(undefined);
  await mount(refresh);
  await advance();
  await act(async () => {
    publishNotificationFreshness(captureDeliveryOwner(), 1, true);
    publishNotificationFreshness(captureDeliveryOwner(), 2, true);
  });
  expect(refresh).toHaveBeenCalledTimes(1);
  await act(async () => { finish(); });
  expect(refresh).toHaveBeenCalledTimes(2);
});

test('read receipts do not refetch business data; business pushes do', async () => {
  const refresh = jest.fn(async () => undefined);
  await mount(refresh);
  await act(async () => { publishNotificationFreshness(captureDeliveryOwner(), 0); });
  expect(refresh).not.toHaveBeenCalled();
  await act(async () => { publishNotificationFreshness(captureDeliveryOwner(), 1, true); });
  expect(refresh).toHaveBeenCalledTimes(1);
});

test('aborts old work on warehouse change and does not read after logout', async () => {
  const signals: AbortSignal[] = [];
  const refresh = jest.fn(async (signal: AbortSignal) => { signals.push(signal); });
  await mount(refresh);
  await advance();
  await act(async () => { setSession({ ...session, activeWarehouseId: 'other' }); });
  expect(signals[0].aborted).toBe(true);
  await advance();
  expect(refresh).toHaveBeenCalledTimes(2);
  await act(async () => { clearSession(); });
  expect(signals[1].aborted).toBe(true);
  await advance(20000);
  expect(refresh).toHaveBeenCalledTimes(2);
});

test('disabling/unmount cancels pending work and timers; rejected reads keep the hook alive', async () => {
  const refresh = jest.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
  await mount(refresh);
  await advance();
  await advance();
  expect(refresh).toHaveBeenCalledTimes(2);
  await act(async () => { tree!.update(<Harness refresh={refresh} enabled={false} />); });
  expect(refresh.mock.calls[1][0].aborted).toBe(true);
  await advance(20000);
  expect(refresh).toHaveBeenCalledTimes(2);
  await act(async () => { tree!.unmount(); tree = undefined; });
  await advance(20000);
  expect(refresh).toHaveBeenCalledTimes(2);
});
