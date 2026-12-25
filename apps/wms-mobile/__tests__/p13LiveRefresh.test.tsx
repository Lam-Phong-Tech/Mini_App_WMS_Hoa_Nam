import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { AppState, type AppStateStatus } from 'react-native';
import { AppProviders } from '../src/app/App';
import { resetHardwareBackForTest } from '../src/app/useHardwareBack';
import { clearSession, setSession } from '../src/auth/session';
import { P13WebQueueScreen } from '../src/features/notifications/P13WebQueueScreen';
import { P13NotificationFrame } from '../src/features/notifications/P13NotificationFrame';
import { P13QueueSourceTabs, P13WebQueueRow } from '../src/features/notifications/P13WebQueuePresentation';
import { publishNotificationFreshness } from '../src/features/notifications/delivery/freshness';
import { captureDeliveryOwner } from '../src/features/notifications/delivery/ownerScope';
import { parseWebQueue, webQueueQuery, type WebQueueQuery } from '../src/services/wms/p13WebQueue';
import type { BeReleasedReads } from '../src/services/wms/beReleasedReads';
import { createMemoryBackend, createStorage, setAppStorageForTesting } from '../src/storage/storage';
import { Button } from '../src/ui/Button';
import { actor, session, warehouse, queueBody, queueRow, scope, user } from './fixtures/beReleasedReads20261024';

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: {
    addEventListener: jest.fn(listener => {
      listener({ isConnected: true, isInternetReachable: true, type: 'wifi' });
      return jest.fn();
    }),
  },
}));

let tree: Renderer.ReactTestRenderer | undefined;
const originalAppState = AppState.currentState;
const appListeners = new Set<(state: AppStateStatus) => void>();
beforeEach(() => {
  jest.useFakeTimers();
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  setSession({ accessToken: 'local-ui', userId: actor, authSessionId: session, activeWarehouseId: warehouse });
  resetHardwareBackForTest();
  AppState.currentState = 'active';
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
    appListeners.add(listener);
    return { remove: () => { appListeners.delete(listener); } };
  });
});
afterEach(async () => {
  await act(async () => tree?.unmount());
  tree = undefined;
  clearSession();
  resetHardwareBackForTest();
  appListeners.clear();
  jest.restoreAllMocks();
  AppState.currentState = originalAppState;
  jest.useRealTimers();
});

function service(rows = [queueRow()]) {
  let current = rows;
  return {
    scopeKey: () => 'local-scope',
    webQueue: jest.fn(async (input: Partial<WebQueueQuery> = {}) => {
      const query = webQueueQuery(input);
      return parseWebQueue(queueBody(query, current), scope(), query);
    }),
    replaceRows: (next: typeof rows) => { current = next; },
  };
}
async function mount(s: ReturnType<typeof service>) {
  await act(async () => {
    tree = Renderer.create(
      <AppProviders>
        <P13WebQueueScreen context={{ user: user() }} service={s as unknown as BeReleasedReads}
          onBack={jest.fn()} onOpenDocument={jest.fn()} />
      </AppProviders>,
    );
  });
  return tree!;
}
const numbers = (rendered: Renderer.ReactTestRenderer) => rendered.root
  .findAllByType(P13WebQueueRow).map(row => row.props.row.number.value);
async function changeAppState(next: AppStateStatus) {
  await act(async () => {
    AppState.currentState = next;
    appListeners.forEach(listener => listener(next));
  });
}

test('business push removes a Web-processed row from the open queue without a manual refresh', async () => {
  const s = service([queueRow('INBOUND', 10), queueRow('INBOUND', 11)]);
  const rendered = await mount(s);
  expect(numbers(rendered)).toEqual(['PN-MOCK-10', 'PN-MOCK-11']);
  expect(s.webQueue).toHaveBeenCalledTimes(1);

  s.replaceRows([queueRow('INBOUND', 10, 'POSTED'), queueRow('INBOUND', 11)]);
  await act(async () => {
    publishNotificationFreshness(captureDeliveryOwner(), 0, true);
  });

  expect(s.webQueue).toHaveBeenCalledTimes(2);
  expect(s.webQueue.mock.calls[1][0]).toMatchObject({ cursor: 'start', web_queue: 'WAITING_WEB_POST' });
  expect(numbers(rendered)).toEqual(['PN-MOCK-11']);
  expect(JSON.stringify(rendered.toJSON())).not.toContain('PN-MOCK-10');
});

test('background and resume preserve both loaded pages, filters and scroll while refreshing their prefix', async () => {
  const rows = Array.from({ length: 21 }, (_, index) => queueRow('INBOUND', index + 10));
  const s = service(rows);
  const rendered = await mount(s);
  await act(async () => {
    rendered.root.findByType(P13QueueSourceTabs).props.onSelect('INBOUND');
  });
  await act(async () => {
    rendered.root.findAllByType(Button).find(button => button.props.label === 'Tải thêm chứng từ')!.props.onPress();
  });
  expect(numbers(rendered)).toHaveLength(21);
  expect(numbers(rendered)).toContain('PN-MOCK-30');
  rendered.root.findByType(P13NotificationFrame).props.onScrollPositionChange(740);
  const beforeResume = s.webQueue.mock.calls.length;

  await changeAppState('background');
  expect(numbers(rendered)).toHaveLength(21);
  await act(async () => { jest.advanceTimersByTime(10000); });
  expect(s.webQueue).toHaveBeenCalledTimes(beforeResume);

  s.replaceRows([...rows.slice(1), queueRow('INBOUND', 31)]);
  await changeAppState('active');

  expect(s.webQueue.mock.calls.slice(beforeResume).map(call => call[0])).toEqual([
    expect.objectContaining({ source: 'INBOUND', cursor: 'start' }),
    expect.objectContaining({ source: 'INBOUND', cursor: 'mock:cursor:20' }),
  ]);
  expect(numbers(rendered)).toHaveLength(21);
  expect(numbers(rendered)).not.toContain('PN-MOCK-10');
  expect(numbers(rendered)).toContain('PN-MOCK-30');
  expect(numbers(rendered)).toContain('PN-MOCK-31');
  expect(rendered.root.findByType(P13QueueSourceTabs).props.source).toBe('INBOUND');
  expect(rendered.root.findByType(P13NotificationFrame).props.initialScrollY).toBe(740);
});
