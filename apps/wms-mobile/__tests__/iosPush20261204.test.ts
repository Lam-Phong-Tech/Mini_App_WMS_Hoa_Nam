import {NativeModules} from 'react-native';
import {notificationPush} from '../src/native/notificationPush.ios';
import {decodeCapabilities} from '../src/features/notifications/delivery/parse';
import {NotificationDeliveryController} from '../src/features/notifications/delivery/controller';
import type {DeliveryCapabilities,DeliveryService,PushPlatform,NotificationPreferenceSnapshot} from '../src/features/notifications/delivery/types';

const scope={userId:'qa-only',authSessionId:'qa-only-session'};
const binding={registrationId:'11111111-1111-4111-8111-111111111111',bindingVersion:1};
const identity={installationId:'22222222-2222-4222-8222-222222222222',proof:'QA-ONLY-PROOF'};
const cap:DeliveryCapabilities={enabled:true,configurationStatus:'CONFIGURED',projectId:'hoa-nam-scanner-devtest',androidPackage:'vn.info.lptech.wmshoanam',iosBundle:'vn.info.lptech.wmshoanam',platforms:['IOS'],webConfig:{},allowedWebOrigins:[],vapidPublicKey:null,selfTestEnabled:false};
afterEach(()=>{delete NativeModules.HnNotificationPush;jest.clearAllMocks();});

test('iOS never enrolls as Android and fails closed without its native bridge',async()=>{
 expect(notificationPush.platform).toBe('IOS');
 await expect(notificationPush.support()).resolves.toBe('not-configured');
 expect(notificationPush.configurationReady!({...cap,iosBundle:undefined})).toBe(false);
 expect(notificationPush.configurationReady!(cap)).toBe(true);
});
test('iOS refuses a token request until exact server platform and bundle are ready',async()=>{
 const token=jest.fn().mockResolvedValue('QA-ONLY-TOKEN');NativeModules.HnNotificationPush={token};
 await expect(notificationPush.token({...cap,platforms:['ANDROID']})).rejects.toThrow();
 await expect(notificationPush.token({...cap,iosBundle:'foreign'})).rejects.toThrow();
 expect(token).not.toHaveBeenCalled();
 await expect(notificationPush.token(cap)).resolves.toBe('QA-ONLY-TOKEN');
});
test('iOS preference rejects a stale family instead of saving a binding',async()=>{
 const storeBinding=jest.fn();
 NativeModules.HnNotificationPush={activatePreference:jest.fn().mockResolvedValue({...scope,authSessionId:'another',enabled:true,active:true,revision:0}),storeBinding};
 await expect(notificationPush.activatePreference!(scope)).rejects.toThrow();
 expect(storeBinding).not.toHaveBeenCalled();
});
test('capability accepts additive IOS only with exact configured bundle; old Android remains valid',()=>{
 const raw={enabled:true,configuration_status:'CONFIGURED',self_test_enabled:false,project_id:cap.projectId,android_package:cap.androidPackage,public_web_config:{projectId:cap.projectId},allowed_web_origins:[],vapid_public_key:null,platforms:['ANDROID']};
 expect(decodeCapabilities(raw).platforms).toEqual(['ANDROID']);
 expect(()=>decodeCapabilities({...raw,platforms:['IOS']})).toThrow();
 expect(decodeCapabilities({...raw,platforms:['IOS'],ios_bundle:cap.iosBundle}).iosBundle).toBe(cap.iosBundle);
});
function setup(enabled=true){
 let marker:typeof binding|null=null;
 let pref:NotificationPreferenceSnapshot={...scope,enabled,active:true,revision:0};
 let click:(data:unknown)=>void=()=>{};
 const platform:PushPlatform={platform:'IOS',support:jest.fn().mockResolvedValue('granted'),requestPermission:jest.fn().mockResolvedValue('granted'),identity:async()=>identity,token:jest.fn().mockResolvedValue('QA-ONLY-TOKEN'),getBinding:async()=>marker,storeBinding:async b=>{marker=b;return true;},clearBinding:async()=>{marker=null;return true;},activatePreference:async()=>pref,readPreference:async()=>pref,setPreference:async(_s,on)=>{pref={...pref,enabled:on,revision:pref.revision+1};return pref;},onMessage:()=>()=>{},onClick:fn=>{click=fn;return()=>{};},newRequestKey:async()=>identity.installationId};
 const active={exists:true,registrationId:binding.registrationId,bindingVersion:1,active:true,ownership:'OWN' as const,state:'ACTIVE'};
 const service:DeliveryService={capabilities:jest.fn().mockResolvedValue(cap),read:jest.fn().mockResolvedValue(active),register:jest.fn().mockResolvedValue(active),unregister:jest.fn().mockResolvedValue({...active,active:false}),test:jest.fn(),readTest:jest.fn()};
 const effects={preferenceScope:scope,isCurrent:()=>true,onState:jest.fn(),onSignal:jest.fn(),onOpen:jest.fn().mockResolvedValue(undefined)};
 const controller=new NotificationDeliveryController(platform,service,effects);
 return{controller,service,effects,platform,click:(data:unknown)=>click(data)};
}
test('granted iOS restores its own consent and enrolls with IOS, never calls TEST',async()=>{
 const s=setup();await s.controller.refresh();
 expect(s.service.register).toHaveBeenCalledWith(identity,'QA-ONLY-TOKEN',1,'IOS');
 expect(s.service.test).not.toHaveBeenCalled();
 expect(s.effects.onState).toHaveBeenLastCalledWith(expect.objectContaining({phase:'ready',preferenceSupported:true}));
 s.controller.dispose();
});
test('persisted OFF never fetches a token or re-enrolls on refresh',async()=>{
 const s=setup(false);await s.controller.refresh();
 expect(s.platform.token).not.toHaveBeenCalled();expect(s.service.register).not.toHaveBeenCalled();
 expect(s.effects.onState).toHaveBeenLastCalledWith(expect.objectContaining({phase:'off',preferenceEnabled:false}));s.controller.dispose();
});
test('native iOS tap requires matching local/server binding and opens once',async()=>{
 const s=setup();await s.controller.refresh();
 const data={contract:'notification-delivery-v1',delivery_id:'33333333-3333-4333-8333-333333333333',recipient_id:'44444444-4444-4444-8444-444444444444',registration_id:binding.registrationId,binding_version:'1',expires_at:'2026-01-01T00:00:00Z'};
 s.click({...data,binding_version:'2'});await new Promise(r=>setTimeout(r,0));expect(s.effects.onOpen).not.toHaveBeenCalled();
 s.click(data);await new Promise(r=>setTimeout(r,0));s.click(data);await new Promise(r=>setTimeout(r,0));
 expect(s.effects.onOpen).toHaveBeenCalledTimes(1);expect(s.effects.onOpen).toHaveBeenCalledWith(data.recipient_id);s.controller.dispose();
});
