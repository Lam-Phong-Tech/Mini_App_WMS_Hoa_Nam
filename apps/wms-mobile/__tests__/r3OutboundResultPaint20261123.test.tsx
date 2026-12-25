/** Note K12 native result paint/interaction contracts, not device pixel proof. */
import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {KeyboardAvoidingView, Platform, StyleSheet, View} from 'react-native';
import {AppProviders} from '../src/app/App';
import {P04Action, P04Frame} from '../src/features/inbound/P04Frame';
import {P05CreateNativeFlow} from '../src/features/outbound/P05CreateNativeFlow';
import {P05LinkedNativeFlow} from '../src/features/outbound/P05NativeFlow';
import {createP05CreateOwner} from '../src/features/outbound/p05CreateOwner';
import {createP05NativeOwner} from '../src/features/outbound/p05NativeOwner';
import type {Context, Snapshot} from '../src/features/outbound/linked/types';
import {createMemoryBackend, createStorage} from '../src/storage/storage';
import {HN_UI} from '../src/theme/uiKitV3';
import {Button} from '../src/ui/Button';
import {SafeAreaView} from 'react-native-safe-area-context';
import {BottomNav} from '../src/ui/BottomNav';

let tree: Renderer.ReactTestRenderer | undefined;
const id = (n: number) => `03000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const context: Context = {
  actor_id: id(1), auth_session_id: id(2), active_warehouse_id: id(3),
  warehouse_context: {status: 'READY'},
  available_warehouses: [{warehouse_id: id(3), name: 'Kho fixture', status: 'ACTIVE'}],
  permissions: {read: true, save: true, record: true, cancel: true},
  record: {reconcile_mode: 'P03_LINKED'},
  address_contract: {format: 'TEXT', structured_codes_supported: false},
};
beforeEach(() => {
  jest.useFakeTimers();
  jest.replaceProperty(Platform, 'OS', 'android');
});
afterEach(async () => {
  await act(async () => tree?.unmount());
  tree = undefined;
  jest.clearAllTimers();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

function nearestView(node: Renderer.ReactTestInstance): Renderer.ReactTestInstance {
  let parent = node.parent;
  while (parent && parent.type !== View) parent = parent.parent;
  expect(parent).not.toBeNull();
  return parent!;
}
function action(label: string) {
  const result = tree!.root.findAllByType(Button).find(n => n.props.label === label);
  expect(result).toBeDefined();
  return result!;
}
function host(label: string) {
  return action(label).find(n => typeof n.type === 'string' && typeof n.props.onClick === 'function');
}
async function click(label: string) {
  await act(async () => host(label).props.onClick({nativeEvent: {}, currentTarget: 1, target: 1, stopPropagation: jest.fn()}));
}

test.each(['manual', 'linked'] as const)('%s native sent-result has a white sheet/footer and read-only result actions', async kind => {
  const storage = createStorage(createMemoryBackend());
  const accepted = [{raw: 'R3-OFFLINE', source: 'MANUAL' as const, itemId: id(10), skuId: id(11), sku: 'SKU', quantity: 1 as const}];
  const save = jest.fn(), send = jest.fn(), retrySame = jest.fn(), leave = jest.fn();
  const read = jest.fn(async () => true), onViewDocument = jest.fn(), onHistory = jest.fn(), onExit = jest.fn();
  const common = {initialize: jest.fn(async () => true), save, send, retrySame, leave, isDirty: () => false};
  const manualBase = createP05CreateOwner({storage});
  const manualState = {...manualBase.snapshot(), step: 4 as const, context, accepted,
    documentId: id(4), documentNo: 'PX-R3-FIXTURE', committedAt: '2026-11-23T08:00:00Z', outcome: 'recorded' as const};
  const linkedBase = createP05NativeOwner({storage, onChange: () => {}});
  const linkedState: Snapshot = {...linkedBase.snapshot(), step: 4, context, accepted, recorded: true, outcome: 'recorded',
    sentAt: '2026-11-23T08:00:00Z', document: {documentId: id(4), actorId: id(1), authSessionId: id(2), warehouseId: id(3),
      scanSessionId: id(5), warehouseName: 'Kho fixture', number: 'PX-R3-FIXTURE', recipient: 'Người nhận fixture',
      phone: '', address: '', note: '', planned: 1, group: 'Nhóm fixture'}};
  const manualOwner = {...manualBase, ...common, snapshot: () => manualState, readCurrent: read};
  const linkedOwner = {...linkedBase, ...common, snapshot: () => linkedState, refreshCurrent: read, start: jest.fn(() => true)};
  const original = JSON.stringify(kind === 'manual' ? manualState : linkedState);
  await act(async () => {
    tree = Renderer.create(<AppProviders>{kind === 'manual'
      ? <P05CreateNativeFlow owner={manualOwner} returnDocumentId={id(4)} onSelectTab={jest.fn()} onViewDocument={onViewDocument} onHistory={onHistory} onExit={onExit}/>
      : <P05LinkedNativeFlow owner={linkedOwner} returnDocumentId={id(4)} onSelectTab={jest.fn()} onViewDocument={onViewDocument} onHistory={onHistory} onExit={onExit}/>
    }</AppProviders>);
  });
  const primary = 'Xem phiếu PX-R3-FIXTURE';
  for (const label of [primary, 'Xem lịch sử', 'Về Trang chủ']) await click(label);
  expect(read).not.toHaveBeenCalled();expect(onExit).not.toHaveBeenCalled();
  await act(async () => jest.advanceTimersByTime(349));
  expect(host(primary).props.accessibilityState.disabled).toBe(true);
  await act(async () => jest.advanceTimersByTime(1));
  expect(host(primary).props.accessibilityState.disabled).toBe(false);

  const frame = tree!.root.findByType(P04Frame);
  expect(frame.props.appearance).toBe('outbound-result');
  // The sibling tab bar already reserves the system bottom inset. Applying
  // it to this branded frame as well leaves an extra blue strip above it.
  expect(tree!.root.findAllByType(BottomNav)).toHaveLength(1);
  expect(frame.findByType(SafeAreaView).props.edges).not.toContain('bottom');
  const sheetStyle = StyleSheet.flatten(frame.findByType(KeyboardAvoidingView).props.style);
  const footer = nearestView(action(primary));
  const footerStyle = StyleSheet.flatten(footer.props.style);
  expect(footer.findAllByType(Button).map(n => n.props.label)).toEqual([primary, 'Xem lịch sử', 'Về Trang chủ']);
  const secondaryRow = nearestView(action('Xem lịch sử'));
  expect(nearestView(action('Về Trang chủ'))).toBe(secondaryRow);
  expect(StyleSheet.flatten(secondaryRow.props.style)).toMatchObject({flexDirection: 'row', gap: 8});
  expect(StyleSheet.flatten(host(primary).props.style).backgroundColor).toBe(HN_UI.primary);
  for (const label of ['Xem lịch sử', 'Về Trang chủ']) {
    const paint = StyleSheet.flatten(host(label).props.style);
    expect(paint.backgroundColor).toBe('#FFFFFF');
    expect(paint.borderWidth).toBeGreaterThan(0);
  }
  const noticeText = 'Tồn kho chỉ cập nhật sau khi phiếu được ghi sổ thành công trên Web.';
  const notice = tree!.root.findAll(n => n.props.children === noticeText)[0];
  expect(StyleSheet.flatten(nearestView(notice).props.style).backgroundColor).toBe('#eaf5fa');

  await click(primary);
  expect(read).toHaveBeenCalledTimes(1);expect(onViewDocument.mock.calls).toEqual([[id(4)]]);
  await click('Xem lịch sử');
  expect(read).toHaveBeenCalledTimes(2);expect(onHistory.mock.calls).toEqual([[id(4)]]);
  await click('Về Trang chủ');
  expect(onExit).toHaveBeenCalledTimes(1);
  expect(save).not.toHaveBeenCalled();expect(send).not.toHaveBeenCalled();expect(retrySame).not.toHaveBeenCalled();
  expect(JSON.stringify(kind === 'manual' ? manualState : linkedState)).toBe(original);
  // White sheet gutters plus the footer's own white surface cover the action
  // area without an enclosing blue block. No measured native width is claimed.
  expect({sheet: sheetStyle.backgroundColor, footer: footerStyle.backgroundColor}).toEqual({sheet: '#FFFFFF', footer: '#FFFFFF'});
  expect(sheetStyle.paddingHorizontal).toBe(22);expect(footerStyle.paddingHorizontal).toBe(6);
});

test('a standalone result without a sibling tab bar still protects the bottom safe area', async () => {
  await act(async () => {
    tree = Renderer.create(<AppProviders><P04Frame title="Đã gửi phiếu" appearance="outbound-result"
      footer={<P04Action label="Ordinary action" onPress={() => {}}/>}><View/></P04Frame></AppProviders>);
  });
  expect(tree!.root.findAllByType(BottomNav)).toHaveLength(0);
  expect(tree!.root.findByType(P04Frame).findByType(SafeAreaView).props.edges).toContain('bottom');
});

test.each([
  {os: 'android', title: 'Nhập kho', appearance: 'business'},
  {os: 'android', title: 'Xuất kho', appearance: 'business'},
  {os: 'android', title: 'Đã gửi phiếu', appearance: 'business'},
  {os: 'web', title: 'Đã gửi phiếu', appearance: 'outbound-result'},
] as const)('$os $title/$appearance keeps its pre-existing business/footer canvas', async ({os, title, appearance}) => {
  jest.replaceProperty(Platform, 'OS', os);
  await act(async () => {
    tree = Renderer.create(<AppProviders><P04Frame title={title} appearance={appearance}
      footer={<P04Action label="Ordinary action" onPress={() => {}}/>}><View/></P04Frame></AppProviders>);
  });
  const frame = tree!.root.findByType(P04Frame);
  expect(StyleSheet.flatten(frame.findByType(KeyboardAvoidingView).props.style).backgroundColor).toBe(HN_UI.canvas);
  expect(StyleSheet.flatten(nearestView(action('Ordinary action')).props.style).backgroundColor).toBe(HN_UI.canvas);
});
