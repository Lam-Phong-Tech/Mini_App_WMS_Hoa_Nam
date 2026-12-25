/** Isolated iOS adapter contracts. These are not Mac builds or real-device evidence. */
import React from 'react';
import Renderer,{act} from 'react-test-renderer';
import {NativeModules,Platform} from 'react-native';
import {readSecureRefreshToken,writeSecureRefreshToken,clearSecureRefreshToken} from '../src/auth/secureRefreshToken.ios';
import {pickP12Attachment} from '../src/native/p12AttachmentPicker.ios';
import {useCameraPermission} from '../src/scanner/useCameraPermission.ios';
import {useNotificationDelivery} from '../src/features/notifications/delivery/useNotificationDelivery.ios';
import {notificationPush} from '../src/native/notificationPush.ios';
import {USER_AGENT,isEdgeBlocked} from '../src/api/userAgent.ios';
import {createDeliveryService} from '../src/features/notifications/delivery/registrationService';
jest.mock('../src/features/notifications/delivery/registrationService',()=>({createDeliveryService:jest.fn()}));
const os=Object.getOwnPropertyDescriptor(Platform,'OS')!;
let tree:Renderer.ReactTestRenderer|undefined;
beforeEach(()=>Object.defineProperty(Platform,'OS',{configurable:true,value:'ios'}));
afterEach(async()=>{if(tree)await act(async()=>tree!.unmount());tree=undefined;delete NativeModules.WmsSecureSession;delete NativeModules.P12Documents;delete NativeModules.WmsMediaPermissions;Object.defineProperty(Platform,'OS',os);});

test('iOS credential persistence fails closed when Keychain bridge is absent',async()=>{
 delete NativeModules.WmsSecureSession;
 await expect(readSecureRefreshToken()).rejects.toMatchObject({code:'SECURE_SESSION_MODULE_UNAVAILABLE'});
});
test('iOS uses the native credential port, preserving acceptance guards and serialized clearing',async()=>{
 let value:string|null=null;const calls:string[]=[];
 NativeModules.WmsSecureSession={getRefreshToken:jest.fn(async()=>value),setRefreshToken:jest.fn(async(v:string)=>{calls.push('set');value=v;}),clearRefreshToken:jest.fn(async()=>{calls.push('clear');value=null;})};
 await writeSecureRefreshToken('test-only-not-a-credential',()=>false);expect(calls).toEqual([]);
 await writeSecureRefreshToken('test-only-not-a-credential');expect(await readSecureRefreshToken()).toBe('test-only-not-a-credential');
 await clearSecureRefreshToken();expect(await readSecureRefreshToken()).toBeUndefined();expect(calls).toEqual(['set','clear']);
});
test('iOS document selection keeps local source bytes/MIME and rejects remote URIs',async()=>{
 const native={pickAttachment:jest.fn(async()=>({uri:'file:///app/tmp/p12-documents/test/doc.pdf',name:'doc.pdf',mime:'application/pdf',bytes:15})),cancelAttachmentPick:jest.fn()};NativeModules.P12Documents=native;
 expect(await pickP12Attachment(['application/pdf'])).toEqual({file:{uri:'file:///app/tmp/p12-documents/test/doc.pdf',name:'doc.pdf',type:'application/pdf'},bytes:15});
 native.pickAttachment.mockResolvedValueOnce({uri:'https://example.invalid/private.pdf',name:'doc.pdf',mime:'application/pdf',bytes:15});
 await expect(pickP12Attachment(['application/pdf'])).rejects.toThrow('Tệp được chọn chưa có thông tin hợp lệ.');
});
test('late iOS picker completion cannot revive an aborted selection',async()=>{
 let finish!:(value:any)=>void;const cancel=jest.fn();NativeModules.P12Documents={pickAttachment:()=>new Promise(resolve=>{finish=resolve;}),cancelAttachmentPick:cancel};
 const stop=new AbortController(),pending=pickP12Attachment(['application/pdf'],stop.signal);stop.abort();
 expect(await pending).toBeUndefined();finish({uri:'file:///app/tmp/doc.pdf',name:'doc.pdf',mime:'application/pdf',bytes:15});expect(cancel).toHaveBeenCalledTimes(1);
});
test('iOS camera reports the actual native permission and respects a permanent denial',async()=>{
 const native={cameraStatus:jest.fn(async()=> 'denied'),requestCamera:jest.fn(async()=> 'blocked')};NativeModules.WmsMediaPermissions=native;
 let value:ReturnType<typeof useCameraPermission>|undefined;
 function Probe(){value=useCameraPermission();return null;}
 await act(async()=>{tree=Renderer.create(<Probe/>);});expect(value?.state).toBe('denied');
 await act(async()=>{await value!.request();});expect(value?.state).toBe('blocked');expect(native.requestCamera).toHaveBeenCalledTimes(1);
});
test('iOS does not send an Android push registration or expose a fake ready state',async()=>{
 let value:ReturnType<typeof useNotificationDelivery>|undefined;
 function Probe(){value=useNotificationDelivery(true,()=>{});return null;}
 await act(async()=>{tree=Renderer.create(<Probe/>);});expect(value?.state.phase).toBe('unavailable');expect(value?.state.selfTestEnabled).toBe(false);
 value!.enable();value!.refresh();value!.selfTest();expect(createDeliveryService).not.toHaveBeenCalled();expect(notificationPush.platform).toBe('IOS');
 expect(await notificationPush.requestPermission()).toBe('not-configured');
});
test('iOS uses its own network identity and retains edge-block distinction',()=>{
 expect(USER_AGENT).toBe('WMSHoaNam-iOS/1.0.132');
 expect(isEdgeBlocked(403,{get:()=>null},{error_code:1010})).toBe(true);
 expect(isEdgeBlocked(403,{get:name=>name==='x-request-id'?'request-test':null},{error_code:'FORBIDDEN'})).toBe(false);
});
