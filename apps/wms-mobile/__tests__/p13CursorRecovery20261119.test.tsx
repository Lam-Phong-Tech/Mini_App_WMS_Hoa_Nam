jest.mock('../src/services/wms/notifications', () => ({
  ...jest.requireActual('../src/services/wms/notifications'),
  fetchNotifications: jest.fn(), fetchNotification: jest.fn(),
  fetchUnreadNotificationCount: jest.fn(), markNotificationRead: jest.fn(),
  reconcileNotificationRead: jest.fn(),
}));
import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {AppProviders} from '../src/app/App';
import {Button} from '../src/ui/Button';
import {P13NotificationsScreen, type P13Retained} from '../src/features/notifications/P13NotificationsScreen';
import {P13NotificationRow, P13NotificationFilters} from '../src/features/notifications/P13NotificationPresentation';
import {P13NotificationFrame} from '../src/features/notifications/P13NotificationFrame';
import * as api from '../src/services/wms/notifications';
import {AppError} from '../src/errors/AppError';
import {captureSessionScope, clearSession, setSession} from '../src/auth/session';
import {createStorage, createMemoryBackend, setAppStorageForTesting} from '../src/storage/storage';
const NOW = Date.UTC(2026, 10, 19, 1);
const id = (n:number) => '13700000-0000-4000-8000-'+String(n).padStart(12,'0');
const row = (n:number) => ({id:id(n),title:'Recipient '+n,message:null,severity:null,read:false,readAt:null,createdAt:null,type:null,subject:null});
const rows = (n:number) => Array.from({length:10},(_,i)=>row(n+i));
const page = (n:number, extra:Record<string,unknown>={}) => ({items:rows(n),total:100,hasMore:true,nextCursor:'cursor-'+n,perPage:10,...extra});
const expired = () => new AppError({kind:'http',status:410,code:'NOTIFICATION_CURSOR_EXPIRED',message:'Cursor đã hết hạn; tải lại danh sách.'});
const network = () => new AppError({kind:'network',message:'Offline read'});
let tree:Renderer.ReactTestRenderer|undefined;
let clock:jest.SpyInstance;
const visible = () => tree!.root.findAllByType(P13NotificationRow).map(n=>n.props.item.id);
const text = () => JSON.stringify(tree!.toJSON());
const retained = (extra:Record<string,unknown>={}) => {
  const s=captureSessionScope();
  return {current:{scope:JSON.stringify([s.userId,s.authSessionId,s.warehouseId,s.generation]),unread:false,
    items:rows(1),page:page(1,{cursorExpiresAtMs:NOW-1}),scroll:520,count:15,...extra}} as unknown as P13Retained;
};
const mount = async (saved?:P13Retained) => {await act(async()=>{tree=Renderer.create(<AppProviders><P13NotificationsScreen onBack={()=>{}} onOpenDocument={()=>{}} retained={saved}/></AppProviders>);});};
const press = async (label:string) => {await act(async()=>{
  const b=tree!.root.findAllByType(Button).find(n=>n.props.label===label);
  if(!b)throw Error('Missing observed button '+label);
  await b.props.onPress();
});};
beforeEach(()=>{
  jest.clearAllMocks();
  [api.fetchNotifications,api.fetchNotification,api.fetchUnreadNotificationCount,api.markNotificationRead,api.reconcileNotificationRead].forEach(x=>(x as jest.Mock).mockReset());
  clock=jest.spyOn(Date,'now').mockReturnValue(NOW);
  setAppStorageForTesting(createStorage(createMemoryBackend()));clearSession();
  setSession({accessToken:'test-only',userId:id(90),authSessionId:id(91),activeWarehouseId:id(92)});
  (api.fetchNotifications as jest.Mock).mockResolvedValue(page(1));
  (api.fetchUnreadNotificationCount as jest.Mock).mockResolvedValue(15);
});
afterEach(async()=>{if(tree)await act(async()=>tree!.unmount());tree=undefined;clearSession();clock.mockRestore();});

test('expired server deadline renews by start, never sends the expired token or appends an old prefix',async()=>{
  (api.fetchNotifications as jest.Mock).mockResolvedValueOnce(page(1,{cursorExpiresAtMs:NOW+1000})).mockResolvedValueOnce(page(50,{cursorExpiresAtMs:NOW+901000}));
  await mount();clock.mockReturnValue(NOW+1001);
  await press('Hiển thị thêm 10 thông báo');
  expect(api.fetchNotifications).toHaveBeenLastCalledWith({cursor:'start',perPage:10,unread:true});
  expect(visible()).toEqual(rows(50).map(x=>x.id));
  expect(api.markNotificationRead).not.toHaveBeenCalled();
  expect(text()).not.toContain('Cursor đã hết hạn');
});

test('an expired retained list refreshes the same all-filter on mount',async()=>{
  (api.fetchNotifications as jest.Mock).mockResolvedValue(page(50,{cursorExpiresAtMs:NOW+900000}));
  await mount(retained());
  expect(api.fetchNotifications).toHaveBeenCalledTimes(1);
  expect(api.fetchNotifications).toHaveBeenCalledWith({cursor:'start',perPage:10,unread:false});
  expect(visible()).toEqual(rows(50).map(x=>x.id));
  expect(tree!.root.findByType(P13NotificationFilters).props.unread).toBe(false);
});

test('legacy deadline-absent cursor410 performs exactly one current-filter restart',async()=>{
  (api.fetchNotifications as jest.Mock).mockResolvedValueOnce(page(1)).mockRejectedValueOnce(expired()).mockResolvedValueOnce(page(50));
  await mount();await press('Hiển thị thêm 10 thông báo');
  expect((api.fetchNotifications as jest.Mock).mock.calls.map(x=>x[0].cursor)).toEqual(['start','cursor-1','start']);
  expect(visible()).toEqual(rows(50).map(x=>x.id));
  expect(text()).not.toContain('Cursor đã hết hạn');
});

