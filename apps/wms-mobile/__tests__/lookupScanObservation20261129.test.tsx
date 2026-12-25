jest.mock('../src/features/scan/imageQrScanner',()=>({supportsImageQrScan:true,pickQrImage:jest.fn(),decodeQrImage:jest.fn()}));
import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import {AppState,PermissionsAndroid,Platform} from 'react-native';
import {Camera} from 'react-native-camera-kit';
import {AppProviders} from '../src/app/App';
import {BusinessScanScreen} from '../src/features/scan/BusinessScanScreen';
import {lookupScanObservation} from '../src/scanner/lookupObservation';
import {Button} from '../src/ui/Button';
import {CodeInput} from '../src/ui/CodeInput';
import {clearSession,setSession} from '../src/auth/session';
import {createMemoryBackend,createStorage,setAppStorageForTesting} from '../src/storage/storage';
import {setTierCheckForTesting,resetTierCheckForTesting} from '../src/services/wms/tierCheck';
import {context} from './fixtures/p09Mock';
import * as images from '../src/features/scan/imageQrScanner';

let tree:Renderer.ReactTestRenderer|undefined;
const originalState=AppState.currentState;
const started=Date.parse('2026-11-29T09:00:00Z'), observed=started+3500;
const scan=jest.fn();
const button=(name:string)=>tree!.root.findAllByType(Button).find(n=>n.props.label===name) ??
  tree!.root.findAll(n=>n.props.accessibilityLabel===name&&typeof n.props.onPress==='function')[0];
async function mount(lookup=true){await act(async()=>{tree=Renderer.create(<AppProviders><BusinessScanScreen
  title="Kiểm tra tồn" purpose={lookup?'LOOKUP':undefined} documentName="QA" sessionLabel="Tra cứu" scannedCount={0}
  onScan={scan} onBack={()=>{}} onDone={()=>{}}/></AppProviders>);});}
beforeEach(()=>{
  jest.clearAllMocks();jest.replaceProperty(Platform,'OS','android');AppState.currentState='active';
  jest.spyOn(PermissionsAndroid,'check').mockResolvedValue(true);
  setAppStorageForTesting(createStorage(createMemoryBackend()));setSession(context().session!);
  setTierCheckForTesting({status:'matched',expected:'dev-test'});scan.mockResolvedValue({accepted:true});
  jest.spyOn(Date,'now').mockReturnValue(started);
});
afterEach(async()=>{
  if(tree)await act(async()=>tree!.unmount());tree=undefined;
  clearSession();resetTierCheckForTesting();jest.restoreAllMocks();AppState.currentState=originalState;
});
test('camera lookup carries original start and decode time once, without client supplied actor',async()=>{
  await mount();jest.spyOn(Date,'now').mockReturnValue(observed);
  const read=tree!.root.findByType(Camera).props.onReadCode;
  await act(async()=>{read({nativeEvent:{codeStringValue:'D033924',codeFormat:'qr'}});read({nativeEvent:{codeStringValue:'D033924',codeFormat:'qr'}});});
  expect(scan).toHaveBeenCalledTimes(1);
  expect(scan.mock.calls[0]).toEqual(['D033924','CAMERA',lookupScanObservation(started,'CAMERA',false,observed,'qr')]);
  expect(scan.mock.calls[0][2]).not.toHaveProperty('actorId');
});
test('manual input is not mislabeled as a physical camera scan',async()=>{
  await mount();await act(async()=>button('Nhập tay').props.onPress());
  await act(async()=>tree!.root.findByType(CodeInput).props.onChangeText('SN-QA-LOOKUP'));
  jest.spyOn(Date,'now').mockReturnValue(observed);
  await act(async()=>button('Kiểm tra mã').props.onPress());
  expect(scan.mock.calls[0]).toEqual(['SN-QA-LOOKUP','MANUAL',lookupScanObservation(started,'MANUAL',false,observed)]);
});
test('image decoding keeps its own provenance while legacy ScanSource remains compatible',async()=>{
  (images.pickQrImage as jest.Mock).mockResolvedValue({uri:'test-image'});
  (images.decodeQrImage as jest.Mock).mockResolvedValue({code:'D033924',format:'QR_CODE'});
  await mount();jest.spyOn(Date,'now').mockReturnValue(observed);
  await act(async()=>button('Chọn ảnh để quét QR').props.onPress());
  expect(scan.mock.calls[0]).toEqual(['D033924','CAMERA',lookupScanObservation(started,'CAMERA',true,observed,'QR_CODE')]);
});
test('other scanner owners keep the existing two argument callback',async()=>{
  await mount(false);
  await act(async()=>tree!.root.findByType(Camera).props.onReadCode({nativeEvent:{codeStringValue:'D033924',codeFormat:'qr'}}));
  expect(scan.mock.calls[0]).toEqual(['D033924','CAMERA']);
});
test('clock reversal stops before a fabricated timestamp can be recorded',()=>{
  expect(()=>lookupScanObservation(started,'CAMERA',false,started-1)).toThrow('Giờ thiết bị đã thay đổi');
});
