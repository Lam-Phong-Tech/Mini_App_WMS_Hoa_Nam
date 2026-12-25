import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { ScrollView } from 'react-native';
import { ThemeProvider } from '../src/theme/ThemeProvider';
import { Select, type SelectProps } from '../src/ui/Select';
import { Sheet } from '../src/ui/Sheet';
import { Text } from '../src/ui/Text';

const options = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'COMPONENT', label: 'Linh kiện' },
];

let tree: Renderer.ReactTestRenderer | undefined;

function control(mounted: Renderer.ReactTestRenderer) {
  return mounted.root.findAll(node =>
    typeof node.props.onPress === 'function' &&
    String(node.props.accessibilityLabel ?? '').startsWith('Loại SKU: '),
  )[0];
}

function renderSelect(props: Partial<SelectProps> = {}) {
  const node = (
    <ThemeProvider>
      <Select label="Loại SKU" options={options} onChange={() => undefined} {...props} />
    </ThemeProvider>
  );
  act(() => {
    if (tree) tree.update(node);
    else tree = Renderer.create(node);
  });
  return tree!;
}

afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

test('a selected filter stays readable when its request disables the control', () => {
  renderSelect({ value: 'COMPONENT' });
  const mounted = renderSelect({
    value: 'COMPONENT',
    disabled: true,
    disabledPlaceholder: 'Đang tải danh mục…',
  });
  const trigger = control(mounted);
  expect(trigger.props.disabled).toBe(true);
  expect(trigger.props.accessibilityLabel).toBe('Loại SKU: Linh kiện');
  expect(trigger.findAllByType(Text).map(node => node.props.children)).toContain('Linh kiện');
  expect(mounted.root.findByType(Sheet).props.visible).toBe(false);
});

test('a disabled empty field still explains why it cannot be selected', () => {
  const mounted = renderSelect({
    disabled: true,
    disabledPlaceholder: 'Chọn tỉnh/thành trước',
  });
  const trigger = control(mounted);
  expect(trigger.props.disabled).toBe(true);
  expect(trigger.props.accessibilityLabel).toBe('Loại SKU: Chọn tỉnh/thành trước');
});

test('every scroll container in the picker preserves option taps with an open keyboard', () => {
  const onChange = jest.fn();
  const mounted = renderSelect({ value: 'ALL', onChange });
  act(() => control(mounted).props.onPress());
  expect(mounted.root.findByType(Sheet).props.visible).toBe(true);

  // Native ScrollView owns keyboard tap dismissal. The inner option scroller
  // must opt in as well as the outer Sheet; it cannot inherit that setting.
  const scrollers = mounted.root.findAllByType(ScrollView);
  expect(scrollers.length).toBeGreaterThan(0);
  for (const scroller of scrollers) {
    expect(scroller.props.keyboardShouldPersistTaps).toBe('handled');
  }

  const option = mounted.root.findAll(node =>
    typeof node.props.onPress === 'function' &&
    node.props.accessibilityState?.selected === false &&
    node.findAllByType(Text).some(text => text.props.children === 'Linh kiện'),
  )[0];
  expect(option).toBeDefined();
  act(() => option!.props.onPress());
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(onChange).toHaveBeenCalledWith('COMPONENT');
  expect(mounted.root.findByType(Sheet).props.visible).toBe(false);
});
