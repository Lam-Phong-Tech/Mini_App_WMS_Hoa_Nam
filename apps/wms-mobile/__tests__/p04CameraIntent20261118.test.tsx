// Real shared scanner + native/picker boundaries only; no device or BE writes.
import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { AppState, PermissionsAndroid, Platform } from 'react-native';
import { Camera } from 'react-native-camera-kit';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider } from '../src/theme/ThemeProvider';
import { BusinessScanScreen } from '../src/features/scan/BusinessScanScreen';
import { CodeInput } from '../src/ui/CodeInput';
import { Button } from '../src/ui/Button';
import { P04ScanPresentation } from '../src/features/inbound/P04ScanPresentation';
import * as images from '../src/features/scan/imageQrScanner';
import { clearSession, setSession } from '../src/auth/session';
import {
  createMemoryBackend,
  createStorage,
  setAppStorageForTesting,
} from '../src/storage/storage';
import { resetHardwareBackForTest } from '../src/app/useHardwareBack';
import {
  resetTierCheckForTesting,
  setTierCheckForTesting,
} from '../src/services/wms/tierCheck';

jest.mock('../src/features/scan/imageQrScanner', () => ({
  supportsImageQrScan: true,
  pickQrImage: jest.fn(),
  decodeQrImage: jest.fn(),
}));

const session = {
  accessToken: 'offline-camera-intent',
  userId: '04040404-0404-4404-8404-000000000001',
  authSessionId: '04040404-0404-4404-8404-000000000002',
  activeWarehouseId: '04040404-0404-4404-8404-000000000003',
};
const kept = { raw: 'OWNER-KEPT-CODE', sku: 'SKU-KEPT', quantity: 1, at: 1 };
const originalAppState = AppState.currentState;
let tree: Renderer.ReactTestRenderer | undefined;

beforeEach(() => {
  jest.clearAllMocks();
  jest.replaceProperty(Platform, 'OS', 'android');
  AppState.currentState = 'active';
  jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
  jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue('granted');
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  setSession(session);
  setTierCheckForTesting({ status: 'matched', expected: 'dev-test' });
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  clearSession();
  resetHardwareBackForTest();
  resetTierCheckForTesting();
  jest.restoreAllMocks();
  AppState.currentState = originalAppState;
  expect(global.fetch).not.toHaveBeenCalled();
});

async function mount(operation: 'inbound' | 'outbound', processing = false) {
  const onScan = jest.fn(async () => ({ accepted: true }));
  const onViewChange = jest.fn();
  const context = {
    documentRef: 'PN-20261118-0001',
    warehouseName: 'Confirmed owner warehouse',
    codes: [kept],
    attempts: [],
    processing,
    onViewChange,
  };
  const element = (pending = processing) => (
    <SafeAreaProvider>
      <ThemeProvider>
        <BusinessScanScreen
          title={operation === 'inbound' ? 'Nhập kho' : 'Xuất kho'}
          documentName="Owned camera intent"
          sessionLabel="Owned scan"
          scannedCount={1}
          layout="board"
          onScan={onScan}
          onBack={jest.fn()}
          onDone={jest.fn()}
          {...(operation === 'inbound'
            ? { p04Context: { ...context, processing: pending } }
            : { p05Context: { ...context, processing: pending, planned: 2 } })}
        />
      </ThemeProvider>
    </SafeAreaProvider>
  );
  await act(async () => {
    tree = Renderer.create(element());
  });
  const button = (label: string) => {
    const node = tree!.root
      .findAllByType(Button)
      .find((item) => item.props.label === label);
    if (!node) throw Error('Missing user action: ' + label);
    return node;
  };
  return { onScan, onViewChange, button, element };
}

