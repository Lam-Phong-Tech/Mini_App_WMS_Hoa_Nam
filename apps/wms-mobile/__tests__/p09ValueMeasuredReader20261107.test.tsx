import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {Platform, Text as NativeText} from 'react-native';
import {AppProviders} from '../src/app/App';
import {Button} from '../src/ui/Button';
import {P09Value, P09Dialog} from '../src/features/warranty/P09Presentation';

const originalOS = Object.getOwnPropertyDescriptor(Platform, 'OS');
const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
let tree: Renderer.ReactTestRenderer | undefined;
beforeEach(() => Object.defineProperty(Platform, 'OS', {configurable: true, value: 'web'}));
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  if (originalOS) Object.defineProperty(Platform, 'OS', originalOS);
  if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
  else delete (globalThis as {document?: unknown}).document;
  jest.restoreAllMocks();
});
const reader = () => tree!.root.findAllByType(Button).find(node => node.props.label === 'Xem đầy đủ');
const measurement = () => tree!.root.findAllByType(NativeText).find(node => node.props.testID === 'p09-measure-Ghi chú');
async function mount(value: string) {
  await act(async () => {tree = Renderer.create(<AppProviders><P09Value table inline long label="Ghi chú" value={value}/></AppProviders>);});
}

test.each([
  ['long word', 'QR'.repeat(80)],
  ['newlines', 'Dòng một có nội dung dài\nDòng hai tiếp tục\nDòng ba'],
  ['Unicode', '長🙂'.repeat(45)],
])('P09 Web measures wrapped %s below 200 characters and reads the unchanged source', async (_name, raw) => {
  expect(raw.length).toBeLessThanOrEqual(200);
  await mount(raw);
  expect(reader()).toBeUndefined();
  expect(measurement()).toBeDefined();
  expect(measurement()!.props.numberOfLines).toBeUndefined();
  // Table values use a 22px line height: three lines fit at66px, four at88px.
  await act(async () => measurement()!.props.onLayout({nativeEvent: {layout: {width: 130, height: 66}}}));
  expect(reader()).toBeUndefined();
  await act(async () => measurement()!.props.onLayout({nativeEvent: {layout: {width: 130, height: 88}}}));
  expect(reader()).toBeDefined();
  await act(async () => reader()!.props.onPress());
  const dialog = tree!.root.findByType(P09Dialog);
  expect(dialog.props.dismissOnBackdrop).toBe(false);
  expect(dialog.findAllByType(NativeText).some(node => node.props.children === raw && node.props.numberOfLines === undefined)).toBe(true);
  await act(async () => dialog.props.onDismiss());
  expect(tree!.root.findAllByType(P09Dialog)).toHaveLength(0);
  await act(async () => measurement()!.props.onLayout({nativeEvent: {layout: {width: 400, height: 48}}}));
  expect(reader()).toBeUndefined();
});

test('P09 closes a changed source and ignores its late Web measurement without exposing old text', async () => {
  await mount('Nguồn cũ 長🙂');
  expect(measurement()).toBeDefined();
  const oldLayout = measurement()!.props.onLayout;
  await act(async () => oldLayout({nativeEvent: {layout: {height: 96}}}));
  await act(async () => reader()!.props.onPress());
  await act(async () => tree!.update(<AppProviders><P09Value table inline long label="Ghi chú" value="Nguồn mới"/></AppProviders>));
  expect(tree!.root.findAllByType(P09Dialog)).toHaveLength(0);
  await act(async () => oldLayout({nativeEvent: {layout: {height: 120}}}));
  expect(reader()).toBeUndefined();
});

test('P09 retains native line measurement and returns Web focus to the reader trigger on close', async () => {
  const focus = jest.fn();
  Object.defineProperty(globalThis, 'document', {configurable: true, value: {activeElement: {focus, isConnected: true}}});
  jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation(callback => {callback(0); return 0;});
  await mount('Cần đọc nguyên văn');
  expect(measurement()).toBeDefined();
  await act(async () => measurement()!.props.onLayout({nativeEvent: {layout: {height: 96}}}));
  await act(async () => reader()!.props.onPress());
  await act(async () => tree!.root.findByType(P09Dialog).props.onDismiss());
  expect(focus).toHaveBeenCalledTimes(1);
  Object.defineProperty(Platform, 'OS', {configurable: true, value: 'android'});
  await act(async () => measurement()!.props.onTextLayout({nativeEvent: {lines: [{}, {}, {}]}}));
  expect(reader()).toBeUndefined();
  await act(async () => measurement()!.props.onTextLayout({nativeEvent: {lines: [{}, {}, {}, {}]}}));
  expect(reader()).toBeDefined();
});
