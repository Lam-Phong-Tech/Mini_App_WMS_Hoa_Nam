import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Modal, Platform } from 'react-native';
import { AppProviders } from '../src/app/App';
import { Dialog } from '../src/ui/Dialog';
import { P09Dialog } from '../src/features/warranty/P09Presentation';

const originalOS = Platform.OS;
const trees: Renderer.ReactTestRenderer[] = [];
beforeEach(() => Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true }));
afterEach(async () => {
  await act(async () => trees.splice(0).forEach(tree => tree.unmount()));
  Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
});
async function mount(node: React.ReactElement, options?: Renderer.TestRendererOptions) {
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => { tree = Renderer.create(<AppProviders>{node}</AppProviders>, options); });
  trees.push(tree);
  return tree;
}
const event = (inside = true, key = 'Escape') => ({
  key, target: {}, currentTarget: { contains: () => inside },
  nativeEvent: { key, target: {} },
  preventDefault: jest.fn(), stopPropagation: jest.fn(), stopImmediatePropagation: jest.fn(),
});
const handlers = (tree: Renderer.ReactTestRenderer) => tree.root.findAll(node => typeof node.type === 'string' && typeof node.props.onKeyDownCapture === 'function');

test('Escape within one web panel dismisses only that dialog and consumes the event', async () => {
  const first = jest.fn(), second = jest.fn();
  const tree = await mount(<>
    <Dialog visible title="First" onDismiss={first} />
    <Dialog visible title="Second" onDismiss={second} dismissOnBackdrop={false} />
  </>);
  expect(handlers(tree)).toHaveLength(2);
  const escape = event();
  await act(async () => handlers(tree)[1].props.onKeyDownCapture(escape));
  expect(second).toHaveBeenCalledTimes(1);
  expect(first).not.toHaveBeenCalled();
  expect(escape.preventDefault).toHaveBeenCalledTimes(1);
  expect(escape.stopPropagation).toHaveBeenCalledTimes(1);
});

test('blocked panels consume Escape without dismissing; foreign portal targets and other keys are untouched', async () => {
  const dismiss = jest.fn();
  const tree = await mount(<Dialog visible title="Busy" dismissible={false} onDismiss={dismiss} />);
  expect(handlers(tree)).toHaveLength(1);
  const escape = event();
  await act(async () => handlers(tree)[0].props.onKeyDownCapture(escape));
  expect(dismiss).not.toHaveBeenCalled();
  expect(escape.stopPropagation).toHaveBeenCalledTimes(1);
  for (const ignored of [event(false), event(true, 'Enter')]) {
    await act(async () => handlers(tree)[0].props.onKeyDownCapture(ignored));
    expect(ignored.stopPropagation).not.toHaveBeenCalled();
    expect(ignored.preventDefault).not.toHaveBeenCalled();
  }
});

test('hidden dialogs cannot dismiss and native dialogs keep only native Back handling', async () => {
  const dismiss = jest.fn();
  const hidden = await mount(<Dialog visible={false} title="Hidden" onDismiss={dismiss} />);
  for (const panel of handlers(hidden)) panel.props.onKeyDownCapture(event());
  expect(dismiss).not.toHaveBeenCalled();
  Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  const native = await mount(<Dialog visible title="Native" onDismiss={dismiss} />);
  expect(handlers(native)).toHaveLength(0);
  await act(async () => native.root.findByType(Modal).props.onRequestClose());
  expect(dismiss).toHaveBeenCalledTimes(1);
});

test('P09 dialogs do not register global Escape callbacks that could close multiple panels', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const listeners: ((value: ReturnType<typeof event>) => void)[] = [];
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {
    addEventListener: (_type: string, callback: (value: ReturnType<typeof event>) => void) => listeners.push(callback),
    removeEventListener: () => undefined,
  } });
  try {
    const first = jest.fn(), second = jest.fn();
    await mount(<><P09Dialog visible title="First" onDismiss={first} /><P09Dialog visible title="Second" onDismiss={second} /></>);
    await act(async () => listeners.forEach(callback => callback(event())));
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'document', descriptor);
    else Reflect.deleteProperty(globalThis, 'document');
  }
});

test('web dialog does not also expose a native close callback to RNWeb global keyup handling', async () => {
  const dismiss = jest.fn();
  const tree = await mount(<Dialog visible title="Scoped" onDismiss={dismiss} />);
  const closeFromGlobalKeyup = tree.root.findByType(Modal).props.onRequestClose;
  await act(async () => closeFromGlobalKeyup?.());
  expect(dismiss).not.toHaveBeenCalled();
});

test('web open focuses the panel when backdrop owned focus, while preserving focus already inside', async () => {
  let inside = false;
  const focus = jest.fn();
  const tree = await mount(<Dialog visible title="Panel focus" onDismiss={() => undefined} />);
  // The native Jest preset returns a class instance for View refs. Supply the
  // DOM focus surface that RNWeb forwards in a browser, rather than mocking Dialog.
  const panel = tree.root.findAll(node =>
    typeof node.type !== 'string' && typeof node.props.onKeyDownCapture === 'function' && node.instance,
  )[0];
  expect(panel).toBeDefined();
  Object.assign(panel.instance, {
    focus, contains: () => inside, ownerDocument: { activeElement: {} },
  });
  const show = tree.root.findByType(Modal).props.onShow;
  expect(typeof show).toBe('function');
  await act(async () => show());
  expect(focus).toHaveBeenCalledTimes(1);
  inside = true;
  await act(async () => show());
  expect(focus).toHaveBeenCalledTimes(1);
});
