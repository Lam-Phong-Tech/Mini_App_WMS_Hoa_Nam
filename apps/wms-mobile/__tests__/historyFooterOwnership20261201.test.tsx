import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {Keyboard, ScrollView, StyleSheet, View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {AppProviders} from '../src/app/App';
import {Page} from '../src/ui/Page';

/** Guard ownership of geometry, rather than a screenshot colour replacement. */
describe('Page footer ownership', () => {
  let tree: Renderer.ReactTestRenderer;
  afterEach(async () => { if (tree) await act(async () => tree.unmount()); });

  async function mount(variant: 'history' | 'brand' | 'default') {
    await act(async () => {
      tree = Renderer.create(<AppProviders><Page title="Read test" headerVariant={variant}><View testID="retained-content" style={{height: 2700}} /></Page></AppProviders>);
    });
    return tree.root;
  }

  test('history delegates bottom safe area to its sibling footer and retains the scrolling content', async () => {
    const root = await mount('history');
    expect(root.findByType(SafeAreaView).props.edges).toEqual(['top']);
    const scroll = root.findByType(ScrollView);
    expect(StyleSheet.flatten(scroll.props.contentContainerStyle)).toMatchObject({flexGrow: 1, paddingBottom: 0});
    expect(StyleSheet.flatten(scroll.props.style)?.overflow).not.toBe('hidden');
    expect(root.findByProps({testID: 'retained-content'}).props.style.height).toBe(2700);
    expect(scroll.props.onScroll).toEqual(expect.any(Function));
  });

  test.each(['brand', 'default'] as const)('%s retains its existing independent bottom inset and keyboard-free space', async variant => {
    const root = await mount(variant);
    expect(root.findByType(SafeAreaView).props.edges).toEqual(['top', 'bottom']);
    expect(StyleSheet.flatten(root.findByType(ScrollView).props.contentContainerStyle).paddingBottom).toBe(84);
  });

  test('history still reserves the actual keyboard height and restores normal list geometry on dismissal', async () => {
    const handlers: Record<string, (event?: any) => void> = {};
    const listener = jest.spyOn(Keyboard, 'addListener').mockImplementation((event: any, callback: any) => {
      handlers[event] = callback;
      return {remove: jest.fn()};
    });
    try {
      const root = await mount('history');
      await act(async () => handlers.keyboardDidShow({endCoordinates: {screenY: 500, height: 300}}));
      expect(StyleSheet.flatten(root.findByType(ScrollView).props.contentContainerStyle).paddingBottom).toBe(320);
      await act(async () => handlers.keyboardDidHide());
      expect(StyleSheet.flatten(root.findByType(ScrollView).props.contentContainerStyle).paddingBottom).toBe(0);
    } finally { listener.mockRestore(); }
  });
});
