import React,{useEffect,useRef,useState} from 'react';
import {NativeModules,View,Keyboard,findNodeHandle,useWindowDimensions,type LayoutChangeEvent} from 'react-native';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import {ThemeProvider} from '../../src/theme/ThemeProvider';
import {ScannerNativeText as Text} from '../../src/ui/ScannerNativeText';
import {ScannerTextInput} from '../../src/ui/ScannerTextInput';
import {Button} from '../../src/ui/Button';
import {P04LockedField} from '../../src/features/inbound/P04LockedField';
import {P09Action,P09Dialog,p09} from '../../src/features/warranty/P09Presentation';
import {HN_UI,UI_KIT_COLORS} from '../../src/theme/uiKitV3';
import {LoginScreen} from '../../src/features/auth/LoginScreen';
import {ForgotPasswordLink} from '../../src/features/auth/ForgotPasswordLink';
import {decodeQrImage} from '../../src/features/scan/imageQrScanner.ios';
import {hashAttachmentFile} from '../../src/services/wms/warrantyWrite';
import {selectedFileMime} from '../../src/native/selectedFileMime';
import {validateAvatarSelection} from '../../src/services/wms/profile';
import {TurboModuleRegistry} from 'react-native';

const stages=['controls','dialog-wide','dialog-narrow','push-policy','device-trust','auth-align','auth-keyboard','vision','file-preflight'] as const;
const evidence=NativeModules.WmsIOSRegressionEvidence as {
  write(stage:string,metrics:object):Promise<boolean>;
  waitForCapture(stage:string):Promise<boolean>;
  prepareQrFixture():Promise<string>;
  notificationPolicy():Promise<Record<string,boolean>>;
  authDeviceProtection():Promise<{readStatus:number;thisDeviceOnly:boolean;notSynchronizable:boolean}>;
  emptyAuthFieldRects():Promise<{fields:{kind:string;frame:{x:number;y:number;width:number;height:number}}[];window:{width:number;height:number};enteredValuesExported:boolean}>;
};
type Metrics=Record<string,any>;

