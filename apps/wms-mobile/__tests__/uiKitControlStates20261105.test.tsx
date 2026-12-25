import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {StyleSheet, View, TextInput, ActivityIndicator} from 'react-native';
import {AppProviders} from '../src/app/App';
import {Input} from '../src/ui/Input';
import {Button} from '../src/ui/Button';
import {AppIcon} from '../src/ui/AppIcon';
import {Text} from '../src/ui/Text';
import {Checkbox} from '../src/ui/Checkbox';
import {P15Action} from '../src/features/system/P15Presentation';
import {HN_UI, UI_KIT_COLORS as c} from '../src/theme/uiKitV3';

let tree: Renderer.ReactTestRenderer | undefined;
afterEach(() => { act(() => tree?.unmount()); tree = undefined; });
function render(node: React.ReactNode) {
  act(() => { tree = Renderer.create(<AppProviders>{node}</AppProviders>); });
  return tree!;
}
// Real Pressable admission, not a stand-in which calls onPress while disabled.
const button = (t: Renderer.ReactTestRenderer) => t.root.find(
  n => typeof n.type === 'string' && typeof n.props.onClick === 'function',
);
const paint = (t: Renderer.ReactTestRenderer) => StyleSheet.flatten(button(t).props.style);
function click(t: Renderer.ReactTestRenderer) {
  button(t).props.onClick({nativeEvent: {}, currentTarget: 1, target: 1, stopPropagation: jest.fn()});
}
const frame = (t: Renderer.ReactTestRenderer) => t.root.findAllByType(View).find(
  n => StyleSheet.flatten(n.props.style)?.borderWidth === 1,
)!;

test.each([{}, {secondary: true}, {help: true}])('P15 disabled action uses disabled rather than selected paint: %j', variant => {
  const onPress = jest.fn();
  const t = render(<P15Action label="TEST UI" disabled {...variant} onPress={onPress}/>);
  const host = button(t), style = paint(t);
  expect(style.backgroundColor).toBe(c['action.disabled.bg']);
  expect(style.borderColor).toBe(c['action.disabled.border']);
  expect(t.root.findByType(Text).props.style.color).toBe(c['action.disabled.fg']);
  expect(host.props.accessibilityState).toMatchObject({disabled: true, busy: false});
  expect(host.props.onStartShouldSetResponder()).toBe(false);
  act(() => click(t));
  expect(onPress).not.toHaveBeenCalled();
});

test('P15 busy interlock keeps enabled loading colors', () => {
  const submit = jest.fn();
  function Owner() {
    const [busy, setBusy] = React.useState(false);
    return <P15Action label="TEST UI" busy={busy} disabled={busy} onPress={() => {submit(); setBusy(true);}}/>;
  }
  const t = render(<Owner/>), idle = paint(t).backgroundColor;
  // The independently pinned Scanner profile is checked in both profile suites.
  expect(idle).toBe(HN_UI.primary);
  expect(button(t).props.onStartShouldSetResponder()).toBe(true);
  act(() => click(t));
  expect(paint(t).backgroundColor).toBe(idle);
  expect(paint(t).opacity).toBe(1);
  expect(button(t).props.accessibilityState).toMatchObject({disabled: true, busy: true});
  expect(button(t).props.onStartShouldSetResponder()).toBe(false);
  expect(t.root.findByType(ActivityIndicator).props.color).toBe(c['action.primary.fg']);
  act(() => click(t)); act(() => click(t));
  expect(submit).toHaveBeenCalledTimes(1);
});

test.each([false, true])('disabled checkbox checked=%s uses explicit colors instead of fading the row', checked => {
  const t = render(<Checkbox label="Lựa chọn thử" checked={checked} disabled onToggle={() => {}}/>);
  const box = t.root.findAllByType(View).find(n => StyleSheet.flatten(n.props.style)?.borderWidth === 1)!;
  expect(paint(t).opacity).toBe(1);
  expect(StyleSheet.flatten(box.props.style).backgroundColor).toBe(c['action.disabled.bg']);
  expect(StyleSheet.flatten(box.props.style).borderColor).toBe(c['action.disabled.border']);
});

