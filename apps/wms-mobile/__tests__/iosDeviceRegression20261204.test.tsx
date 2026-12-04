import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {NativeModules, Platform, Pressable, StyleSheet, TextInput} from 'react-native';
import {launchImageLibrary} from 'react-native-image-picker';
import {ThemeProvider} from '../src/theme/ThemeProvider';
import {useTheme} from '../src/theme/ThemeProvider';
import {Button} from '../src/ui/Button';
import {ScannerTextInput} from '../src/ui/ScannerTextInput';
import {UI_KIT_COLORS} from '../src/theme/uiKitV3';
import {ScannerCamera} from '../src/scanner/ScannerCamera';
import {pickQrImage, decodeQrImage} from '../src/features/scan/imageQrScanner.ios';
import {IMAGE_CODE_NOT_FOUND} from '../src/features/scan/imageQrScannerNative';
import {pickP12Attachment} from '../src/native/p12AttachmentPicker.ios';

jest.mock('react-native-camera-kit', () => {
  const react = require('react');
  return {Camera: react.forwardRef((props: object, ref: unknown) => react.createElement('NativeCameraEvidence', {...props, ref})), CameraType: {Back:'back', Front:'front'}};
});

const os = Object.getOwnPropertyDescriptor(Platform, 'OS');
const setOs = (value: string) => Object.defineProperty(Platform, 'OS', {configurable:true, value});
const mount = async (element: React.ReactElement) => {
  let tree!: Renderer.ReactTestRenderer;
  await act(async()=>{tree=Renderer.create(<ThemeProvider>{element}</ThemeProvider>);});
  return tree;
};
afterAll(()=>{if(os)Object.defineProperty(Platform,'OS',os);});
afterEach(()=>jest.clearAllMocks());

test('iOS scanner fills its frame and starts essential barcode metadata immediately', async()=>{
  setOs('ios');
  const onRead=jest.fn();
  const tree=await mount(<ScannerCamera scanBarcode onReadCode={onRead} />);
  const camera=tree.root.findByType('NativeCameraEvidence' as any);
  expect(camera.props.resizeMode).toBe('cover');
  expect(camera.props.iOsDeferredStart).toBe(false);
  const event={nativeEvent:{codeStringValue:'OPTICAL-UNIT-FIXTURE',codeFormat:'qr'}};
  act(()=>camera.props.onReadCode(event));
  expect(onRead).toHaveBeenCalledTimes(1);
  expect(onRead).toHaveBeenCalledWith(event);
  act(()=>tree.unmount());
});

test('Android scanner retains its caller policy', async()=>{
  setOs('android');
  const tree=await mount(<ScannerCamera scanBarcode resizeMode="contain" />);
  const camera=tree.root.findByType('NativeCameraEvidence' as any);
  expect(camera.props.resizeMode).toBe('contain');
  expect(camera.props.iOsDeferredStart).toBeUndefined();
  act(()=>tree.unmount());
});

test('disabled primary action keeps disabled paint even when its owner supplies brand paint', async()=>{
  setOs('ios');
  const tree=await mount(<Button label="Kiểm tra phiếu" disabled style={{backgroundColor:'#005b72'}} onPress={jest.fn()} />);
  const press=tree.toJSON() as Renderer.ReactTestRendererJSON;
  const style=StyleSheet.flatten(press.props.style);
  expect(style.backgroundColor).toBe(UI_KIT_COLORS['action.disabled.bg']);
  expect(press.props.accessibilityState.disabled).toBe(true);
  act(()=>tree.unmount());
});

test('iOS note input has an explicit visible placeholder and retains editing callbacks', async()=>{
  setOs('ios');
  let placeholder: string|undefined;
  function Field(){placeholder=useTheme().field.placeholder;return <ScannerTextInput multiline placeholder="Ghi chú" onChangeText={changed}/>;}
  const changed=jest.fn();
  const tree=await mount(<Field />);
  const input=tree.root.findByType(TextInput);
  expect(input.props.placeholderTextColor).toBe(placeholder);
  expect(input.props.allowFontScaling).toBe(false);
  act(()=>input.props.onChangeText('Nội dung kiểm thử'));
  expect(changed).toHaveBeenCalledWith('Nội dung kiểm thử');
  act(()=>tree.unmount());
});

