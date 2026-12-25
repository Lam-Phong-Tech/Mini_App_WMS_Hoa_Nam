import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {Dimensions, Keyboard, Modal, ScrollView, StyleSheet, Text as NativeText} from 'react-native';
import {AppProviders} from '../src/app/App';
import {InboundCreateScreen, type InboundCreateScreenProps} from '../src/features/inbound/InboundCreateScreen';
import {initialInboundDraft} from '../src/features/inbound/inboundDraft';
import type {P04Supplier} from '../src/features/inbound/p04Directory';
import {clearSession, setSession} from '../src/auth/session';
import {ScannerTextInput} from '../src/ui/ScannerTextInput';
import {P04Frame} from '../src/features/inbound/P04Frame';

const warehouse = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const otherWarehouse = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const supplier = (n: number, name = `Công ty fixture ${n}`): P04Supplier => ({
  id: `dddddddd-dddd-4ddd-8ddd-${String(n).padStart(12, '0')}`,
  name, code: `NCC-${500+n}`, display_name: `NCC-${500+n} - ${name}`,
  status: 'ACTIVE', version: 3, updated_at: '2026-11-07T00:00:00Z',
});
const first = supplier(1, 'Công ty Ánh Đường fixture');
const second = supplier(2, 'Công ty Bình Minh fixture');
const trees: Renderer.ReactTestRenderer[] = [];
beforeEach(() => {jest.useFakeTimers();});
afterEach(async () => {
  for (const tree of trees.splice(0)) await act(async () => tree.unmount());
  clearSession();
  jest.useRealTimers();
});
async function flush() {await act(async () => {jest.advanceTimersByTime(300); await Promise.resolve();});}
async function mount(overrides: Partial<InboundCreateScreenProps> = {}, initialAnchorY = 420) {
  const onChange = jest.fn();
  const loader = jest.fn(async () => ({items: [first, second], total: 2}));
  let props: InboundCreateScreenProps = {
    draft: {...initialInboundDraft, name: 'Synthetic local draft', warehouseId: warehouse, warehouseName: 'Synthetic warehouse', inboundCategory: 'PRODUCT', note: 'Keep this note'},
    warehouses: {phase: 'ready', warehouses: [], reload: () => {}},
    supplierLoader: loader, onChange, onContinue: jest.fn(), ...overrides,
  };
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {tree = Renderer.create(<AppProviders><InboundCreateScreen {...props}/></AppProviders>);});
  trees.push(tree);
  const button = (label: string) => tree.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function')[0];
  const anchor = tree.root.findAll(n => n.props.testID === 'P04.supplier.anchor' && n.instance?.measureInWindow)[0];
  // Only the native geometry is supplied; all UI/data/gesture behavior is real.
  let anchorY = initialAnchorY, scrollY = 0;
  if (anchor) anchor.instance.measureInWindow = (cb: (...args: number[]) => void) => cb(16, anchorY, 379, 48);
  const body = tree.root.findByType(P04Frame).findAllByType(ScrollView)[0];
  body.instance.measureInWindow = (cb: (...args: number[]) => void) => cb(16, 120, 379, 700);
  const scrollTo = jest.fn();
  body.instance.scrollTo = scrollTo;
  const settleScroll = async () => {
    await act(async () => body.props.onContentSizeChange(379, 1500));
    const request = scrollTo.mock.calls.at(-1)?.[0];
    if (request) await act(async () => {
      anchorY -= request.y - scrollY; scrollY = request.y;
      body.props.onScroll({nativeEvent: {contentOffset: {y: scrollY}}});
    });
  };
  const open = async () => {
    await act(async () => tree.root.findAll(n => typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Nhà cung cấp: ') && typeof n.props.onPress === 'function')[0].props.onPress());
    await flush();
  };
  const update = async (next: Partial<InboundCreateScreenProps>) => {
    props = {...props, ...next};
    await act(async () => tree.update(<AppProviders><InboundCreateScreen {...props}/></AppProviders>));
  };
  return {tree, loader, onChange, open, button, update, settleScroll, scrollTo, get props() {return props;}};
}
const node = (tree: Renderer.ReactTestRenderer, testID: string) => tree.root.findAll(n => n.props.testID === testID)[0];
const hasText = (tree: Renderer.ReactTestRenderer, value: string) => tree.root.findAll(n => n.props.children === value).length > 0;

test('supplier popup is measured outside form flow with bounded internal scrolling and real count/code', async () => {
  const f = await mount();
  await f.open();
  const popup = node(f.tree, 'P04.supplier.popup');
  expect(popup).toBeDefined();
  const layout = StyleSheet.flatten(popup.props.style);
  expect(layout).toMatchObject({position: 'absolute', left: 16, width: 379});
  expect(layout.top).toBeGreaterThanOrEqual(420 + 48 + 6);
  expect(layout.height).toBeGreaterThan(150);
  expect(layout.height).toBeLessThanOrEqual(320);
  expect(f.tree.root.findAllByType(Modal).some(n => n.props.visible)).toBe(true);
  expect(hasText(f.tree, '2 nhà cung cấp')).toBe(true);
  expect(hasText(f.tree, first.name)).toBe(true);
  expect(hasText(f.tree, first.code!)).toBe(true);
  const list = node(f.tree, 'P04.supplier.list');
  expect(list.type).toBe(ScrollView);
  expect(list.props.nestedScrollEnabled).toBe(true);
  expect(list.props.keyboardShouldPersistTaps).toBe('handled');
  expect(list.props.scrollEventThrottle).toBe(16);
  expect(hasText(f.tree, 'Keep this note')).toBe(false); // note remains an input, never a display label
  expect(f.tree.root.findAllByType(ScannerTextInput).find(n => n.props.accessibilityLabel === 'Ghi chú')?.props.value).toBe('Keep this note');
});

test('supplier search placeholder has a readable explicit color', async () => {
  const f = await mount();
  await f.open();
  const search = f.tree.root.findAllByType(ScannerTextInput).find(n => n.props.accessibilityLabel === 'Tìm nhà cung cấp')!;
  expect(search.props.placeholderTextColor).toBe('#58768e');
});

test('near-bottom trigger scrolls upward and waits for scroll acknowledgment before showing the popup below', async () => {
  const f = await mount({}, 700);
  await f.open();
  expect(node(f.tree, 'P04.supplier.popup')).toBeUndefined();
  await f.settleScroll();
  expect(f.scrollTo).toHaveBeenCalledWith({y: 240, animated: false});
  const layout = StyleSheet.flatten(node(f.tree, 'P04.supplier.popup').props.style);
  expect(layout.top).toBe(514);
  expect(layout.top + layout.height).toBeLessThanOrEqual(820);
});

test('selected supplier trigger keeps the real name and business code visible', async () => {
  const f = await mount({draft: {...initialInboundDraft, warehouseId: warehouse, supplierId: first.id, supplierName: first.name, supplierCode: first.code!}});
  const selected = `${first.name}\n${first.code}`;
  const trigger = f.button(`Nhà cung cấp: ${selected}`);
  expect(trigger).toBeDefined();
  expect(trigger.findAllByType(NativeText).map(node => node.props.children)).toContain(selected);
  await f.open();
  expect(hasText(f.tree, first.code!)).toBe(true);
});

test('choosing emits one raw name/id/code change, preserves unrelated fields, and closes even on duplicate press', async () => {
  const f = await mount();
  await f.open();
  const option = f.button(`Chọn ${first.display_name}`);
  expect(option).toBeDefined();
  await act(async () => {option.props.onPress(); option.props.onPress();});
  expect(f.onChange.mock.calls).toEqual([[{...f.props.draft, supplierId: first.id, supplierName: first.name, supplierCode: first.code}]]);
  expect(node(f.tree, 'P04.supplier.popup')).toBeUndefined();
});

test('local accent-insensitive name/code search covers the complete paged catalog and keeps honest counts', async () => {
  const rows = Array.from({length: 20}, (_, n) => supplier(n+10));
  const last = supplier(99, 'Công ty Đất Việt fixture');
  const loader = jest.fn(async (_w: string, _q: string, page?: number) => ({items: page === 1 ? rows : [last], total: 21}));
  const f = await mount({supplierLoader: loader});
  await f.open();
  expect(loader.mock.calls.map(c => c.slice(0, 3))).toEqual([[warehouse, '', 1], [warehouse, '', 2]]);
  expect(hasText(f.tree, '21 nhà cung cấp')).toBe(true);
  const search = f.tree.root.findAllByType(ScannerTextInput).find(n => n.props.accessibilityLabel === 'Tìm nhà cung cấp')!;
  await act(async () => search.props.onChangeText('dat viet'));
  expect(f.button(`Chọn ${last.display_name}`)).toBeDefined();
  expect(hasText(f.tree, '1/21 nhà cung cấp')).toBe(true);
  expect(f.button(`Chọn ${rows[0].display_name}`)).toBeUndefined();
  await act(async () => search.props.onChangeText(last.code!.toLowerCase()));
  expect(f.button(`Chọn ${last.display_name}`)).toBeDefined();
  expect(loader).toHaveBeenCalledTimes(2);
});

test('row press/hover and selected state are visible and scroll indicator follows actual scroll position', async () => {
  const f = await mount({draft: {...initialInboundDraft, warehouseId: warehouse, supplierId: first.id, supplierName: first.name, supplierCode: first.code!}});
  await f.open();
  const selected = f.button(`Chọn ${first.display_name}`);
  const other = f.button(`Chọn ${second.display_name}`);
  expect(selected.props.accessibilityState.checked).toBe(true);
  expect(other.props.accessibilityState.checked).toBe(false);
  const normal = StyleSheet.flatten(other.props.style({pressed: false}));
  const pressed = StyleSheet.flatten(other.props.style({pressed: true}));
  expect(pressed.backgroundColor).not.toBe(normal.backgroundColor);
  await act(async () => other.props.onHoverIn());
  expect(StyleSheet.flatten(f.button(`Chọn ${second.display_name}`).props.style({pressed: false})).backgroundColor).not.toBe(normal.backgroundColor);
  await act(async () => {
    const list = node(f.tree, 'P04.supplier.list');
    list.props.onLayout({nativeEvent: {layout: {height: 150, width: 379}}});
    list.props.onContentSizeChange(379, 600);
  });
  const before = StyleSheet.flatten(node(f.tree, 'P04.supplier.scroll-thumb').props.style);
  await act(async () => node(f.tree, 'P04.supplier.list').props.onScroll({nativeEvent: {contentOffset: {y: 225}, contentSize: {height: 600}, layoutMeasurement: {height: 150}}}));
  const after = StyleSheet.flatten(node(f.tree, 'P04.supplier.scroll-thumb').props.style);
  expect(after.top).toBeGreaterThan(before.top);
  expect(after.top).toBeCloseTo((150 - after.height) / 2);
});

test.each(['changed total', 'short page', 'over limit'] as const)('incomplete catalog (%s) shows an honest retry state and no options', async scenario => {
  const loader = jest.fn(async (_w: string, _q: string, page?: number) => {
    if (scenario === 'over limit') return {items: [first], total: 2001};
    if (scenario === 'short page') return {items: [first], total: 21};
    return {items: page === 1 ? Array.from({length: 20}, (_, n) => supplier(n+10)) : [first], total: page === 1 ? 21 : 22};
  });
  const f = await mount({supplierLoader: loader});
  await f.open();
  expect(f.button('Tải lại nhà cung cấp')).toBeDefined();
  expect(f.button(`Chọn ${first.display_name}`)).toBeUndefined();
  expect(hasText(f.tree, '21 nhà cung cấp')).toBe(false);
});

test('empty, missing-code, and retry states do not invent supplier codes or retain old options', async () => {
  const noCode = {...first, code: null, display_name: first.name};
  const loader = jest.fn().mockRejectedValueOnce(new Error('Synthetic load failure')).mockResolvedValueOnce({items: [noCode], total: 1}).mockResolvedValueOnce({items: [], total: 0});
  const f = await mount({supplierLoader: loader});
  await f.open();
  expect(f.button(`Chọn ${first.display_name}`)).toBeUndefined();
  await act(async () => f.button('Tải lại nhà cung cấp').props.onPress());
  await flush();
  expect(hasText(f.tree, 'Chưa được cấp mã')).toBe(true);
  expect(f.button(`Chọn ${noCode.display_name}`)).toBeDefined();
  await act(async () => f.button('Đóng lựa chọn nhà cung cấp').props.onPress());
  await f.open();
  expect(hasText(f.tree, '0 nhà cung cấp')).toBe(true);
  expect(f.button(`Chọn ${noCode.display_name}`)).toBeUndefined();
});

test.each(['warehouse', 'disabled', 'actor'] as const)('late response after %s change cannot show old options or accept old selections', async scenario => {
  setSession({accessToken: 'fixture-only', userId: 'actor-one', authSessionId: 'session-one', activeWarehouseId: warehouse});
  let resolve!: (value: {items: P04Supplier[]; total: number}) => void;
  const loader = jest.fn((_w: string, _q: string, _page?: number, _signal?: AbortSignal) => new Promise<{items: P04Supplier[]; total: number}>(r => {resolve = r;}));
  const f = await mount({supplierLoader: loader});
  await f.open();
  const signal = loader.mock.calls[0][3] as AbortSignal;
  if (scenario === 'warehouse') await f.update({draft: {...f.props.draft, warehouseId: otherWarehouse}});
  if (scenario === 'disabled') await f.update({locked: true});
  if (scenario === 'actor') await act(async () => setSession({accessToken: 'fixture-only-2', userId: 'actor-two', authSessionId: 'session-two', activeWarehouseId: warehouse}));
  await act(async () => resolve({items: [first], total: 1}));
  expect(signal.aborted).toBe(true);
  expect(node(f.tree, 'P04.supplier.popup')).toBeUndefined();
  expect(f.button(`Chọn ${first.display_name}`)).toBeUndefined();
  expect(f.onChange).not.toHaveBeenCalled();
});

test('keyboard reduces the popup bounds without moving other form fields', async () => {
  const callbacks = new Map<string, ((event: any) => void)[]>();
  const original = Keyboard.addListener;
  const subscription = jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, callback: any) => {
    callbacks.set(name, [...(callbacks.get(name) ?? []), callback]);
    return original.call(Keyboard, name as any, callback);
  }) as typeof Keyboard.addListener);
  try {
    const f = await mount();
    await f.open();
    const searchBefore = f.tree.root.findAllByType(ScannerTextInput).find(n => n.props.accessibilityLabel === 'Tìm nhà cung cấp');
    await act(async () => callbacks.get('keyboardDidShow')?.forEach(callback => callback({endCoordinates: {screenY: 400, height: 400}})));
    expect(f.tree.root.findAllByType(ScannerTextInput).find(n => n.props.accessibilityLabel === 'Tìm nhà cung cấp')).toBe(searchBefore);
    await f.settleScroll();
    expect(f.tree.root.findAllByType(ScannerTextInput).find(n => n.props.accessibilityLabel === 'Tìm nhà cung cấp')).toBe(searchBefore);
    const placement = StyleSheet.flatten(node(f.tree, 'P04.supplier.popup').props.style);
    expect(placement.top).toBeGreaterThanOrEqual(0);
    expect(placement.top + placement.height).toBeLessThanOrEqual(400);
    expect(f.tree.root.findAllByType(ScannerTextInput).find(n => n.props.accessibilityLabel === 'Ghi chú')?.props.value).toBe('Keep this note');
  } finally {subscription.mockRestore();}
});

