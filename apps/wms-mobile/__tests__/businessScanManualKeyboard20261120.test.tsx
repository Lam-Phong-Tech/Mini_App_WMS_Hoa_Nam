/** Native geometry contract; actual IME pixels are verified separately on USB. */
import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {AppState, Dimensions, Keyboard, KeyboardAvoidingView, PermissionsAndroid,
  Platform, ScrollView, StyleSheet, View} from 'react-native';
import {AppProviders} from '../src/app/App';
import {BusinessScanScreen} from '../src/features/scan/BusinessScanScreen';
import {Button} from '../src/ui/Button';
import {CodeInput} from '../src/ui/CodeInput';
import {Sheet} from '../src/ui/Sheet';
import {setTierCheckForTesting, resetTierCheckForTesting} from '../src/services/wms/tierCheck';

let tree: Renderer.ReactTestRenderer | undefined;
let listeners: Map<string, Set<(event: any) => void>>;
beforeEach(() => {
  jest.useFakeTimers();
  AppState.currentState = 'active';
  jest.replaceProperty(Platform, 'OS', 'android');
  jest.spyOn(Dimensions, 'get').mockReturnValue({width:412,height:900,scale:3.5,fontScale:1});
  jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
  setTierCheckForTesting({status:'matched',expected:'dev-test'});
  listeners = new Map();
  jest.spyOn(Keyboard, 'addListener').mockImplementation((name, callback) => {
    const handlers = listeners.get(name) ?? new Set(); handlers.add(callback); listeners.set(name,handlers);
    return {remove:() => handlers.delete(callback)} as any;
  });
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree=undefined; resetTierCheckForTesting(); jest.restoreAllMocks(); jest.useRealTimers();
});

test.each([
  ['camera',876],['camera',556],['board',876],['board',556],
] as const)('%s manual input preserves the visible556px viewport with native modal height%s', async (layout,height) => {
  const scan=jest.fn().mockResolvedValue({accepted:true});
  await act(async () => {
    tree=Renderer.create(<AppProviders><BusinessScanScreen title="Kiểm tra tồn" documentName="Tra cứu QR/Barcode"
      sessionLabel="Phiên tra cứu tồn" scannedCount={0} layout={layout==='board'?'board':undefined}
      onScan={scan} onBack={() => {}} onDone={() => {}} /></AppProviders>);
  });
  await act(async () => tree!.root.findAllByType(Button).find(n => n.props.label==='Nhập tay')!.props.onPress());
  const sheet=tree!.root.findAllByType(Sheet).find(n => n.props.visible && n.props.title==='Nhập mã thủ công')!;
  expect(sheet).toBeDefined();
  const backdrop=sheet.findAllByType(View)[0].instance;
  jest.spyOn(backdrop,'measureInWindow').mockImplementation((callback:any) => callback(0,24,412,height));
  await act(async () => sheet.findByType(CodeInput).props.onChangeText('SN-PN-COV-P00077-001'));
  await act(async () => {
    for(const listener of listeners.get('keyboardDidShow') ?? []) listener({endCoordinates:{screenY:580,height:320}});
    jest.advanceTimersByTime(300);
  });
  const scroller=sheet.findByType(ScrollView);
  // Both full and already-resized native windows leave556px; no second320px subtraction/padding.
  expect(StyleSheet.flatten(scroller.props.style)?.maxHeight).toBe(492);
  expect(StyleSheet.flatten(scroller.props.contentContainerStyle)?.paddingBottom).toBeUndefined();
  expect(sheet.findByType(KeyboardAvoidingView).props.behavior).toBeUndefined();
  expect(sheet.findByType(CodeInput).props.value).toBe('SN-PN-COV-P00077-001');
  const submit=sheet.findAllByType(Button).find(n => n.props.label==='Kiểm tra mã')!;
  expect(submit.props.disabled).toBe(false);
  await act(async () => submit.props.onPress());
  expect(scan.mock.calls).toEqual([['SN-PN-COV-P00077-001','MANUAL']]);
});