test.each([
  ['default', {}, 'input.bg', 'text.primary', 'input.border'],
  ['readonly', {readOnly: true}, 'input.readonlyBg', 'text.primary', 'input.border'],
  ['disabled', {editable: false}, 'action.disabled.bg', 'action.disabled.fg', 'action.disabled.border'],
  ['invalid', {errorText: 'Dữ liệu chưa hợp lệ'}, 'input.bg', 'text.primary', 'input.invalidBorder'],
] as const)('kit %s input uses one rounded surface and state colors', (name, props, bg, fg, border) => {
  const t = render(<Input label="Trường thử" value="Dữ liệu thử" {...props}/>);
  const style = StyleSheet.flatten(frame(t).props.style), input = t.root.findByType(TextInput);
  expect(style.backgroundColor).toBe(c[bg]);
  expect(style.borderColor).toBe(c[border]);
  expect(style.borderRadius).toBe(8);
  expect(style.overflow).toBe('hidden');
  expect(StyleSheet.flatten(input.props.style).color).toBe(fg === 'text.primary' ? HN_UI.textPrimary : c[fg]);
  expect(StyleSheet.flatten(input.props.style).borderWidth ?? 0).toBe(0);
  if (name === 'readonly') {
    expect(input.props.readOnly).toBe(true);
    expect(input.props.editable).toBe(true);
  }
  if (name === 'disabled') expect(input.props.editable).toBe(false);
  if (name === 'invalid') expect(t.root.findAllByType(Text).some(n => n.props.children === 'Dữ liệu chưa hợp lệ')).toBe(true);
});

test('readonly input retains focus and selection callbacks for its unchanged value', () => {
  const value = 'Dữ liệu có dấu để chọn và sao chép', onFocus = jest.fn(), onSelectionChange = jest.fn();
  const t = render(<Input label="Trường thử" value={value} readOnly selectTextOnFocus onFocus={onFocus} onSelectionChange={onSelectionChange}/>);
  const input = t.root.findByType(TextInput);
  expect(input.props.readOnly).toBe(true);
  expect(input.props.editable).toBe(true);
  expect(input.props.selectTextOnFocus).toBe(true);
  const focus = {nativeEvent: {target: 1}}, selection = {nativeEvent: {selection: {start: 0, end: value.length}}};
  act(() => input.props.onFocus(focus));
  act(() => input.props.onSelectionChange(selection));
  expect(onFocus).toHaveBeenCalledWith(focus);
  expect(onSelectionChange).toHaveBeenCalledWith(selection);
  expect(input.props.value).toBe(value);
});

test.each(['primary', 'secondary', 'danger'] as const)('loading %s keeps enabled palette and spinner while handler remains blocked', variant => {
  const onPress = jest.fn(), t = render(<Button label="Đang xử lý" variant={variant} loading onPress={onPress}/>);
  expect(paint(t).backgroundColor).toBe(c[`action.${variant}.bg`]);
  expect(t.root.findByType(ActivityIndicator).props.color).toBe(c[`action.${variant}.fg`]);
  expect(button(t).props.accessibilityState).toMatchObject({disabled: true, busy: true});
  act(() => click(t));
  expect(onPress).not.toHaveBeenCalled();
});

test('action glyph follows action foreground and disabled idle has its own palette', () => {
  const t = render(<Button label="Lưu" leading={<AppIcon name="document"/>} onPress={() => {}}/>);
  expect(t.root.findByType(AppIcon).props.color).toBe(c['action.primary.fg']);
  act(() => t.update(<AppProviders><Button label="Lưu" disabled onPress={() => {}}/></AppProviders>));
  expect(paint(t).backgroundColor).toBe(c['action.disabled.bg']);
});

test('loading with a disabled interaction interlock still paints the enabled variant', () => {
  const t = render(<Button label="Đang lưu" disabled loading onPress={() => {}}/>);
  expect(button(t).props.accessibilityState).toMatchObject({disabled: true, busy: true});
  expect(paint(t).backgroundColor).toBe(c['action.primary.bg']);
  expect(t.root.findByType(ActivityIndicator).props.color).toBe(c['action.primary.fg']);
});
