/** Shared renderer layout contracts; no Yoga/Android pixel reproduction. */
import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {ActivityIndicator, StyleSheet, Text as NativeText, View} from 'react-native';
import {ThemeProvider} from '../src/theme/ThemeProvider';
import {Button, type ButtonProps, type ButtonVariant} from '../src/ui/Button';
import {UI_KIT_COLORS,UI_KIT_METRICS} from '../src/theme/uiKitV3';

let tree: Renderer.ReactTestRenderer | undefined;
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

function mount(props: Partial<ButtonProps> = {}) {
  act(() => {
    tree = Renderer.create(
      <ThemeProvider><Button label="Đăng xuất" onPress={jest.fn()} {...props} /></ThemeProvider>,
    );
  });
  const host = tree!.root.find(node => typeof node.type === 'string' && typeof node.props.onClick === 'function');
  const text = tree!.root.findByType(NativeText);
  return {host, text, frame: StyleSheet.flatten(host.props.style), label: StyleSheet.flatten(text.props.style)};
}

test.each<ButtonVariant>(['primary', 'secondary', 'danger'])(
  '%s bounds a complete default label without imposing truncation or a height cap',
  variant => {
    const {text, frame, label} = mount({variant, style: {width: 84, flex: 1}});
    expect(text.props.children).toBe('Đăng xuất');
    expect(label).toMatchObject({flexShrink: 1, minWidth: 0, textAlign: 'center', fontSize: 14, lineHeight: 20});
    expect(frame).toMatchObject({width: 84, flex: 1, maxWidth: '100%'});
    expect(frame.minHeight).toBeGreaterThanOrEqual(48);
    expect(frame.minWidth).toBeUndefined(); // No speculative content-based minimum.
    expect(frame.height).toBeUndefined();
    expect(frame.maxHeight).toBeUndefined();
    expect(label.width).toBeUndefined();
    expect(label.height).toBeUndefined();
    expect(text.props.numberOfLines).toBeUndefined();
    expect(text.props.adjustsFontSizeToFit).toBeUndefined();
    expect(text.props.minimumFontScale).toBeUndefined();
  },
);

test('long busy copy remains complete and can wrap and grow at the default font size', () => {
  const caption = 'Đang kiểm tra yêu cầu, vui lòng thử lại sau 30 giây';
  const {text, frame, label, host} = mount({label: caption, loading: true, style: {width: 84}});
  expect(text.props.children).toBe(caption);
  expect(label).toMatchObject({fontSize: 14, lineHeight: 20, flexShrink: 1, minWidth: 0, textAlign: 'center'});
  expect(text.props.numberOfLines).toBeUndefined();
  expect(text.props.adjustsFontSizeToFit).toBeUndefined();
  expect(frame.height).toBeUndefined();
  expect(frame.maxHeight).toBeUndefined();
  expect(host.props.accessibilityLabel).toBe(caption);
  expect(host.props.accessibilityState).toEqual({disabled: true, busy: true});
  expect(tree!.root.findAllByType(ActivityIndicator)).toHaveLength(1);
});

test.each([[21, 30], [28, 40], [14, 20], [10, 20]])(
  'fontSize-only override %s gets a safe line height %s without reducing the requested size',
  (fontSize, lineHeight) => {
    const {label} = mount({labelStyle: [{fontSize: 17}, false, {fontSize}]});
    expect(label.fontSize).toBe(fontSize);
    expect(label.lineHeight).toBe(lineHeight);
  },
);

test('an explicit caller font and line-height pair remains authoritative', () => {
  const {label, frame} = mount({
    labelStyle: [{fontSize: 21}, {lineHeight: 34, fontWeight: '700'}],
    style: {minHeight: 72},
  });
  expect(label).toMatchObject({fontSize: 21, lineHeight: 34, fontWeight: '700'});
  expect(frame.minHeight).toBe(72);
});

test('measured compact dialog actions use48 while ordinary primary CTA keeps its default minimum',()=>{
  expect(mount({style:{minHeight:48,height:48}}).frame.minHeight).toBe(UI_KIT_METRICS.primaryCta);
  expect(mount({size:'compact',style:{minHeight:48,height:48}}).frame.minHeight).toBe(48);
  expect(mount({size:'compact',style:{minHeight:72}}).frame.minHeight).toBe(72);
});

test('enabled caller caption ink is honored and disabled feedback remains authoritative',()=>{
  expect(mount({variant:'secondary',labelStyle:{color:'#243F56'}}).label.color).toBe('#243F56');
  expect(mount({variant:'secondary',labelStyle:{color:'#243F56'},disabled:true}).label.color).toBe(UI_KIT_COLORS['action.disabled.fg']);
});

test('fitLabel keeps its opt-in one-line fitting contract with the same bounds', () => {
  const {text, label, frame} = mount({fitLabel: true});
  expect(text.props.numberOfLines).toBe(1);
  expect(text.props.adjustsFontSizeToFit).toBe(true);
  expect(text.props.minimumFontScale).toBe(0.9);
  expect(label).toMatchObject({flexShrink: 1, minWidth: 0, textAlign: 'center', fontSize: 14, lineHeight: 20});
  expect(frame.maxWidth).toBe('100%');
});

test('busy replacement preserves the caption, accessibility name and bounded label region', () => {
  const {host, label} = mount({
    accessibilityLabel: 'Đăng xuất khỏi tài khoản hiện tại',
    leading: <View testID="idle-leading" />,
    trailing: <View testID="idle-trailing" />,
    loading: true,
  });
  expect(host.props.accessibilityLabel).toBe('Đăng xuất khỏi tài khoản hiện tại');
  expect(host.props.accessibilityState).toEqual({disabled: true, busy: true});
  expect(label).toMatchObject({flexShrink: 1, minWidth: 0, textAlign: 'center'});
  expect(tree!.root.findAllByProps({testID: 'idle-leading'})).toHaveLength(0);
  expect(tree!.root.findAllByProps({testID: 'idle-trailing'})).toHaveLength(0);
  expect(tree!.root.findAllByType(ActivityIndicator)).toHaveLength(1);
});
