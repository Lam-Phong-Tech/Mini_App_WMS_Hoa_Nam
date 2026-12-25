jest.mock('../src/services/wms/notifications', () => ({
  ...jest.requireActual('../src/services/wms/notifications'),
  fetchNotifications: jest.fn(), fetchNotification: jest.fn(),
  fetchUnreadNotificationCount: jest.fn(), markNotificationRead: jest.fn(),
  reconcileNotificationRead: jest.fn(),
}));
import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {AppProviders} from '../src/app/App';
import {P13NotificationsScreen} from '../src/features/notifications/P13NotificationsScreen';
import {Button} from '../src/ui/Button';
import * as api from '../src/services/wms/notifications';
import {clearSession, setSession} from '../src/auth/session';
import {createMemoryBackend, createStorage, setAppStorageForTesting} from '../src/storage/storage';
import {context, deferred, id} from './fixtures/p09Mock';
import {AppError} from '../src/errors/AppError';

let tree: Renderer.ReactTestRenderer;
const open = jest.fn();
const document = jest.fn();
const ctx = () => context();
const props = (c = ctx()) => ({queueContext: c, onOpenQueue: open, onOpenDocument: document, onBack: () => {}});
const action = () => tree.root.findAllByType(Button).find(n => n.props.label === 'Các phiếu chờ Web');
async function mount(c = ctx()) {
  await act(async () => {tree = Renderer.create(<AppProviders><P13NotificationsScreen {...props(c)} /></AppProviders>);});
}
beforeEach(() => {
  jest.clearAllMocks();
  (api.fetchNotifications as jest.Mock).mockReset().mockResolvedValue({items: [], total: 0, hasMore: false, nextCursor: null, perPage: 10});
  (api.fetchUnreadNotificationCount as jest.Mock).mockReset().mockResolvedValue(0);
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  setSession(context().session!);
});
afterEach(async () => {if (tree) await act(async () => tree.unmount()); clearSession();});

test('opens the real queue from an empty authorized notification list without reading or marking one notification', async () => {
  await mount();
  expect(action()).toBeDefined();
  await act(async () => action()!.props.onPress());
  expect(open).toHaveBeenCalledTimes(1);
  expect(document).not.toHaveBeenCalled();
  expect(api.fetchNotification).not.toHaveBeenCalled();
  expect(api.markNotificationRead).not.toHaveBeenCalled();
  expect(api.reconcileNotificationRead).not.toHaveBeenCalled();
});

test('old list callback cannot open after a denied reload or while a read is in flight', async () => {
  await mount();
  const old = action()!.props.onPress;
  const pending = deferred<any>();
  (api.fetchNotifications as jest.Mock).mockReturnValueOnce(pending.promise);
  const retry = tree.root.findAllByType(Button).find(n => n.props.label === 'Tải lại thông báo')!;
  let work: any;
  await act(async () => {work = retry.props.onPress();});
  await act(async () => old());
  expect(open).not.toHaveBeenCalled();
  await act(async () => {pending.reject(new AppError({kind: 'http', status: 403, message: 'Denied'})); await work;});
  await act(async () => old());
  expect(open).not.toHaveBeenCalled();
  expect(!action() || action()!.props.disabled).toBe(true);
});

test.each(['rights', 'warehouse', 'session'] as const)('blocks a retained queue callback after %s changes', async mode => {
  await mount();
  const old = action()!.props.onPress;
  const c = ctx();
  if (mode === 'rights') c.user = {...c.user!, permissions: []};
  if (mode === 'warehouse') c.user = {...c.user!, warehouse_context: {status: 'REQUIRED'}};
  if (mode === 'session') await act(async () => setSession({...c.session!, authSessionId: id(99)}));
  await act(async () => tree.update(<AppProviders><P13NotificationsScreen {...props(c)} /></AppProviders>));
  await act(async () => old());
  expect(open).not.toHaveBeenCalled();
});

test('unresolved mark-read result blocks the new list entry after returning from notification detail', async () => {
  const item = {id:id(65), title:'Offline unread notification', read:false, subject:null};
  (api.fetchNotifications as jest.Mock).mockResolvedValue({items:[item],total:1,hasMore:false,nextCursor:null,perPage:10});
  (api.fetchNotification as jest.Mock).mockResolvedValue(item);
  (api.markNotificationRead as jest.Mock).mockRejectedValue(new AppError({kind:'timeout',message:'Unknown read result'}));
  await mount();
  const old=action()!.props.onPress;
  const row=tree.root.findAll(n=>n.props.accessibilityRole==='button'&&n.props.accessibilityLabel===item.title&&typeof n.props.onPress==='function')[0];
  await act(async()=>row.props.onPress());
  const {P13NotificationFrame}=require('../src/features/notifications/P13NotificationFrame');
  await act(async()=>tree.root.findByType(P13NotificationFrame).props.onBack());
  expect(action()!.props.disabled).toBe(true);
  await act(async()=>{old();action()!.props.onPress();});
  expect(open).not.toHaveBeenCalled(); expect(document).not.toHaveBeenCalled();
});
