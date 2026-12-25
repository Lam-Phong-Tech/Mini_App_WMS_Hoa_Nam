import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {Text as NativeText, TextInput as NativeTextInput, StyleSheet} from 'react-native';
import {ThemeProvider} from '../src/theme/ThemeProvider';
import {Text} from '../src/ui/Text';
import {ScannerNativeText} from '../src/ui/ScannerNativeText';
import {ScannerTextInput} from '../src/ui/ScannerTextInput';

test.each([Text, ScannerNativeText])('%p ignores a caller enabling system font scaling and preserves design metrics/events', async Component => {
  const onTextLayout = jest.fn();
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {tree=Renderer.create(<ThemeProvider><Component allowFontScaling maxFontSizeMultiplier={2.5} onTextLayout={onTextLayout} style={{fontSize:17,lineHeight:24}}>Nhãn theo thiết kế</Component></ThemeProvider>);});
  try {
    const native=tree.root.findByType(NativeText);
    expect(native.props.allowFontScaling).toBe(false);
    expect(native.props.maxFontSizeMultiplier).toBe(1);
    expect(StyleSheet.flatten(native.props.style)).toMatchObject({fontSize:17,lineHeight:24});
    expect(native.props.onTextLayout).toBe(onTextLayout);
    expect(native.props.children).toBe('Nhãn theo thiết kế');
  } finally {await act(async()=>tree.unmount());}
});

test('input ignores an unlimited caller multiplier without changing its value, event or native state API', async()=>{
  const onChangeText=jest.fn();let tree!:Renderer.ReactTestRenderer;
  await act(async()=>{tree=Renderer.create(<ThemeProvider><ScannerTextInput allowFontScaling maxFontSizeMultiplier={0} value="QA_FONT_KEEP" onChangeText={onChangeText} style={{fontSize:17,lineHeight:24}}/></ThemeProvider>);});
  try {
    const native=tree.root.findByType(NativeTextInput);
    expect(native.props.allowFontScaling).toBe(false);
    expect(native.props.maxFontSizeMultiplier).toBe(1);
    expect(native.props.value).toBe('QA_FONT_KEEP');
    expect(native.props.onChangeText).toBe(onChangeText);
    expect(ScannerTextInput.State).toBe(NativeTextInput.State);
    expect(StyleSheet.flatten(native.props.style)).toMatchObject({fontSize:17,lineHeight:24});
    expect(onChangeText).not.toHaveBeenCalled();
  } finally {await act(async()=>tree.unmount());}
});
