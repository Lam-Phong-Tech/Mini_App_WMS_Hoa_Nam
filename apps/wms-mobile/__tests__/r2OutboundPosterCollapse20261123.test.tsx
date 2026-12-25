/** R2 renderer/interaction regression, not native Yoga geometry or pixel proof. */
import React, {useState} from 'react';
import Renderer, {act} from 'react-test-renderer';
import {AppState, Image, PermissionsAndroid, Platform, StyleSheet} from 'react-native';
import {Camera} from 'react-native-camera-kit';
import {AppProviders} from '../src/app/App';
import {BusinessScanScreen, type ScanFeedback} from '../src/features/scan/BusinessScanScreen';
import {P04ScanPresentation} from '../src/features/inbound/P04ScanPresentation';
import type {P04ViewState} from '../src/features/inbound/p04View';
import {Button} from '../src/ui/Button';
import {CodeInput} from '../src/ui/CodeInput';
import {scannerAssets} from '../src/theme/scannerAssets';
import {setTierCheckForTesting, resetTierCheckForTesting} from '../src/services/wms/tierCheck';

let tree: Renderer.ReactTestRenderer | undefined;
const originalAppState = AppState.currentState;
beforeEach(() => {
  jest.useFakeTimers();
  jest.replaceProperty(Platform, 'OS', 'android');
  AppState.currentState = 'active';
  jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
  jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue('granted');
  setTierCheckForTesting({status: 'matched', expected: 'dev-test'});
});
afterEach(async () => {
  await act(async () => tree?.unmount());
  tree = undefined;
  resetTierCheckForTesting();
  jest.restoreAllMocks();
  AppState.currentState = originalAppState;
  jest.clearAllTimers();
  jest.useRealTimers();
});

function button(label: string) {
  const found = tree!.root.findAllByType(Button).find(n => n.props.label === label);
  expect(found).toBeDefined();
  return found!;
}
function frameStyle() {
  return StyleSheet.flatten(tree!.root.findByProps({testID: 'p04-camera-frame'}).props.style);
}
function assertManualFrame() {
  expect(frameStyle()).toMatchObject({width: '100%', height: 40, minHeight: 0});
  expect(frameStyle().aspectRatio).toBeUndefined();
}
function assertClosedFrame() {
  expect(frameStyle()).toMatchObject({width: '100%', aspectRatio: 16 / 9, minHeight: 200});
  expect(frameStyle().height).toBeUndefined();
}