test('Android IME height-only resize keeps search open; rotation width change closes it', async () => {
  const previous = Dimensions.get('window');
  const screen = Dimensions.get('screen');
  try {
    const f = await mount();
    await f.open();
    await act(async () => Dimensions.set({window: {...previous, height: previous.height - 250}, screen}));
    expect(node(f.tree, 'P04.supplier.popup')).toBeDefined();
    const layout = StyleSheet.flatten(node(f.tree, 'P04.supplier.popup').props.style);
    expect(layout.top + layout.height).toBeLessThanOrEqual(previous.height - 250);
    await act(async () => Dimensions.set({window: {...previous, width: previous.width + 100}, screen}));
    expect(node(f.tree, 'P04.supplier.popup')).toBeUndefined();
  } finally {await act(async () => Dimensions.set({window: previous, screen}));}
});

test.each(['row', 'clear'] as const)('retained supplier %s action cannot act on a later opening in the same scope', async action => {
  const f = await mount({draft: {...initialInboundDraft, warehouseId: warehouse, supplierId: second.id, supplierName: second.name, supplierCode: second.code!}});
  await f.open();
  const retained = f.button(action === 'row' ? `Chọn ${first.display_name}` : 'Xóa nhà cung cấp đã chọn').props.onPress;
  await act(async () => f.button('Đóng lựa chọn nhà cung cấp').props.onPress());
  await f.open();
  await act(async () => retained());
  expect(f.onChange).not.toHaveBeenCalled();
  expect(node(f.tree, 'P04.supplier.popup')).toBeDefined();
  expect(f.button(`Chọn ${second.display_name}`)).toBeDefined();
});

