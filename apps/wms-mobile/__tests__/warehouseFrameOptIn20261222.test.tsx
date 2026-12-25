import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {StyleSheet, Text} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {AppProviders} from '../src/app/App';
import {P04Frame} from '../src/features/inbound/P04Frame';
import {HN_UI} from '../src/theme/uiKitV3';

test.each([
  {appearance: undefined, expected: HN_UI.primary, name: 'existing default frames retain their original chrome'},
  {appearance: 'warehouse' as const, expected: HN_UI.shell, name: 'new warehouse screens opt into the reference header/safe-area color'},
])('$name', async ({appearance, expected}) => {
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {tree = Renderer.create(<AppProviders><P04Frame title="Phiếu xuất kho"
    appearance={appearance} onBack={() => {}} footer={<Text>Footer</Text>}><Text>Content</Text></P04Frame></AppProviders>);});
  try {
    const frame = tree.root.findByType(SafeAreaView);
    expect(StyleSheet.flatten(frame.props.style).backgroundColor).toBe(expected);
    expect(frame.props.edges).toEqual(['top', 'bottom']);
  } finally {await act(async () => tree.unmount());}
});
