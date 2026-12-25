// Real scanner/guide owners; only native hardware, picker and tier boundaries are offline.
jest.mock('../src/features/scan/imageQrScanner',()=>({supportsImageQrScan:true,pickQrImage:jest.fn(),decodeQrImage:jest.fn()}));
import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import {AppState,PermissionsAndroid,Platform} from 'react-native';
import {Camera} from 'react-native-camera-kit';
import {AppProviders} from '../src/app/App';
import {BusinessScanScreen} from '../src/features/scan/BusinessScanScreen';
import {P15DeviceScreen} from '../src/features/system/P15Screen';
import {Button} from '../src/ui/Button';
import {CodeInput} from '../src/ui/CodeInput';
import {Sheet} from '../src/ui/Sheet';
import * as images from '../src/features/scan/imageQrScanner';
import {clearSession,setSession} from '../src/auth/session';
import {createMemoryBackend,createStorage,setAppStorageForTesting} from '../src/storage/storage';
import {setTierCheckForTesting,resetTierCheckForTesting} from '../src/services/wms/tierCheck';
import {context,deferred,id} from './fixtures/p09Mock';

let tree:Renderer.ReactTestRenderer|undefined;
const originalState=AppState.currentState;
let listeners:Array<(state:string)=>void>;
const scan=jest.fn();
const props={title:'Kiểm tra tồn',documentName:'Tra cứu QR/Barcode',sessionLabel:'Phiên tra cứu tồn',scannedCount:0,onScan:scan,onBack:jest.fn(),onDone:jest.fn(),...{purpose:'LOOKUP' as const}};
const wrap=(p=props)=><AppProviders><BusinessScanScreen {...p}/></AppProviders>;
const button=(label:string)=>tree!.root.findAllByType(Button).find(n=>n.props.label===label);
const guideButton=()=>button('Hướng dẫn camera');
const guide=()=>tree!.root.findAllByType(P15DeviceScreen);
const action=(label:string)=>tree!.root.findAll(n=>n.props.accessibilityRole==='button'&&n.props.accessibilityLabel===label&&typeof n.props.onPress==='function')[0];
async function mount(p=props){await act(async()=>{tree=Renderer.create(wrap(p));});}
beforeEach(()=>{
 jest.clearAllMocks();jest.replaceProperty(Platform,'OS','android');AppState.currentState='active';listeners=[];
 jest.spyOn(AppState,'addEventListener').mockImplementation((_e,fn)=>{listeners.push(fn as (s:string)=>void);return{remove:jest.fn()};});
 jest.spyOn(PermissionsAndroid,'check').mockResolvedValue(true);jest.spyOn(PermissionsAndroid,'request').mockResolvedValue('granted');
 setAppStorageForTesting(createStorage(createMemoryBackend()));setSession(context().session!);setTierCheckForTesting({status:'matched',expected:'dev-test'});
 scan.mockResolvedValue({accepted:true});
});
afterEach(async()=>{
 if(tree)await act(async()=>tree!.unmount());tree=undefined;clearSession();resetTierCheckForTesting();jest.restoreAllMocks();AppState.currentState=originalState;
 expect(global.fetch).not.toHaveBeenCalled();
});

test('idle granted LOOKUP exposes actual guide, stops camera before late frame, and never requests permission',async()=>{
 await mount();expect(tree!.root.findAllByType(Camera)).toHaveLength(1);
 const oldRead=tree!.root.findByType(Camera).props.onReadCode;
 expect(guideButton()).toBeDefined();
 await act(async()=>{guideButton()!.props.onPress();oldRead({nativeEvent:{codeStringValue:'LATE-BEHIND-GUIDE',codeFormat:'qr'}});});
 expect(guide()).toHaveLength(1);expect(guide()[0].props.camera).toBe('granted');expect(tree!.root.findAllByType(Camera)).toHaveLength(0);
 expect(scan).not.toHaveBeenCalled();expect(PermissionsAndroid.request).not.toHaveBeenCalled();
 await act(async()=>action('Kiểm tra lại camera').props.onPress());expect(PermissionsAndroid.request).not.toHaveBeenCalled();
 await act(async()=>button('Đóng hướng dẫn')!.props.onPress());expect(guide()).toHaveLength(0);expect(tree!.root.findAllByType(Camera)).toHaveLength(0);
 await act(async()=>button('Bật camera để quét')!.props.onPress());expect(tree!.root.findAllByType(Camera)).toHaveLength(1);expect(PermissionsAndroid.request).not.toHaveBeenCalled();
});

test('same legacy labels without LOOKUP purpose do not expose a new granted-permission guide',async()=>{
 await mount({...props,purpose:undefined} as any);expect(guideButton()).toBeUndefined();
});

test('manual handoff synchronously fences a saved lookup guide callback and preserves typed code',async()=>{
 await mount();const old=guideButton()!.props.onPress;
 await act(async()=>{button('Nhập tay')!.props.onPress();old();});expect(guide()).toHaveLength(0);
 await act(async()=>tree!.root.findByType(CodeInput).props.onChangeText('UNSENT-LOOKUP-CODE'));
 const sheet=tree!.root.findAllByType(Sheet).find(n=>n.props.title==='Nhập mã thủ công')!;
 await act(async()=>sheet.props.onDismiss());
 await act(async()=>guideButton()!.props.onPress());await act(async()=>button('Đóng hướng dẫn')!.props.onPress());
 await act(async()=>button('Nhập tay')!.props.onPress());expect(tree!.root.findByType(CodeInput).props.value).toBe('UNSENT-LOOKUP-CODE');expect(scan).not.toHaveBeenCalled();
});

test('a pending lookup read blocks old guide callbacks until its result settles',async()=>{
 const pending=deferred<any>();scan.mockReturnValueOnce(pending.promise);await mount();const old=guideButton()!.props.onPress;
 const read=tree!.root.findByType(Camera).props.onReadCode;
 await act(async()=>{read({nativeEvent:{codeStringValue:'OWN-READ',codeFormat:'qr'}});old();});expect(guide()).toHaveLength(0);
 await act(async()=>pending.resolve({accepted:true}));
 expect(scan).toHaveBeenCalledTimes(1);
});

test('picker/decode work fences old guide callbacks without losing scanner ownership',async()=>{
 const pick=deferred<any>(),decode=deferred<any>();jest.mocked(images.pickQrImage).mockReturnValueOnce(pick.promise);jest.mocked(images.decodeQrImage).mockReturnValueOnce(decode.promise);
 await mount();const old=guideButton()!.props.onPress;
 await act(async()=>{action('Chọn ảnh để quét QR').props.onPress();old();});expect(guide()).toHaveLength(0);
 await act(async()=>pick.resolve({uri:'file:///task-qr.png',type:'image/png'}));await act(async()=>old());expect(guide()).toHaveLength(0);
 await act(async()=>decode.resolve({code:'TASK-IMAGE-CODE',format:'qr'}));expect(scan).toHaveBeenCalledTimes(1);
});

test.each(['owner','warehouse','background','paused'] as const)('saved guide callback cannot open after %s invalidation',async mode=>{
 await mount();const old=guideButton()!.props.onPress;
 await act(async()=>{
  if(mode==='owner')setSession({...context().session!,authSessionId:id(91)});
  if(mode==='warehouse')setSession({...context().session!,activeWarehouseId:id(92)});
  if(mode==='background'){AppState.currentState='background';listeners.forEach(fn=>fn('background'));}
  if(mode==='paused')tree!.update(wrap({...props,scanPaused:true} as any));
 });
 await act(async()=>old());expect(guide()).toHaveLength(0);expect(scan).not.toHaveBeenCalled();
});