test.each(['inbound', 'outbound'] as const)(
  '%s camera activation and manual resume require real user actions without dropping held data',
  async (operation) => {
    const f = await mount(operation);
    expect(tree!.root.findAllByType(Camera)).toHaveLength(0);
    expect(PermissionsAndroid.request).not.toHaveBeenCalled();
    expect(f.button('Bật camera').props.disabled).toBe(false);
    await act(async () => f.button('Bật camera').props.onPress());
    expect(tree!.root.findByType(Camera).props.cameraType).toBe('back');
    const nativeRead = tree!.root.findByType(Camera).props.onReadCode;
    await act(async () => {
      f.button('Nhập tay').props.onPress();
      nativeRead({
        nativeEvent: { codeStringValue: 'LATE-MANUAL-FRAME', codeFormat: 'qr' },
      });
    });
    expect(tree!.root.findAllByType(Camera)).toHaveLength(0);
    expect(f.onScan).not.toHaveBeenCalled();
    const typed = ' Unsaved manual input đ 👋 ';
    await act(async () =>
      tree!.root.findByType(CodeInput).props.onChangeText(typed),
    );
    await act(async () =>
      f
        .button(operation === 'inbound' ? 'Tiếp tục quét' : 'Tiếp tục soạn')
        .props.onPress(),
    );
    expect(tree!.root.findAllByType(Camera)).toHaveLength(1);
    expect(f.onViewChange.mock.calls.at(-1)![0]).toMatchObject({
      manual: false,
      rawInput: typed,
    });
    expect(tree!.root.findByType(P04ScanPresentation).props).toMatchObject({
      quantity: 1,
      codeCount: 1,
    });
    expect(f.onScan).not.toHaveBeenCalled();
  },
);

test.each(['inbound', 'outbound'] as const)(
  '%s cancelled image picker does not create a camera activation intent',
  async (operation) => {
    let finish!: (value: undefined) => void;
    jest.mocked(images.pickQrImage).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const f = await mount(operation);
    expect(tree!.root.findAllByType(Camera)).toHaveLength(0);
    await act(async () => f.button('Ảnh QR').props.onPress());
    expect(images.pickQrImage).toHaveBeenCalledTimes(1);
    await act(async () => f.button('Bật camera').props.onPress());
    expect(tree!.root.findAllByType(Camera)).toHaveLength(0);
    await act(async () => finish(undefined));
    expect(tree!.root.findAllByType(Camera)).toHaveLength(0);
    expect(images.decodeQrImage).not.toHaveBeenCalled();
    expect(PermissionsAndroid.request).not.toHaveBeenCalled();
    expect(f.onScan).not.toHaveBeenCalled();
    await act(async () => f.button('Bật camera').props.onPress());
    expect(tree!.root.findAllByType(Camera)).toHaveLength(1);
  },
);

test.each(['inbound', 'outbound'] as const)(
  '%s active camera pauses for image selection and routes decoded image only once',
  async (operation) => {
    let finish!: (value: Awaited<ReturnType<typeof images.pickQrImage>>) => void;
    jest.mocked(images.pickQrImage).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const imageCode = 'HN1|SKU=IMAGE-SKU|ITEM=IMAGE-UNIQUE';
    jest
      .mocked(images.decodeQrImage)
      .mockResolvedValueOnce({ code: imageCode, format: 'qr' });
    const f = await mount(operation);
    await act(async () => f.button('Bật camera').props.onPress());
    const oldRead = tree!.root.findByType(Camera).props.onReadCode;
    await act(async () => f.button('Ảnh QR').props.onPress());
    expect(tree!.root.findAllByType(Camera)).toHaveLength(0);
    await act(async () =>
      oldRead({
        nativeEvent: { codeStringValue: 'LATE-CAMERA-FRAME', codeFormat: 'qr' },
      }),
    );
    expect(f.onScan).not.toHaveBeenCalled();
    await act(async () => finish({ uri: 'file:///owned/picked-image.jpg', type: 'image/jpeg' }));
    expect(f.onScan.mock.calls).toEqual([[imageCode, 'CAMERA']]);
    expect(images.decodeQrImage).toHaveBeenCalledTimes(1);
    expect(tree!.root.findAllByType(Camera)).toHaveLength(1);
  },
);

test.each(['inbound', 'outbound'] as const)(
  '%s pending-owner callback cannot silently grant activation after the owner becomes idle',
  async (operation) => {
    const f = await mount(operation, true);
    expect(f.button('Bật camera').props.disabled).toBe(true);
    await act(async () => f.button('Bật camera').props.onPress());
    expect(tree!.root.findAllByType(Camera)).toHaveLength(0);
    await act(async () => tree!.update(f.element(false)));
    expect(tree!.root.findAllByType(Camera)).toHaveLength(0);
    await act(async () => f.button('Bật camera').props.onPress());
    expect(tree!.root.findAllByType(Camera)).toHaveLength(1);
    expect(f.onScan).not.toHaveBeenCalled();
  },
);