test('iPhone image selection requests compatible bounded photos and drops unrelated metadata', async()=>{
  setOs('ios');
  NativeModules.HNImageQrScanner={decode:jest.fn()};
  (launchImageLibrary as jest.Mock).mockResolvedValueOnce({assets:[{uri:'file:///tmp/qr-proof.jpg',type:'image/jpeg',fileName:'private-name.jpg',latitude:1}]});
  await expect(pickQrImage()).resolves.toEqual({uri:'file:///tmp/qr-proof.jpg',type:'image/jpeg'});
  expect(launchImageLibrary).toHaveBeenCalledWith(expect.objectContaining({assetRepresentationMode:'compatible',maxWidth:4096,maxHeight:4096,includeBase64:false,includeExtra:false}));
});

test('cancelling photo selection produces no decoder result or error', async()=>{
  setOs('ios');
  const decode=jest.fn();NativeModules.HNImageQrScanner={decode};
  (launchImageLibrary as jest.Mock).mockResolvedValueOnce({didCancel:true});
  await expect(pickQrImage()).resolves.toBeUndefined();
  expect(decode).not.toHaveBeenCalled();
});

test('native photo errors never expose private paths as app messages', async()=>{
  setOs('ios');
  NativeModules.HNImageQrScanner={decode:jest.fn().mockRejectedValue(new Error('private file:///tmp/customer-photo.jpg'))};
  await expect(decodeQrImage({uri:'file:///tmp/qr-proof.jpg',type:'image/jpeg'})).rejects.toThrow(IMAGE_CODE_NOT_FOUND);
});

test('iPhone avatar uses a compatible photo export instead of the document picker', async()=>{
  setOs('ios');
  const documents=jest.fn();NativeModules.P12Documents={pickAttachment:documents};
  (launchImageLibrary as jest.Mock).mockResolvedValueOnce({assets:[{uri:'file:///tmp/avatar.jpg',type:'image/jpeg',fileName:'photo.HEIC',fileSize:2048}]});
  const selection=await pickP12Attachment(['image/jpeg','image/png']);
  expect(selection?.file).toEqual({uri:'file:///tmp/avatar.jpg',type:'image/jpeg',name:expect.stringMatching(/\.jpe?g$/i)});
  expect(documents).not.toHaveBeenCalled();
  expect(launchImageLibrary).toHaveBeenCalledWith(expect.objectContaining({assetRepresentationMode:'compatible',maxWidth:2048,maxHeight:2048}));
});

test('PDF selection keeps its original native document contract', async()=>{
  setOs('ios');
  const documents=jest.fn().mockResolvedValue({uri:'file:///tmp/document.pdf',name:'document.pdf',mime:'application/pdf',bytes:1024});
  NativeModules.P12Documents={pickAttachment:documents,cancelAttachmentPick:jest.fn()};
  await expect(pickP12Attachment(['application/pdf'])).resolves.toEqual({file:{uri:'file:///tmp/document.pdf',name:'document.pdf',type:'application/pdf'},bytes:1024});
  expect(documents).toHaveBeenCalledWith(['application/pdf']);
  expect(launchImageLibrary).not.toHaveBeenCalled();
});


test('iOS QR diagnostics keep only known codes and never private native fields', async()=>{
  setOs('ios');
  NativeModules.HNImageQrScanner={decode:jest.fn().mockRejectedValue({code:'QR_IMAGE_DECODE_FAILED',message:'/private/customer.jpg',nativeStackIOS:'PRIVATE',userInfo:{decoderDomain:'VISION',decoderCode:9,uri:'/private/customer.jpg'}})};
  let failure:any;
  try{await decodeQrImage({uri:'file:///tmp/qa-qr.png',type:'image/png'});}catch(error){failure=error;}
  expect(failure.message).toBe(IMAGE_CODE_NOT_FOUND);
  expect(failure.code).toBe('QR_IMAGE_DECODE_FAILED');
  expect(failure.decoderDiagnostic).toEqual({domain:'VISION',code:9});
  expect(JSON.stringify(failure)).not.toContain('/private/');
  expect(JSON.stringify(failure)).not.toContain('PRIVATE');
});
