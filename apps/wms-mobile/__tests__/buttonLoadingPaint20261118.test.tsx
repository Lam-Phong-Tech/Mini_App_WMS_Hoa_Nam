import React, { useState } from 'react';
import Renderer, { act } from 'react-test-renderer';
import { ActivityIndicator, StyleSheet } from 'react-native';
import { ThemeProvider } from '../src/theme/ThemeProvider';
import { UI_KIT_COLORS } from '../src/theme/uiKitV3';
import { Button, type ButtonVariant } from '../src/ui/Button';
import { Text } from '../src/ui/Text';

let tree: Renderer.ReactTestRenderer | undefined;
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

function mount(props: React.ComponentProps<typeof Button>) {
  act(() => {
    tree = Renderer.create(<ThemeProvider><Button {...props} /></ThemeProvider>);
  });
}
function button() {
  return tree!.root.find(node => typeof node.type === 'string' && typeof node.props.onClick === 'function');
}
function paint() {
  return StyleSheet.flatten(button().props.style);
}

describe('shared Button loading presentation', () => {
  it.each<ButtonVariant>(['primary', 'secondary', 'danger'])(
    '%s keeps its idle paint while loading blocks interaction', variant => {
      const onPress = jest.fn();
      mount({ label: 'Gửi yêu cầu', onPress, variant });
      const idle = paint().backgroundColor;
      act(() => tree!.update(
        <ThemeProvider><Button label="Gửi yêu cầu" onPress={onPress} variant={variant} loading /></ThemeProvider>,
      ));
      expect(paint().backgroundColor).toBe(idle);
      expect(button().props.accessibilityState.disabled).toBe(true);
      expect(button().props.accessibilityState).toEqual({ disabled: true, busy: true });
      expect(tree!.root.findByType(ActivityIndicator).props.color).toBe(UI_KIT_COLORS[`action.${variant}.fg`]);
      expect(onPress).not.toHaveBeenCalled();
    },
  );

  it('loading plus disabled interlock returns to actual disabled paint when loading ends', () => {
    const onPress = jest.fn();
    mount({ label: 'Lưu', onPress });
    const idle = paint().backgroundColor;
    act(() => tree!.update(<ThemeProvider><Button label="Lưu" onPress={onPress} disabled loading /></ThemeProvider>));
    expect(paint().backgroundColor).toBe(idle);
    expect(button().props.accessibilityState).toEqual({ disabled: true, busy: true });
    act(() => tree!.update(<ThemeProvider><Button label="Lưu" onPress={onPress} disabled /></ThemeProvider>));
    expect(paint().backgroundColor).toBe(UI_KIT_COLORS['action.disabled.bg']);
    expect(paint().borderColor).toBe(UI_KIT_COLORS['action.disabled.border']);
    expect(paint().opacity).toBe(1);
    expect(button().props.accessibilityState.disabled).toBe(true);
    expect(button().props.accessibilityState).toEqual({ disabled: true, busy: false });
    const label = tree!.root.findAllByType(Text).find(node => node.props.children === 'Lưu')!;
    expect(StyleSheet.flatten(label.props.style).color).toBe(UI_KIT_COLORS['action.disabled.fg']);
    expect(tree!.root.findAllByType(ActivityIndicator)).toHaveLength(0);
  });

  it('retains an approved primary paint across idle and loading', () => {
    const props = { label: 'Lưu', onPress: jest.fn(), primaryPaint: '#123456' };
    mount(props);
    expect(paint().backgroundColor).toBe('#123456');
    act(() => tree!.update(<ThemeProvider><Button {...props} loading /></ThemeProvider>));
    expect(paint().backgroundColor).toBe('#123456');
    act(() => tree!.update(<ThemeProvider><Button {...props} disabled /></ThemeProvider>));
    expect(paint().backgroundColor).toBe(UI_KIT_COLORS['action.disabled.bg']);
  });

  it('rejects subsequent accessibility presses once the owner commits loading', () => {
    const submit = jest.fn();
    function Owner() {
      const [loading, setLoading] = useState(false);
      return <Button label="Gửi yêu cầu" loading={loading} onPress={() => { submit(); setLoading(true); }} />;
    }
    act(() => { tree = Renderer.create(<ThemeProvider><Owner /></ThemeProvider>); });
    const click = () => {
      button().props.onClick({ nativeEvent: {}, currentTarget: 1, target: 1, stopPropagation: jest.fn() });
    };
    act(click);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(button().props.accessibilityState).toEqual({ disabled: true, busy: true });
    act(click);
    act(click);
    expect(submit).toHaveBeenCalledTimes(1);
  });
});
