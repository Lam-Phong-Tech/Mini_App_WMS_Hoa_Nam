jest.mock('../src/connectivity/connectivity', () => ({
  canReachNetwork: (state: { isConnected?: boolean; isInternetReachable?: boolean }) =>
    state.isConnected !== false && state.isInternetReachable !== false,
  subscribeConnectivity: (listener: (v: unknown) => void) => {
    mockNetworkListeners.add(listener);
    listener({ isConnected: mockOnline, isInternetReachable: mockOnline, type: mockOnline ? 'wifi' : 'none' });
    return () => { mockNetworkListeners.delete(listener); };
  },
}));
import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { AppState } from 'react-native';
import { clearSession, getSession, setSession } from '../src/auth/session';
import { createMemoryBackend, createStorage, setAppStorageForTesting } from '../src/storage/storage';
import * as documents from '../src/features/documents/p12/service';
import type { Context } from '../src/features/documents/p12/service';
import type { Document } from '../src/features/documents/p12/contract';
import type { NotificationItem } from '../src/services/wms/notifications';
import { useP13RelatedDocument } from '../src/features/notifications/useP13RelatedDocument';
import { useLiveRefresh } from '../src/sync/useLiveRefresh';
import { apiClient } from '../src/api/client';
import { publishNotificationDataChanged } from '../src/features/notifications/delivery/freshness';
import { captureDeliveryOwner } from '../src/features/notifications/delivery/ownerScope';

const id = (n: number) => '13131313-1313-4131-8131-' + String(n).padStart(12, '0');
const userId = id(1), family = id(2), warehouse = id(3), first = id(10), second = id(11);
function context(): Context {
  return { session: getSession(), user: {
    id: userId, auth_session_id: getSession()!.authSessionId, active_warehouse_id: warehouse,
    warehouse_context: { status: 'READY', error_code: null },
    available_warehouses: [{ warehouse_id: warehouse, status: 'ACTIVE' }],
    permissions: ['outbound.view', 'inbound.view', 'warranty.view'],
  } };
}
function event(docId = first, recipientId = id(100)): NotificationItem {
  return { id: recipientId, title: 'Thông báo lịch sử', message: 'Lúc tạo phiếu là Nháp.',
    read: true, readAt: null, createdAt: null, severity: 'info', type: 'OUTBOUND_CREATED', documentNo: 'PX-EVENT',
    subject: { mapping_revision: 'p13-notifications-r2', mapping_status: 'MAPPED',
      identity_source: 'PERSISTED_NOTIFICATION_EVENT_AND_PAYLOAD', requires_subject_revalidation: true,
      navigation_status: 'OWNER_REVALIDATION_REQUIRED', warehouse_id: warehouse,
      business_type: 'OUTBOUND', business_id: docId,
      read_target: { method: 'GET', path: '/api/v1/mini-app/outbound-documents/' + docId,
        query: { warehouse_id: warehouse } } },
  };
}
// Parsed-owner DTOs for the hook boundary; actual wire parsers retain their own suites.
function doc(docId = first, status = 'POSTED'): Document {
  return { id: docId, type: 'outbound', warehouseId: warehouse, number: 'PX-CURRENT-' + docId.slice(-2), source: {},
    p12: { status: { canonical: status, mini_app: null, readiness: {} } },
    ...(status === 'SCANNING' ? { webHandoff: { state: 'WAITING_WEB_POST', label: 'Chờ xử lý trên Web' } } : {}),
  } as unknown as Document;
}
let tree: Renderer.ReactTestRenderer | undefined;
let value: ReturnType<typeof useP13RelatedDocument>;
let read: jest.Mock;
let factory: jest.SpyInstance;
let oldAppState: typeof AppState.currentState;
const listeners = new Set<(state: string) => void>();
const mockNetworkListeners = new Set<(state: unknown) => void>();
let mockOnline = true;
function Harness({ item, ctx }: { item?: NotificationItem; ctx?: Context }) {
  value = useP13RelatedDocument(item, ctx); return null;
}
async function mount(item = event(), ctx: Context | undefined = context()) {
  await act(async () => { tree = Renderer.create(<Harness item={item} ctx={ctx} />); });
}
async function update(item?: NotificationItem, ctx: Context | undefined = context()) {
  await act(async () => { tree!.update(<Harness item={item} ctx={ctx} />); });
}
beforeEach(() => {
  jest.useFakeTimers(); listeners.clear(); mockNetworkListeners.clear(); mockOnline = true;
  setAppStorageForTesting(createStorage(createMemoryBackend())); clearSession();
  setSession({ accessToken: 'fixture-only', userId, authSessionId: family, activeWarehouseId: warehouse,
    issuedAtMs: Date.now(), expiresAtMs: Date.now() + 3600000 });
  oldAppState = AppState.currentState;
  Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    listeners.add(listener as (state: string) => void);
    return { remove: () => { listeners.delete(listener as (state: string) => void); } };
  });
  read = jest.fn().mockResolvedValue(doc());
  factory = jest.spyOn(documents, 'createP12Service').mockImplementation((() => ({ detail: read })) as any);
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount()); tree = undefined;
  clearSession(); jest.restoreAllMocks();
  Object.defineProperty(AppState, 'currentState', { value: oldAppState, configurable: true });
  jest.clearAllTimers(); jest.useRealTimers();
});

