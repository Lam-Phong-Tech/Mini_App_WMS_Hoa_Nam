import {apiClient,type ApiResponse,type RequestOptions} from '../../api/client';
import {AppError} from '../../errors/AppError';
import {ownerUuid} from '../../app/ownerNavigation';
import {lookupScanScope,sameLookupScope,type LookupScanIntent,type LookupScanScope} from '../../features/lookup/lookupScanJournal';
import {requireTierForWrite} from './tierCheck';
import {parseVietnamTimestamp} from '../../time/vietnamTime';
import {createLogger} from '../../logging/logger';
import {BUILD_PROFILE} from '../../config/buildProfile';
const diagnostic=createLogger({minLevel:'info'});

export const LOOKUP_SCAN_CONTRACT='mini-app-lookup-scan-v1';
export const LOOKUP_SCAN_REVISION='lookup-scan-record-r1';
export const LOOKUP_SCAN_PATH='/api/v1/mini-app/scan-sessions/lookup';
export interface LookupScanReceipt {
  state:'SUCCEEDED'|'REJECTED'|'UNKNOWN'|'PROCESSING';request_id:string;
  session_id?:string;event_id?:string|null;warehouse_id?:string;version?:1;
  recorded_at?:string;error_code?:string|null;retry_policy:'CHECK_ONLY';stock_effect:'NONE';
}
export interface LookupScanTarget {type:'SKU'|'ITEM';id:string;skuId:string;}
export interface LookupScanResult {receipt:LookupScanReceipt;target:LookupScanTarget|null;targetUnavailable?:'REDACTED_PERMISSION';intentIsolation?:'lookup-intent-isolation-v1';}
export interface LookupScanClient {request<T>(options:RequestOptions):Promise<ApiResponse<T>>;}
const object=(v:unknown):Record<string,any>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,any>:{};
function ensure(ok:unknown):asserts ok {
  if(!ok)throw new AppError({kind:'parse',code:'LOOKUP_RECEIPT_INVALID',message:'Biên nhận lượt quét chưa khớp yêu cầu gốc. Giữ mã và kiểm tra kết quả.'});
}
export function parseLookupScanResult(response:ApiResponse<unknown>,intent:LookupScanIntent):LookupScanResult {
  const root=object(response.data),meta=object(root.meta),data=object(root.data),r=object(data.receipt),target=data.target;
  ensure([200,201,202].includes(response.status)&&meta.contract===LOOKUP_SCAN_CONTRACT&&meta.revision===LOOKUP_SCAN_REVISION);
  ensure(ownerUuid(meta.request_id)&&r.request_id===intent.requestId&&['SUCCEEDED','REJECTED','UNKNOWN','PROCESSING'].includes(r.state)
    &&r.retry_policy==='CHECK_ONLY'&&r.stock_effect==='NONE');
  const header=response.header?.('x-request-id');if(header!==undefined)ensure(header===meta.request_id);
  ensure(r.session_id===undefined||r.session_id===null||r.session_id===intent.body.session_id);
  ensure(r.warehouse_id===undefined||r.warehouse_id===null||r.warehouse_id===intent.scope.warehouseId);
  const capability=meta.owner_revision==='lookup-shift-owner-r2'&&meta.intent_isolation_contract==='lookup-intent-isolation-v1'
    ?{intentIsolation:'lookup-intent-isolation-v1' as const}:{};
  if(r.state==='UNKNOWN'||r.state==='PROCESSING'){
    ensure(root.success===true&&target===null);return {receipt:{state:r.state,request_id:r.request_id,retry_policy:'CHECK_ONLY',stock_effect:'NONE'},target:null,...capability};
  }
  ensure(r.session_id===intent.body.session_id&&r.warehouse_id===intent.scope.warehouseId&&r.version===1
    &&typeof r.recorded_at==='string'&&parseVietnamTimestamp(r.recorded_at).status==='RECORDED'
    &&(r.error_code===null||typeof r.error_code==='string'&&/^[A-Z0-9_]{1,80}$/.test(r.error_code)));
  const receipt:LookupScanReceipt={state:r.state,request_id:r.request_id,session_id:r.session_id,event_id:r.event_id,
    warehouse_id:r.warehouse_id,version:1,recorded_at:r.recorded_at,error_code:r.error_code,retry_policy:'CHECK_ONLY',stock_effect:'NONE'};
  if(r.state==='REJECTED') {ensure(root.success===false&&r.event_id===null&&target===null);return {receipt,target:null};}
  if(target===null&&meta.target_availability==='REDACTED_PERMISSION'){
    ensure(root.success===true&&ownerUuid(r.event_id)&&r.error_code===null);
    return {receipt,target:null,targetUnavailable:'REDACTED_PERMISSION'};
  }
  const t=object(target),read=object(t.read_target),query=object(read.requiredQuery);
  ensure(root.success===true&&ownerUuid(r.event_id)&&r.error_code===null&&['SKU','ITEM'].includes(t.kind)
    &&ownerUuid(t.id)&&ownerUuid(t.sku_id)&&(t.kind!=='SKU'||t.id===t.sku_id)
    &&read.method==='GET'&&read.url==='/api/v1/mini-app/catalog/'+(t.kind==='ITEM'?'items/':'skus/')+t.id
    &&Object.keys(query).length===1&&query.warehouse_id===intent.scope.warehouseId);
  return {receipt,target:{type:t.kind,id:t.id,skuId:t.sku_id}};
}
export function createLookupScanService({client=apiClient,currentScope=lookupScanScope,preflight=async()=>{await requireTierForWrite();}}:
  {client?:LookupScanClient;currentScope?:()=>LookupScanScope;preflight?:()=>Promise<void>}={}) {
  function guard(intent:LookupScanIntent) {
    const current=currentScope();
    if(!sameLookupScope(current,intent.scope))throw new AppError({kind:'cancelled',code:'LOOKUP_SCOPE_CHANGED',message:'Tài khoản, phiên hoặc kho đã thay đổi. Giữ lượt quét ở phạm vi gốc.'});
    if(current.profile!=='dev-test'||current.origin.replace(/\/+$/,'')!=='https://khohoanamdev.lptech.info.vn')
      throw new AppError({kind:'blocked_by_gate',code:'LOOKUP_DEV_ONLY',message:'Luồng lưu phiên này chỉ mở trên DEV/TEST đã xác minh.'});
  }
  function accept(response:ApiResponse<unknown>,intent:LookupScanIntent) {
    guard(intent);const parsed=parseLookupScanResult(response,intent);
    if(BUILD_PROFILE==='dev-test')diagnostic.info('LOOKUP_SCAN_RECEIPT_VALIDATED',{requestId:intent.requestId,sessionId:intent.body.session_id,
      warehouseId:intent.scope.warehouseId,state:parsed.receipt.state,eventId:parsed.receipt.event_id??null,stockEffect:'NONE',
      transportRequestId:object(object(response.data).meta).request_id,httpStatus:response.status});
    return parsed;
  }
  return {
    async submit(intent:LookupScanIntent,beforeDispatch:()=>void) {
      guard(intent);await preflight();guard(intent);beforeDispatch();
      if(BUILD_PROFILE==='dev-test')diagnostic.info('LOOKUP_SCAN_SUBMIT_INTENT',{requestId:intent.requestId,sessionId:intent.body.session_id,
        actorId:intent.scope.actorId,authSessionId:intent.scope.authSessionId,warehouseId:intent.scope.warehouseId,uiIntentOnly:true});
      const response=await client.request<unknown>({path:LOOKUP_SCAN_PATH,method:'POST',body:intent.body,
        headers:{'X-Lookup-Scan-Contract':LOOKUP_SCAN_CONTRACT,'X-Request-ID':intent.requestId,'Idempotency-Key':intent.requestId},timeoutMs:20000});
      return accept(response,intent);
    },
    async reconcile(intent:LookupScanIntent) {
      guard(intent);
      if(BUILD_PROFILE==='dev-test')diagnostic.info('LOOKUP_SCAN_RECONCILE_INTENT',{requestId:intent.requestId,sessionId:intent.body.session_id,warehouseId:intent.scope.warehouseId});
      const response=await client.request<unknown>({path:LOOKUP_SCAN_PATH+'/requests/'+intent.requestId,method:'GET',
        query:{warehouse_id:intent.scope.warehouseId},headers:{'X-Lookup-Scan-Contract':LOOKUP_SCAN_CONTRACT},timeoutMs:15000});
      return accept(response,intent);
    },
  };
}
export type LookupScanService=ReturnType<typeof createLookupScanService>;