test('retained filtered-out row cannot select or close the current supplier popup', async () => {
  const f = await mount();
  await f.open();
  const retained = f.button(`Chọn ${first.display_name}`).props.onPress;
  const search = f.tree.root.findAllByType(ScannerTextInput).find(n => n.props.accessibilityLabel === 'Tìm nhà cung cấp')!;
  await act(async () => search.props.onChangeText('binh minh'));
  expect(f.button(`Chọn ${first.display_name}`)).toBeUndefined();
  await act(async () => retained());
  expect(f.onChange).not.toHaveBeenCalled();
  expect(node(f.tree, 'P04.supplier.popup')).toBeDefined();
  await act(async () => f.button(`Chọn ${second.display_name}`).props.onPress());
  expect(f.onChange).toHaveBeenCalledTimes(1);
  expect(f.onChange.mock.calls[0][0].supplierId).toBe(second.id);
});

test.each(['row', 'clear'] as const)('retained supplier %s cannot overwrite a newer draft; fresh action uses latest values', async action => {
  const f = await mount({draft: {...initialInboundDraft, warehouseId: warehouse, supplierId: second.id, supplierName: second.name, supplierCode: second.code!, note: 'Old note', inboundCategory: 'PRODUCT'}});
  await f.open();
  const label = action === 'row' ? `Chọn ${first.display_name}` : 'Xóa nhà cung cấp đã chọn';
  const retained = f.button(label).props.onPress;
  const nextDraft = {...f.props.draft, note: 'New note retained', inboundCategory: 'COMPONENT' as const};
  await f.update({draft: nextDraft});
  await act(async () => retained());
  expect(f.onChange).not.toHaveBeenCalled();
  expect(node(f.tree, 'P04.supplier.popup')).toBeDefined();
  await act(async () => f.button(label).props.onPress());
  expect(f.onChange).toHaveBeenCalledTimes(1);
  expect(f.onChange.mock.calls[0][0]).toMatchObject({note: 'New note retained', inboundCategory: 'COMPONENT'});
});
