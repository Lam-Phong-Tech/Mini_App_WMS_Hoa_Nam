import React,{useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {View} from 'react-native';
import {Page} from '../../ui/Page';
import {Text} from '../../ui/Text';
import {Button} from '../../ui/Button';
import {Dialog} from '../../ui/Dialog';
import {BusinessScanScreen} from '../scan/BusinessScanScreen';
import {useHardwareBack} from '../../app/useHardwareBack';
import {toAppError,type AppError} from '../../errors/AppError';
import {createLookupScanService,type LookupScanResult,type LookupScanService} from '../../services/wms/lookupScan';
import {lookupScanJournal,lookupScanScope,sameLookupScope,type LookupScanIntent} from './lookupScanJournal';
import {createLookupScanOwner} from './lookupScanOwner';

export interface LookupScanCompletion {intent:LookupScanIntent;result:LookupScanResult;}
const rejectedMessage=(code?:string|null)=>code==='LOOKUP_DEVICE_TIMING_INVALID'
  ?'Giờ thiết bị chưa phù hợp. Kiểm tra đồng hồ rồi mở lượt quét mới.'
  :code==='LOOKUP_TARGET_NOT_FOUND'||code==='P06_RESOURCE_NOT_FOUND'?'Không tìm thấy sản phẩm phù hợp với mã vừa quét.'
  :code==='P06_PERMISSION_DENIED'?'Tài khoản chưa có quyền tra cứu sản phẩm này.'
  :'Máy chủ chưa chấp nhận lưu lượt quét này. Kiểm tra mã trước khi quét lại.';

export function LookupScanScreen({onBack,onRecorded,service,journal}:{
  onBack():void;onRecorded(value:LookupScanCompletion):void;
  service?:LookupScanService;journal?:ReturnType<typeof lookupScanJournal>;
}) {
  const [initial]=useState(()=>{
    try{return {owner:createLookupScanOwner(service??createLookupScanService(),journal??lookupScanJournal(lookupScanScope()))};}
    catch(error){return {error:toAppError(error)};}
  });
  const [localError,setLocalError]=useState<AppError>();
  useHardwareBack(()=>{onBack();return true;});
  if(!initial.owner)return <Page title="Quét tra cứu" onBack={onBack}>
    <Text>{initial.error?.message??'Chưa khôi phục được lượt quét.'}</Text><Button label="Quay lại" onPress={onBack}/>
  </Page>;
  return <LookupScanOwnerView owner={initial.owner} onBack={onBack} onRecorded={onRecorded} localError={localError} setLocalError={setLocalError}/>;
}
function LookupScanOwnerView({owner,onBack,onRecorded,localError,setLocalError}:{
  owner:ReturnType<typeof createLookupScanOwner>;onBack():void;onRecorded(v:LookupScanCompletion):void;
  localError?:AppError;setLocalError(e:AppError|undefined):void;
}) {
  const state=useSyncExternalStore(owner.subscribe,owner.snapshot),delivered=useRef<string|undefined>(undefined);
  const [confirmIndependent,setConfirmIndependent]=useState(false);
  useEffect(()=>{
    if(state.phase==='SUCCEEDED'&&state.intent&&state.result&&delivered.current!==state.intent.requestId){
      let current=false;try{current=sameLookupScope(lookupScanScope(),state.intent.scope);}catch{}
      if(!current)return;
      delivered.current=state.intent.requestId;onRecorded({intent:state.intent,result:state.result});
    }
  },[state,onRecorded]);
  const run=(fn:()=>Promise<unknown>)=>{setLocalError(undefined);void fn().catch(e=>setLocalError(toAppError(e)));};
  if(state.phase==='IDLE'&&!localError)return <BusinessScanScreen title="Kiểm tra tồn" purpose="LOOKUP"
    documentName="Tra cứu QR/Barcode" sessionLabel="Phiên tra cứu tồn" scannedCount={0} doneLabel="Nhập mã"
    onScan={async(raw,_source,observation)=>{
      if(!observation)return {accepted:false,message:'Chưa có thời điểm nhận mã. Mở lại màn quét để thử lại.'};
      try{await owner.record(raw,observation);}catch(e){return {accepted:false,message:toAppError(e).message};}
    }} onBack={onBack} onDone={onBack}/>;
  const busy=state.phase==='SUBMITTING'||state.phase==='CHECKING';
  const title=busy?(state.phase==='CHECKING'?'Đang kiểm tra kết quả…':'Đang lưu phiên tra cứu…')
    :state.phase==='UNKNOWN'?'Chưa xác định kết quả lưu phiên'
    :state.phase==='REJECTED'?'Chưa lưu được phiên tra cứu'
    :state.phase==='READY'?'Lượt quét chưa được gửi':state.phase==='IDLE'?'Chưa lưu được lượt quét':'Đã lưu phiên tra cứu';
  return <Page title="Phiên tra cứu" onBack={onBack}>
    <Text variant="cardTitle">{title}</Text>
    {state.intent?<View style={{gap:8}}><Text variant="caption">Mã vừa quét</Text><Text selectable>{state.intent.body.raw_code}</Text></View>:null}
    {state.phase==='UNKNOWN'?<Text>Yêu cầu này vẫn được giữ để đối soát. Kiểm tra kết quả để cập nhật biên nhận từ máy chủ.</Text>:null}
    {state.phase==='REJECTED'?<Text>{rejectedMessage(state.result?.receipt.error_code)}</Text>:null}
    {localError||state.error?<Text>{(localError??state.error)?.message}</Text>:null}
    {state.phase==='READY'?<Button label="Lưu lượt quét" onPress={()=>run(owner.submit)}/>:null}
    {state.phase==='UNKNOWN'?<Button label="Kiểm tra kết quả" onPress={()=>run(owner.check)}/>:null}
    {state.phase==='UNKNOWN'&&state.result?.intentIsolation==='lookup-intent-isolation-v1'?<Button label="Giữ lượt chờ, quét mã khác" variant="secondary"
      onPress={()=>setConfirmIndependent(true)}/>:null}
    {state.phase==='UNKNOWN'?owner.pending().filter(row=>row.requestId!==state.intent?.requestId).map(row=><Button
      key={row.requestId} label={'Mở lượt chờ '+row.body.raw_code} variant="secondary" onPress={()=>owner.select(row.requestId)}/>):null}
    {state.phase==='IDLE'&&localError?<Button label="Quay lại màn quét" onPress={()=>setLocalError(undefined)}/>:null}
    {state.phase==='REJECTED'?<Button label="Quét mã khác" onPress={()=>{setLocalError(undefined);owner.next();}}/>:null}
    <Button label="Quay lại tra cứu" variant="secondary" onPress={onBack} disabled={busy}/>
    <Dialog visible={confirmIndependent} title="Giữ lượt chờ để đối soát?" onDismiss={()=>setConfirmIndependent(false)}>
      <Text>Lượt đang chờ vẫn được giữ nguyên và chưa có kết quả cuối. Chỉ quét mã khác cho một lượt tra cứu mới; không gửi lại mã đang chờ.</Text>
      <View style={{gap:12,marginTop:16}}>
        <Button label="Giữ lượt chờ và quét mã khác" onPress={()=>{setConfirmIndependent(false);setLocalError(undefined);owner.defer();}}/>
        <Button label="Tiếp tục đối soát lượt này" variant="secondary" onPress={()=>setConfirmIndependent(false)}/>
      </View>
    </Dialog>
  </Page>;
}