test('R11 immediately reads the validated owner target and publishes current status, not historical Draft text', async () => {
  await mount();
  expect(read).toHaveBeenCalledTimes(1);
  expect(read).toHaveBeenCalledWith('outbound', first, expect.any(AbortSignal));
  expect(value!.relatedDocument?.number).toBe('PX-CURRENT-10');
  expect(value!.relatedDocument?.status?.label).toBe('Đã ghi sổ');
});
test.each(['warranty_case_code', 'case_code'])('R11 reads the persisted warranty code alias %s from the validated owner detail', async alias => {
  const notification = event();
  const warrantyEvent = { ...notification, subject: { ...notification.subject,
    business_type: 'WARRANTY', read_target: { method: 'GET',
      path: '/api/v1/mini-app/warranty-cases/' + first, query: { warehouse_id: warehouse } } } };
  const source = { ...doc(), type: 'warranty', number: undefined, source: { [alias]: 'BH-OWNER-123' },
    p12: { status: { canonical: 'CHECKING', mini_app: null, readiness: {} } } } as unknown as Document;
  read.mockResolvedValue(source); await mount(warrantyEvent);
  expect(read).toHaveBeenCalledWith('warranty', first, expect.any(AbortSignal));
  expect(value!.relatedDocument?.status?.label).toBe('Đang kiểm tra');
  expect(value!.relatedDocument?.number).toBe('BH-OWNER-123');
});
test('R11 ignores late results for a previous recipient and aborts its GET', async () => {
  let resolveFirst!: (d: Document) => void;
  read.mockImplementationOnce(() => new Promise<Document>(resolve => { resolveFirst = resolve; }))
    .mockResolvedValueOnce(doc(second, 'SCANNING'));
  await mount(); const signal = read.mock.calls[0][2] as AbortSignal;
  await update(event(second, id(101)));
  expect(signal.aborted).toBe(true);
  expect(value!.relatedDocument?.status?.label).toBe('Chờ xử lý trên Web');
  await act(async () => resolveFirst(doc(first)));
  expect(value!.relatedDocument?.number).toBe('PX-CURRENT-11');
});
test('R11 equivalent context objects and mark-read metadata changes do not restart the GET', async () => {
  await mount();
  await update({ ...event(), readAt: '2026-11-24T03:00:00Z' }, { ...context(), user: { ...context().user! } });
  expect(read).toHaveBeenCalledTimes(1);
});
test('R11 a warehouse mismatch or unverified subject cannot make an owner GET', async () => {
  const wrong = { ...event(), subject: { ...event().subject, warehouse_id: id(999) } };
  await mount(wrong);
  expect(factory).not.toHaveBeenCalled(); expect(read).not.toHaveBeenCalled();
  expect(value!.relatedDocument?.phase).toBe('unavailable');
});
test('R11 waits for valid identity context and does not trust notification identity as permission', async () => {
  await act(async () => { tree = Renderer.create(<Harness item={event()} />); });
  expect(read).not.toHaveBeenCalled();
  await update(event(), context());
  expect(read).toHaveBeenCalledTimes(1);
});
test('R11 failures clear status and explicit retry performs a fresh read', async () => {
  read.mockRejectedValueOnce(Error('403')).mockResolvedValueOnce(doc(first, 'SCANNING'));
  await mount(); expect(value!.relatedDocument?.phase).toBe('unavailable');
  expect(value!.relatedDocument?.status).toBeUndefined();
  await act(async () => value!.retryRelatedDocument!());
  expect(read).toHaveBeenCalledTimes(2);
  expect(value!.relatedDocument?.status?.label).toBe('Chờ xử lý trên Web');
});
test('R11 known offline state shows unavailable instead of endless loading and reconnects with a fresh read', async () => {
  mockOnline = false; await mount();
  expect(read).not.toHaveBeenCalled();
  expect(value!.relatedDocument?.phase).toBe('unavailable');
  expect(value!.retryRelatedDocument).toBeUndefined();
  await act(async () => {
    mockOnline = true;
    mockNetworkListeners.forEach(listener => listener({ isConnected: true, isInternetReachable: true, type: 'wifi' }));
  });
  expect(read).toHaveBeenCalledTimes(1);
  expect(value!.relatedDocument?.status?.label).toBe('Đã ghi sổ');
});
test('R11 a missing read permission is rejected by the real owner service before HTTP', async () => {
  factory.mockRestore();
  const get = jest.spyOn(apiClient, 'get').mockRejectedValue(Error('No HTTP allowed'));
  const ctx = context(); ctx.user = { ...ctx.user!, permissions: [] };
  await mount(event(), ctx);
  expect(get).not.toHaveBeenCalled();
  expect(value!.relatedDocument?.phase).toBe('unavailable');
  expect(value!.relatedDocument?.status).toBeUndefined();
});
test('R11 re-opening the same recipient starts a new read without showing its old successful status', async () => {
  let resolve!: (d: Document) => void;
  read.mockResolvedValueOnce(doc()).mockImplementationOnce(() => new Promise<Document>(r => { resolve = r; }));
  await mount(); await update(undefined); await update(event());
  expect(read).toHaveBeenCalledTimes(2);
  expect(value!.relatedDocument?.phase).toBe('loading');
  expect(value!.relatedDocument?.status).toBeUndefined();
  await act(async () => resolve(doc(first, 'SCANNING')));
  expect(value!.relatedDocument?.status?.label).toBe('Chờ xử lý trên Web');
});
test('R11 authentication-family replacement aborts the old read and rejects stale delivery signals', async () => {
  let resolveOld!: (d: Document) => void;
  read.mockImplementationOnce(() => new Promise<Document>(r => { resolveOld = r; }))
    .mockResolvedValueOnce(doc(first, 'SCANNING'));
  await mount(); const oldSignal = read.mock.calls[0][2] as AbortSignal;
  const oldOwner = captureDeliveryOwner();
  await act(async () => {
    setSession({ ...getSession()!, authSessionId: id(200) });
    tree!.update(<Harness item={event()} ctx={context()} />);
  });
  expect(oldSignal.aborted).toBe(true); expect(read).toHaveBeenCalledTimes(2);
  await act(async () => { publishNotificationDataChanged(oldOwner); resolveOld(doc()); });
  expect(read).toHaveBeenCalledTimes(2);
  expect(value!.relatedDocument?.status?.label).toBe('Chờ xử lý trên Web');
});
test('R11 an old retry callback cannot refresh another recipient', async () => {
  read.mockRejectedValueOnce(Error('Unavailable')).mockResolvedValueOnce(doc(second));
  await mount(); const oldRetry = value!.retryRelatedDocument!;
  await update(event(second, id(101)));
  await act(async () => oldRetry());
  expect(read).toHaveBeenCalledTimes(2);
  expect(value!.relatedDocument?.number).toBe('PX-CURRENT-11');
});
test('R11 rejects a returned document from another owner identity', async () => {
  read.mockResolvedValue(doc(second)); await mount();
  expect(value!.relatedDocument?.phase).toBe('unavailable');
  expect(value!.relatedDocument?.number).toBeUndefined();
});
test('R11 stops a background read and revalidates once when the app returns', async () => {
  let resolveOld!: (d: Document) => void;
  read.mockImplementationOnce(() => new Promise<Document>(resolve => { resolveOld = resolve; }))
    .mockResolvedValueOnce(doc(first, 'SCANNING'));
  await mount(); const signal = read.mock.calls[0][2] as AbortSignal;
  await act(async () => { listeners.forEach(listener => listener('background')); });
  expect(signal.aborted).toBe(true);
  await act(async () => { listeners.forEach(listener => listener('active')); });
  expect(read).toHaveBeenCalledTimes(2);
  await act(async () => resolveOld(doc()));
  expect(value!.relatedDocument?.status?.label).toBe('Chờ xử lý trên Web');
});
test('R11 current-owner freshness signals revalidate the selected record', async () => {
  await mount(); read.mockResolvedValue(doc(first, 'SCANNING'));
  await act(async () => { publishNotificationDataChanged(captureDeliveryOwner()); });
  expect(read).toHaveBeenCalledTimes(2);
  expect(value!.relatedDocument?.status?.label).toBe('Chờ xử lý trên Web');
});
test('R11 first-read scheduling keeps one in-flight request even when the read exceeds the interval', async () => {
  let resolve!: (d: Document) => void;
  read.mockImplementationOnce(() => new Promise<Document>(r => { resolve = r; }));
  await mount(); await act(async () => { jest.advanceTimersByTime(12000); });
  expect(read).toHaveBeenCalledTimes(1);
  await act(async () => resolve(doc()));
  await act(async () => { jest.advanceTimersByTime(5000); });
  expect(read).toHaveBeenCalledTimes(2);
});
test('R11 keeps the existing scheduler first-read default for all other callers', async () => {
  const legacy = jest.fn(async () => {});
  function Legacy() { useLiveRefresh(legacy); return null; }
  await act(async () => { tree = Renderer.create(<Legacy />); });
  expect(legacy).not.toHaveBeenCalled();
  await act(async () => { jest.advanceTimersByTime(5000); });
  expect(legacy).toHaveBeenCalledTimes(1);
});