test('R2 outbound rejection-return and manual collapse keep the static poster out of frame sizing', async () => {
  const raw = 'QA-R2-OFFLINE-INVALID';
  const rejectedAttempt = jest.fn();
  const onBack = jest.fn(), onDone = jest.fn();
  function OwnerBoundary() {
    const [view, setView] = useState<P04ViewState>({});
    const [attempts, setAttempts] = useState<{raw: string; at: number; kind: 'invalid'; reason: string}[]>([]);
    const [rejected, setRejected] = useState(false);
    // The owner boundary is isolated: no resolver, storage, SAVE or stock API.
    // A rejection replaces the scanner; return remounts the real scanner using
    // the view state it emitted, as the outbound rejection/detail route does.
    if (rejected) return <Button label="Quét mã khác" onPress={() => setRejected(false)} />;
    return <BusinessScanScreen title="Xuất kho" documentName="PX-R2-OFFLINE"
      sessionLabel="Phiếu xuất đang quét" stepLabel="Bước 2/3" layout="board" scannedCount={0}
      onBack={onBack} onDone={onDone}
      p05Context={{planned: 1, codes: [], attempts, viewState: view,
        onViewChange: patch => setView(current => ({...current, ...patch}))}}
      onScan={async (code, source): Promise<ScanFeedback> => {
        rejectedAttempt(code, source);
        setAttempts([{raw: code, at: 0, kind: 'invalid', reason: 'QA code rejected'}]);
        setRejected(true);
        return {accepted: false, retained: false, message: 'QA code rejected'};
      }} />;
  }
  await act(async () => { tree = Renderer.create(<AppProviders><OwnerBoundary /></AppProviders>); });
  assertClosedFrame();
  expect(tree!.root.findAllByType(Camera)).toHaveLength(0);
  await act(async () => button('Nhập tay').props.onPress());
  assertManualFrame();
  await act(async () => tree!.root.findByType(CodeInput).props.onChangeText(raw));
  await act(async () => button('Kiểm tra mã').props.onPress());
  expect(tree!.root.findAllByType(BusinessScanScreen)).toHaveLength(0);
  expect(rejectedAttempt.mock.calls).toEqual([[raw, 'MANUAL']]);
  await act(async () => button('Quét mã khác').props.onPress());
  assertManualFrame();
  expect(tree!.root.findByType(CodeInput).props.value).toBe(raw);
  await act(async () => tree!.root.findAllByProps({accessibilityLabel: 'Thu gọn nhập tay'})[0].props.onPress());
  assertClosedFrame();
  expect(tree!.root.findAllByType(CodeInput)).toHaveLength(0);
  expect(tree!.root.findAllByType(Camera)).toHaveLength(0);
  const presentation = tree!.root.findByType(P04ScanPresentation);
  expect(presentation.props).toMatchObject({manual: false, codeCount: 0, quantity: 0, planned: 1});
  expect(presentation.props.attempts).toEqual([{raw, at: 0, kind: 'invalid', reason: 'QA code rejected'}]);
  expect(JSON.stringify(tree!.toJSON())).toContain('Mã đã quét');
  expect(JSON.stringify(tree!.toJSON())).toContain(raw);
  // Repeat the actual controls: declared manual full width/40dp and the
  // normal16:9 frame must remain independent of poster intrinsic dimensions.
  await act(async () => button('Nhập tay').props.onPress());
  assertManualFrame();
  await act(async () => tree!.root.findAllByProps({accessibilityLabel: 'Thu gọn nhập tay'})[0].props.onPress());
  assertClosedFrame();
  expect(rejectedAttempt).toHaveBeenCalledTimes(1);
  expect(PermissionsAndroid.request).not.toHaveBeenCalled();
  expect(onBack).not.toHaveBeenCalled();expect(onDone).not.toHaveBeenCalled();
  const poster = tree!.root.findAllByType(Image).find(n => n.props.source === scannerAssets.outboundScanSample)!;
  expect(poster).toBeDefined();
  expect(poster.props.resizeMode).toBe('cover');
  // Image.android.js prepends the resolved asset dimensions before caller style.
  // Inspect that effective merge, not only the Jest-mocked outer Image props.
  const imageStyle = StyleSheet.flatten([{width: 319, height: 201}, poster.props.style]);
  expect(imageStyle).toMatchObject({position: 'absolute', top: 0, right: 0, bottom: 0, left: 0});
  expect(imageStyle.width).toBe('100%');
  expect(imageStyle.height).toBe('100%');
});

test.each([
  {operation: 'outbound' as const, asset: scannerAssets.outboundScanSample, width: 319, height: 201},
  {operation: 'inbound' as const, asset: scannerAssets.warehouseMain, width: 3840, height: 2160},
])('R2 $operation poster overrides native intrinsic dimensions in closed/manual/closed modes', async ({operation, asset, width, height}) => {
  const noop = () => undefined;
  const screen = (manual: boolean) => <AppProviders><P04ScanPresentation
    operation={operation} manual={manual} attempts={[]} codeCount={0} quantity={0}
    filter="all" all={false} busy={false} tools={null} footer={null}
    onBack={noop} onFilter={noop} onAll={noop} onContext={noop}
  /></AppProviders>;
  await act(async () => { tree = Renderer.create(screen(false)); });
  let previousFrame = tree!.root.findByProps({testID: 'p04-camera-frame'});
  let previousManual = false;
  for (const manual of [false, true, false]) {
    await act(async () => tree!.update(screen(manual)));
    const frame = tree!.root.findByProps({testID: 'p04-camera-frame'});
    // Native53 retained the old ratio when a mounted frame changed mode;
    // a fresh manual frame after rejection measured correctly on the device.
    // Reset only this visual container on a mode change, retaining its owner.
    if (manual === previousManual) expect(frame).toBe(previousFrame);
    else expect(frame).not.toBe(previousFrame);
    previousFrame = frame;
    previousManual = manual;
    if (manual) assertManualFrame(); else assertClosedFrame();
    const poster = tree!.root.findAllByType(Image).find(n => n.props.source === asset)!;
    expect(poster).toBeDefined();
    expect(poster.props.resizeMode).toBe('cover');
    // Native single-source Image.android.js:233-237 merges intrinsic dimensions,
    // then base styles, then caller style. This models that source contract;
    // it does not render native Image/Yoga or establish measured frame geometry.
    const effectiveStyle = StyleSheet.flatten([
      {width, height},
      {overflow: 'hidden'},
      poster.props.style,
    ]);
    expect(effectiveStyle).toMatchObject({
      position: 'absolute', top: 0, right: 0, bottom: 0, left: 0,
      width: '100%', height: '100%',
    });
  }
});