test('a failed replacement keeps the old rows, requires restart, and never loops or writes',async()=>{
  (api.fetchNotifications as jest.Mock).mockResolvedValueOnce(page(1)).mockRejectedValueOnce(expired()).mockRejectedValueOnce(network());
  await mount();await press('Hiển thị thêm 10 thông báo');
  expect(api.fetchNotifications).toHaveBeenCalledTimes(3);
  expect(visible()).toEqual(rows(1).map(x=>x.id));
  expect(text()).toContain('Đọc lại từ đầu, giữ bộ lọc');
  expect(api.markNotificationRead).not.toHaveBeenCalled();
});

test('a second410 ends the automatic recovery rather than beginning a second chain',async()=>{
  (api.fetchNotifications as jest.Mock).mockResolvedValueOnce(page(1)).mockRejectedValueOnce(expired()).mockRejectedValueOnce(expired());
  await mount();await press('Hiển thị thêm 10 thông báo');
  expect(api.fetchNotifications).toHaveBeenCalledTimes(3);
  expect(visible()).toEqual(rows(1).map(x=>x.id));
  expect(text()).toContain('Đọc lại từ đầu, giữ bộ lọc');
});

test('permission denial never causes an automatic restart and removes protected rows',async()=>{
  (api.fetchNotifications as jest.Mock).mockResolvedValueOnce(page(1)).mockRejectedValueOnce(new AppError({kind:'http',status:403,code:'FORBIDDEN',message:'Denied'}));
  await mount();await press('Hiển thị thêm 10 thông báo');
  expect(api.fetchNotifications).toHaveBeenCalledTimes(2);expect(visible()).toEqual([]);
});

test('a pending mark-read identity survives expired-list renewal without PATCH replay',async()=>{
  (api.fetchNotifications as jest.Mock).mockResolvedValue(page(50));
  await mount(retained({unknownId:id(777)}));
  expect(api.fetchNotifications).toHaveBeenCalledTimes(1);
  expect(text()).toContain(id(777));
  expect(api.markNotificationRead).not.toHaveBeenCalled();
  expect(api.reconcileNotificationRead).not.toHaveBeenCalled();
});

test('a normal unexpired page continues by exact token and deduplicates recipient IDs',async()=>{
  (api.fetchNotifications as jest.Mock).mockResolvedValueOnce(page(1,{cursorExpiresAtMs:NOW+900000})).mockResolvedValueOnce({...page(10),items:rows(10),total:19,hasMore:false,nextCursor:null});
  await mount();await press('Hiển thị thêm 10 thông báo');
  expect(api.fetchNotifications).toHaveBeenLastCalledWith({cursor:'cursor-1',perPage:10,unread:true});
  expect(visible()).toHaveLength(19);
  expect(new Set(visible()).size).toBe(19);
});

test('expired retained detail stays open until Back, then the list renews without marking read',async()=>{
  (api.fetchNotifications as jest.Mock).mockResolvedValue(page(50));
  await mount(retained({selected:row(1)}));
  expect(api.fetchNotifications).not.toHaveBeenCalled();
  await act(async()=>{tree!.root.findByType(P13NotificationFrame).props.onBack();});
  expect(api.fetchNotifications).toHaveBeenCalledTimes(1);
  expect(visible()).toEqual(rows(50).map(x=>x.id));
  expect(api.markNotificationRead).not.toHaveBeenCalled();
});

test('a failed manual refresh preserves the loaded list and its retained scroll',async()=>{
  const saved:P13Retained={};
  (api.fetchNotifications as jest.Mock).mockResolvedValueOnce(page(1)).mockRejectedValueOnce(network());
  await mount(saved);
  await act(async()=>{tree!.root.findByType(P13NotificationFrame).props.onScrollPositionChange(520);});
  const key=tree!.root.findByType(P13NotificationFrame).props.restoreKey;
  await press('Tải lại thông báo');
  expect(visible()).toEqual(rows(1).map(x=>x.id));
  expect(tree!.root.findByType(P13NotificationFrame).props.restoreKey).toBe(key);
  await act(async()=>{tree!.unmount();});tree=undefined;
  expect(saved.current?.scroll).toBe(520);
});

test('an old-owner410 cannot restart or overwrite the new-owner feed',async()=>{
  let rejectOld!:(cause:unknown)=>void;
  const old=new Promise<never>((_resolve,reject)=>{rejectOld=reject;});
  (api.fetchNotifications as jest.Mock).mockResolvedValueOnce(page(1)).mockImplementationOnce(()=>old).mockResolvedValue(page(70));
  await mount();
  const button=tree!.root.findAllByType(Button).find(n=>n.props.label==='Hiển thị thêm 10 thông báo')!;
  let pending!:Promise<void>;
  await act(async()=>{pending=button.props.onPress();});
  await act(async()=>{setSession({accessToken:'new-test-owner',userId:id(190),authSessionId:id(191),activeWarehouseId:id(192)});});
  const before=(api.fetchNotifications as jest.Mock).mock.calls.length;
  expect(visible()).toEqual(rows(70).map(x=>x.id));
  await act(async()=>{rejectOld(expired());await pending;});
  expect(api.fetchNotifications).toHaveBeenCalledTimes(before);
  expect(visible()).toEqual(rows(70).map(x=>x.id));
  expect(api.markNotificationRead).not.toHaveBeenCalled();
});
