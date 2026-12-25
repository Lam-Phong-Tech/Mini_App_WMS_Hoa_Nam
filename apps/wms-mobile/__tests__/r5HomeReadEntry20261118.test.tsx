import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {AppProviders} from '../src/app/App';
import {HomeScreen} from '../src/features/home/HomeScreen';
import {HOME_CAPABILITIES} from '../src/services/wms/home';
import {clearSession, setSession} from '../src/auth/session';
import {createMemoryBackend, createStorage, setAppStorageForTesting} from '../src/storage/storage';
import {context, deferred, id} from './fixtures/p09Mock';

let tree: Renderer.ReactTestRenderer;
const open = jest.fn(); const write = jest.fn();
function deps(c = context()) {
  c.user = {...c.user!, warehouse_scope_ids:[id(3)], permissions:[...c.user!.permissions!, 'warehouse.view']};
  return {readSession: () => c.session, capabilities: {...HOME_CAPABILITIES, stockSummary: true},
    fetchUser: async () => c.user!, fetchWarehouse: async () => ({id: id(3), status: 'ACTIVE', name: 'TEST warehouse'}),
    fetchUnread: async () => 0, fetchShift: async () => null,
    fetchRecentDocuments: async () => [], fetchStockSummary: async () => ({warehouseId: id(3), authorizationScope: 'GLOBAL' as const, warranty: {open: 0, ownershipComplete: false}, inbound: {pending: 0, posted: 0}, outbound: {pending: 0, posted: 0}})};
}
const entry = () => tree.root.findAll(n => n.props.accessibilityRole === 'button' && n.props.accessibilityLabel === 'Phiếu linh kiện cần đối chiếu' && typeof n.props.onPress === 'function')[0];
const warrantyTask = () => tree.root.findAll(n => n.props.accessibilityRole === 'button' && n.props.accessibilityLabel === 'Bảo hành. Tiếp nhận và sửa chữa' && typeof n.props.onPress === 'function')[0];
async function mount(d = deps()) {await act(async () => {tree = Renderer.create(<AppProviders><HomeScreen deps={d} onOpenComponentResume={open} onSelectTask={write} /></AppProviders>);});}
beforeEach(() => {jest.clearAllMocks(); setAppStorageForTesting(createStorage(createMemoryBackend())); setSession(context().session!);});
afterEach(async () => {if(tree) await act(async () => tree.unmount()); clearSession();});
test('verified ready Home leaves compatibility resume callback unused and keeps its existing warranty task', async () => {
  await mount(); expect(entry()).toBeUndefined();
  expect(warrantyTask().props.disabled).toBe(false);
  expect(open).not.toHaveBeenCalled(); expect(write).not.toHaveBeenCalled();
});
test.each(['rights','warehouse','owner'] as const)('the existing task callback stays guarded after %s invalidation with no extra resume entry', async mode => {
  await mount(); expect(entry()).toBeUndefined(); const old = warrantyTask().props.onPress;
  const c = context(); if(mode === 'rights') c.user = {...c.user!, permissions:['warranty.view']};
  if(mode === 'warehouse') c.user = {...c.user!, warehouse_context: {status: 'REQUIRED'}};
  if(mode === 'owner') await act(async () => setSession({...c.session!, authSessionId: id(88)}));
  await act(async () => tree.update(<AppProviders><HomeScreen deps={deps(c)} onOpenComponentResume={open} /></AppProviders>));
  await act(async () => old()); expect(entry()).toBeUndefined();
  expect(open).not.toHaveBeenCalled(); expect(write).not.toHaveBeenCalled();
});
test('busy cold reads and unverified warehouse never expose an enabled read entry', async () => {
  const gate = deferred<any>(); const d = {...deps(), fetchUser: () => gate.promise};
  await mount(d); expect(!entry() || entry().props.disabled).toBe(true);
  await act(async () => gate.resolve({...context().user!, warehouse_context: {status: 'REQUIRED'}}));
  expect(!entry() || entry().props.disabled).toBe(true); expect(open).not.toHaveBeenCalled();
});
test('Bàn giao mở được khi có quyền xem phiếu xuất và bị khóa khi không có quyền', async () => {
  const tile = () => tree.root.findAll(n => n.props.accessibilityLabel === 'Bàn giao. Giao cho vận chuyển' && typeof n.props.onPress === 'function')[0];
  const c = context(); c.user = {...c.user!, permissions: ['outbound.view']};
  await mount(deps(c)); expect(tile().props.disabled).toBe(false);
  await act(async () => tile().props.onPress()); expect(write).toHaveBeenCalledWith('transport');
  await act(async () => tree.unmount()); write.mockClear();
  c.user = {...c.user!, permissions: ['warranty.view']};
  await mount(deps(c)); expect(tile().props.disabled).toBe(true);
});