function EvidenceScreen(){
  const window=useWindowDimensions();
  const [step,setStep]=useState(0),[metrics,setMetrics]=useState<Metrics>({});
  const stage=stages[step];
  const passwordRef=useRef<React.ComponentRef<typeof ScannerTextInput>>(null);
  const authSubmissions=useRef(0),authFocusEvents=useRef<{focused:boolean;atMs:number}[]>([]);
  const current=useRef(stage);current.current=stage;
  const written=useRef(new Set<string>());
  const record=(key:string,value:any)=>setMetrics(previous=>({...previous,[key]:value}));
  const layout=(key:string)=>(event:LayoutChangeEvent)=>record(key,event.nativeEvent.layout);

  useEffect(()=>{
    if(stage==='auth-align'){
      let live=true;
      void(async()=>{
        let result=await evidence.emptyAuthFieldRects();
        const laidOut=()=>result.fields.length===2&&result.fields.every(f=>f.frame.width>100&&f.frame.height>=40&&f.frame.y>0);
        for(let i=0;live&&!laidOut()&&i<20;i++){
          await new Promise(resolve=>setTimeout(resolve,100));result=await evidence.emptyAuthFieldRects();
        }
        if(live)record('authFieldRects',result);
      })();return()=>{live=false;};
    }
    if(stage==='file-preflight'){
      void(async()=>{
        const realFetch=globalThis.fetch;let fetchCalls=0;
        const picker=(TurboModuleRegistry.get('ImagePicker')??NativeModules.ImagePicker) as {launchImageLibrary?:unknown}|undefined;
        const checks:Record<string,boolean>={imagePickerNativePresent:typeof picker?.launchImageLibrary==='function',jpgAliasCanonical:selectedFileMime('image/jpg')==='image/jpeg',avatarSelectionAccepted:false,localSourceHashedWithoutFetch:false,nonOwnedSourceRejected:false,nativeHasherOffMainThread:false};
        const detail:{sha256?:string;bytes?:number;errorCode?:string;nativeThreadFlagType?:string;nativeThreadFlagValue?:boolean|number|null}={};
        try{
          const uri=await evidence.prepareQrFixture();
          const native=await NativeModules.P12Documents.hashFile(uri);detail.bytes=native.bytes;
          checks.nativeHasherOffMainThread=native.offMainThread===true;
          detail.nativeThreadFlagType=typeof native.offMainThread;
          detail.nativeThreadFlagValue=[true,false,0,1].includes(native.offMainThread)?native.offMainThread:null;
          globalThis.fetch=(async()=>{fetchCalls++;throw Error('QA preflight never fetches or uploads a file');}) as typeof fetch;
          detail.sha256=await hashAttachmentFile({uri,name:'qa-native.png',type:'image/png'});
          checks.localSourceHashedWithoutFetch=fetchCalls===0;
          const selected=await validateAvatarSelection({file:{uri,name:'qa-native.png',type:'image/png'},bytes:native.bytes});
          checks.avatarSelectionAccepted=selected.mime==='image/png';
          try{await NativeModules.P12Documents.hashFile('file:///outside-owned-caches/qa-denied.pdf');}
          catch(error){checks.nonOwnedSourceRejected=(error as {code?:string})?.code==='P12_FILE_FORBIDDEN';}
        }catch(error){const code=(error as {code?:unknown})?.code;detail.errorCode=typeof code==='string'&&/^P12_[A-Z_]+$/.test(code)?code:'NATIVE_FILE_PREFLIGHT_FAILED';}
        finally{globalThis.fetch=realFetch;}
        record('filePreflight',{checks,...detail,fetchCalls,warehouseRequests:0});
      })();return;
    }
    if(stage==='auth-keyboard'){
      let live=true,firstShown=false,unexpectedHides=0;
      const start=Date.now();
      const shown=Keyboard.addListener('keyboardDidShow',()=>{firstShown=true;});
      const hidden=Keyboard.addListener('keyboardDidHide',()=>{if(firstShown&&live)unexpectedHides++;});
      void (async()=>{
        const wait=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
        await wait(600);
        const cycles=[];
        // One initial request. Wait for the OS event rather than blur/refocus
        // during the simulator keyboard's cold startup animation.
        passwordRef.current?.focus();
        const requested=Date.now();
        while(live&&Date.now()-requested<6000&&!(passwordRef.current?.isFocused()&&Keyboard.isVisible()))await wait(50);
        const firstOpenDelayMs=Date.now()-requested;
        for(let i=0;i<4;i++){
          if(!live)return;
          if(i>0)passwordRef.current?.focus();
          await wait(i===0?1500:600);
          if(!live)return;
          cycles.push({focused:passwordRef.current?.isFocused()===true,keyboardVisible:Keyboard.isVisible(),keyboardHeight:Keyboard.metrics()?.height??0,nativeTag:findNodeHandle(passwordRef.current)});
        }
        record('authKeyboard',{cycles,firstOpenDelayMs,unexpectedHides,authSubmissions:authSubmissions.current,focusEvents:authFocusEvents.current.map(e=>({focused:e.focused,atMs:e.atMs-start}))});
      })();
      return()=>{live=false;shown.remove();hidden.remove();passwordRef.current?.blur();};
    }
    if(stage==='push-policy'){
      void (async()=>{
        const checks=await evidence.notificationPolicy();
        const native=NativeModules.HnNotificationPush;
        const scope={userId:'QA_NATIVE_NO_ACCOUNT',authSessionId:'QA_NATIVE_NO_SESSION'};
        const binding={registrationId:'11111111-1111-4111-8111-111111111111',bindingVersion:1};
        try{
          const pref=await native.activatePreference(scope);
          checks.bridgePreferenceBooleans=typeof pref.enabled==='boolean'&&typeof pref.active==='boolean'&&pref.enabled===true&&pref.active===true;
          checks.bridgeStoreBindingBoolean=(await native.storeBinding({...binding,preference:pref}))===true;
          const off=await native.setPreference({...scope,enabled:false});
          checks.bridgeOffBoolean=off.enabled===false&&off.active===true;
          checks.bridgeOffClearsBinding=(await native.getBinding())===null;
          await native.setPreference({...scope,enabled:true});
          checks.bridgeStalePreferenceRejected=(await native.storeBinding({...binding,preference:pref}))===false;
          await native.deactivatePreference(scope);
          const ended=await native.readPreference(scope);
          checks.bridgeLogoutBoolean=ended.active===false;
        }catch{checks.bridgeNativeMethodsCompleted=false;}
        record('pushPolicy',checks);
      })();return;
    }
    if(stage==='device-trust'){
      void(async()=>{
        const secure=NativeModules.WmsSecureSession;
        const a='a'.repeat(64),b='b'.repeat(64),valueA='QA_NATIVE_TRUST_A_NOT_A_SERVER_CREDENTIAL',valueB='QA_NATIVE_TRUST_B_NOT_A_SERVER_CREDENTIAL';
        const checks:Record<string,boolean>={freshSimulatorNoSession:false,stableUuidV4:false,accountRoundTrip:false,accountsIsolated:false,clearOnlyOwnAccount:false,refreshRetained:false,trustRetainedAfterSessionClear:false,keychainThisDeviceOnly:false,keychainNotSynchronizable:false};
        let before:string|null=null;
        const diagnostic:{readStatus?:number;errorCode?:string;cleanupErrorCode?:string}={};
        const errorCode=(error:unknown)=>{
          const code=(error as {code?:unknown})?.code;
          return typeof code==='string'&&/^(?:DEVICE_(?:IDENTITY_UNAVAILABLE|TRUST_(?:ACCOUNT_INVALID|READ_FAILED|WRITE_FAILED|CLEAR_FAILED))|SECURE_SESSION_(?:READ_FAILED|CLEAR_FAILED))$/.test(code)?code:'NATIVE_QA_FAILURE';
        };
        try{
          before=await secure.getRefreshToken();
          checks.freshSimulatorNoSession=before===null;
          if(before!==null)throw Error('Unexpected session in owned fresh simulator');
          const first=await secure.getDeviceIdentity(),second=await secure.getDeviceIdentity();
          checks.stableUuidV4=first===second&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(first);
          await secure.setDeviceTrust(a,valueA);checks.accountRoundTrip=(await secure.getDeviceTrust(a))===valueA;
          const protection=await evidence.authDeviceProtection();
          diagnostic.readStatus=protection.readStatus;
          checks.keychainThisDeviceOnly=protection.thisDeviceOnly===true;
          checks.keychainNotSynchronizable=protection.notSynchronizable===true;
          await secure.setDeviceTrust(b,valueB);checks.accountsIsolated=(await secure.getDeviceTrust(a))===valueA&&(await secure.getDeviceTrust(b))===valueB;
          await secure.clearDeviceTrust(a);checks.clearOnlyOwnAccount=(await secure.getDeviceTrust(a))===null&&(await secure.getDeviceTrust(b))===valueB;
          checks.refreshRetained=(await secure.getRefreshToken())===before;
          await secure.clearRefreshToken();checks.trustRetainedAfterSessionClear=(await secure.getDeviceTrust(b))===valueB;
        }catch(error){checks.nativeMethodsCompleted=false;diagnostic.errorCode=errorCode(error);
          try{diagnostic.readStatus=(await evidence.authDeviceProtection()).readStatus;}catch{/* No raw native error or credential output. */}
        }
        finally{try{await secure.clearDeviceTrust(a);await secure.clearDeviceTrust(b);}catch(error){checks.cleanupCompleted=false;diagnostic.cleanupErrorCode=errorCode(error);}}
        record('nativeDeviceTrustDiagnostic',diagnostic);
        record('nativeDeviceTrust',checks);
      })();return;
    }
    if(stage!=='vision')return;
    let live=true;
    (async()=>{
      try{
        const uri=await evidence.prepareQrFixture();
        const decoded=await decodeQrImage({uri,type:'image/png'});
        if(live)record('optical',{matched:decoded.code==='HN-IOS-QA-OPTICAL-20261204',format:decoded.format});
      }catch(error){if(live){
        const e=error as {code?:unknown;decoderDiagnostic?:unknown;decoderStage?:unknown};
        const allowed=['QR_IMAGE_INVALID','QR_IMAGE_DECODE_FAILED','QR_IMAGE_UNSUPPORTED','QR_IMAGE_NO_CODE','QA_QR_IMAGE','QA_QR_WRITE'];
        record('optical',{matched:false,errorType:typeof e?.code==='string'&&allowed.includes(e.code)?e.code:'NATIVE_OPTICAL_ERROR',...(['NATIVE_CALL','RESULT'].includes(String(e?.decoderStage))?{decoderStage:e.decoderStage}:{}),...(e?.decoderDiagnostic?{diagnostic:e.decoderDiagnostic}:{})});
      }}
    })();
    return()=>{live=false;};
  },[stage]);

  useEffect(()=>{
    const ready=stage==='controls'
      ? ['field','column','value','line','disabled','forgotRow','forgotLabel'].every(k=>metrics[k])
      : stage==='auth-align'?!!metrics.authFieldRects:stage==='auth-keyboard'?!!metrics.authKeyboard:stage==='push-policy'?!!metrics.pushPolicy:stage==='device-trust'?!!metrics.nativeDeviceTrust:stage==='file-preflight'?!!metrics.filePreflight:stage==='vision'?!!metrics.optical:!!metrics.cancel&&!!metrics.confirm;
    if(!ready||written.current.has(stage))return;
    const timer=setTimeout(async()=>{
      if(current.current!==stage)return;
      written.current.add(stage);
      // Safe-area/layout can settle after the first mounted native fields.
      // Re-read screen-coordinate frames immediately before the screenshot handshake.
      const capturedMetrics=stage==='auth-align'?{...metrics,authFieldRects:await evidence.emptyAuthFieldRects()}:metrics;
      await evidence.write(stage,{schema:'hn-ios-ui-regression-v1',stage,window:{width:window.width,height:window.height,fontScale:window.fontScale},metrics:capturedMetrics,warehouseRequests:0});
      // Advance only after the worker has captured this exact native screen.
      // A fixed delay races cold simctl screenshots and large CI log chunks.
      await evidence.waitForCapture(stage);
      if(step<stages.length-1){setMetrics({});setStep(step+1);}
    },1400);
    return()=>clearTimeout(timer);
  },[stage,metrics,step,window]);

  if(stage==='auth-align')return <LoginScreen loginFn={async()=>{throw Error('QA alignment never authenticates');}}/>;
  if(stage==='auth-keyboard')return <LoginScreen passwordInputRef={passwordRef}
    onPasswordFocusChange={focused=>{authFocusEvents.current.push({focused,atMs:Date.now()});}}
    loginFn={async()=>{authSubmissions.current++;throw Error('QA focus test never authenticates');}}/>;
  return <SafeAreaView style={{flex:1,backgroundColor:HN_UI.surface}}>
    <View style={{padding:14,gap:16}}>
      <Text style={{fontSize:18,lineHeight:24,fontWeight:'700',color:HN_UI.textPrimary}}>Kiểm thử bố cục iOS</Text>
      <Text style={{fontSize:13,lineHeight:19,color:HN_UI.textSecondary}}>QA native · {stage} · không đăng nhập, không gửi nghiệp vụ</Text>
      {stage==='controls'?<>
        <P04LockedField label="Kiểm tra căn giữa" value="Thông tin kiểm thử iOS" icon="home" onLayout={layout('field')}
          valueContainerOnLayout={layout('column')} valueTextProps={{onLayout:layout('value'),onTextLayout:event=>{
            const line=event.nativeEvent.lines[0];if(line)record('line',{y:line.y,height:line.height,width:line.width});
          }}}/>
        <ScannerTextInput placeholder="Nhập ghi chú (nếu có)" multiline style={{minHeight:74,borderWidth:1,borderColor:HN_UI.borderControl,borderRadius:8,padding:10,fontSize:14,lineHeight:20,color:HN_UI.textPrimary}}/>
        <ForgotPasswordLink onPress={()=>{}} onRowLayout={layout('forgotRow')} onLabelLayout={layout('forgotLabel')}/>
        <Button label="Kiểm tra phiếu" disabled style={{backgroundColor:HN_UI.primary}} onPress={()=>{}} onLayout={layout('disabled')}/>
        <Text style={{fontSize:13,color:UI_KIT_COLORS['action.disabled.fg']}}>Nút trên phải dùng nền disabled sáng và chữ đủ tương phản.</Text>
      </>:null}
      {stage==='push-policy'?<Text style={{fontSize:16,color:HN_UI.textPrimary}}>Kiểm tra chặn thông báo sai phiên, sai binding, hết hạn và đã tắt. Không gửi FCM thật.</Text>:null}
      {stage==='device-trust'?<Text style={{fontSize:16,color:HN_UI.textPrimary}}>Kiểm tra kho xác minh thiết bị native bằng dữ liệu giả của simulator. Không gửi email hoặc đăng nhập.</Text>:null}
      {stage==='file-preflight'?<Text style={{fontSize:16,color:HN_UI.textPrimary}}>Kiểm tra MIME JPEG và SHA-256 của bytes tệp native, không gửi tệp lên mạng.</Text>:null}
      {stage==='vision'?<Text style={{fontSize:16,lineHeight:24,color:metrics.optical?.matched?HN_UI.success:HN_UI.textPrimary}}>
        {metrics.optical?.matched?'Vision đã đọc đúng QR từ ảnh pixel thật.':'Đang kiểm tra giải mã ảnh trên iOS…'}
      </Text>:null}
    </View>
    {(stage==='dialog-wide'||stage==='dialog-narrow')?<P09Dialog visible
      title="Xác nhận tiếp nhận · Bước 2/2" message="Kiểm thử hiển thị, không tạo hồ sơ."
      panelMaxWidth={stage==='dialog-narrow'?335:450} onDismiss={()=>{}}
      footer={<View style={p09.actionRow}>
        <P09Action label="Hủy" variant="secondary" style={p09.fill} onPress={()=>{}} onLayout={layout('cancel')}/>
        <P09Action label="Tạo hồ sơ bảo hành" style={p09.fill} onPress={()=>{}} onLayout={layout('confirm')}/>
      </View>}>
      <Text style={p09.text}>Chỉ đo bố cục nút và chữ trên native iOS.</Text>
    </P09Dialog>:null}
  </SafeAreaView>;
}

export function IOSVisualRegression(){
  if(!evidence)throw new Error('HN_IOS_QA_ONLY native module missing');
  return <SafeAreaProvider><ThemeProvider><EvidenceScreen/></ThemeProvider></SafeAreaProvider>;
}
