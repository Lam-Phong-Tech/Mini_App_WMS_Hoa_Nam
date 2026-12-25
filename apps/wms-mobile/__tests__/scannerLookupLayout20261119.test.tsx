import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {AppState, PermissionsAndroid, Platform, StyleSheet} from 'react-native';
import {Camera} from 'react-native-camera-kit';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import {ThemeProvider} from '../src/theme/ThemeProvider';
import {BusinessScanScreen} from '../src/features/scan/BusinessScanScreen';
import {Button} from '../src/ui/Button';
import {clearSession, setSession} from '../src/auth/session';
import {createMemoryBackend, createStorage, setAppStorageForTesting} from '../src/storage/storage';
import {resetTierCheckForTesting, setTierCheckForTesting} from '../src/services/wms/tierCheck';

let tree: Renderer.ReactTestRenderer;
const beforeState = AppState.currentState;
beforeEach(() => {
  jest.replaceProperty(Platform, 'OS', 'android');
  AppState.currentState = 'active';
  jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  setSession({accessToken:'TEST-ONLY', userId:'layout-owner', authSessionId:'layout-family', activeWarehouseId:'layout-warehouse'});
  setTierCheckForTesting({status:'matched', expected:'dev-test'});
});
afterEach(async () => {
  if (tree) await act(async () => tree.unmount());
  clearSession(); resetTierCheckForTesting(); jest.restoreAllMocks();
  AppState.currentState = beforeState;
  expect(global.fetch).not.toHaveBeenCalled();
});
async function mount(purpose?: 'LOOKUP') {
  await act(async () => {
    tree = Renderer.create(<SafeAreaProvider><ThemeProvider>
      <BusinessScanScreen title="Kiểm tra tồn" purpose={purpose} documentName="Tra cứu QR/Barcode"
        sessionLabel="Phiên tra cứu tồn" scannedCount={0} onScan={jest.fn()}
        onBack={jest.fn()} onDone={jest.fn()} doneLabel="Nhập mã" />
    </ThemeProvider></SafeAreaProvider>);
  });
}
test('lookup camera is contained in the viewfinder instead of extending behind the header', async () => {
  await mount('LOOKUP');
  const camera = tree.root.findByType(Camera);
  const viewport = camera.parent!;
  expect(viewport.props.testID).toBe('business-scan-viewfinder');
  expect(StyleSheet.flatten(viewport.props.style).overflow).toBe('hidden');
  expect(StyleSheet.flatten(viewport.props.style).flex).toBe(1);
});
test('lookup actions stack below preview without a disabled submit that can never accept a lookup', async () => {
  await mount('LOOKUP');
  const footer = tree.root.findByProps({testID:'business-scan-footer'});
  expect(StyleSheet.flatten(footer.props.style).flexDirection).toBe('column');
  expect(tree.root.findAllByType(Button).map(n=>n.props.label)).not.toContain('Nhập mã');
  expect(tree.root.findAllByType(Button).map(n=>n.props.label)).toContain('Nhập tay');
});
test('ordinary scan still exposes its owner review action', async () => {
  await mount();
  expect(tree.root.findAllByType(Button).find(n=>n.props.label==='Nhập mã')?.props.disabled).toBe(true);
});
