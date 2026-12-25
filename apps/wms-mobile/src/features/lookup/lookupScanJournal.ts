import {getAppStorage,type KeyValueStorage} from '../../storage/storage';
import {getActiveSession} from '../../auth/session';
import {getCurrentEnvironment} from '../../config/env';
import {BUILD_PROFILE} from '../../config/buildProfile';
import {ownerUuid} from '../../app/ownerNavigation';
import {AppError} from '../../errors/AppError';
import {createWorkShiftIdempotencyKey} from '../../services/wms/workShift';
import type {LookupScanObservation} from '../../scanner/lookupObservation';
import {parseScanPayload} from '../../scanner/scanPayload';

export interface LookupScanScope {
  actorId:string; authSessionId:string; warehouseId:string; origin:string; profile:string;
}
export interface LookupScanBody {
  warehouse_id:string; session_id:string; raw_code:string;
  input_method:LookupScanObservation['inputMethod']; code_type:'QR'|'BARCODE'|null;
  device_timing:{started_at:string;decoded_at:string;ended_at:string};
}
export interface LookupScanIntent {
  schema:'lookup-scan-intent-v1'; scope:LookupScanScope; requestId:string;
  body:LookupScanBody; phase:'PREPARED'|'DISPATCHED'|'UNKNOWN'|'SUCCEEDED'|'REJECTED';
}
export function lookupScanScope():LookupScanScope {
  const s=getActiveSession(),env=getCurrentEnvironment();
  if(!s||!ownerUuid(s.userId)||!ownerUuid(s.authSessionId)||!ownerUuid(s.activeWarehouseId))
    throw new AppError({kind:'auth',code:'LOOKUP_SCOPE_REQUIRED',message:'Cần xác minh tài khoản, phiên và kho trước khi lưu lượt quét.'});
  return {actorId:s.userId!,authSessionId:s.authSessionId!,warehouseId:s.activeWarehouseId!,origin:env.apiBaseUrl,profile:BUILD_PROFILE};
}
export function sameLookupScope(a:LookupScanScope,b:LookupScanScope){
  return (['actorId','authSessionId','warehouseId','origin','profile'] as const).every(k=>a[k]===b[k]);
}
const failure=():never=>{throw new AppError({kind:'config',code:'LOOKUP_JOURNAL_UNREADABLE',message:'Yêu cầu quét đang lưu chưa đọc được. Giữ dữ liệu để đối soát; chưa tạo yêu cầu mới.'});};
const time=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v));
function valid(row:unknown,scope:LookupScanScope):row is LookupScanIntent {
  if(!row||typeof row!=='object')return false;
  const r=row as LookupScanIntent,b=r.body;
  return r.schema==='lookup-scan-intent-v1'&&!!r.scope&&sameLookupScope(r.scope,scope)&&ownerUuid(r.requestId)
    &&Object.keys(r.scope).sort().join(',')==='actorId,authSessionId,origin,profile,warehouseId'
    &&!!b&&b.warehouse_id===scope.warehouseId&&ownerUuid(b.session_id)
    &&Object.keys(b).sort().join(',')==='code_type,device_timing,input_method,raw_code,session_id,warehouse_id'
    &&typeof b.raw_code==='string'&&b.raw_code.trim().length>0&&b.raw_code.length<=512
    &&['CAMERA','MANUAL','IMAGE'].includes(b.input_method)&&[null,'QR','BARCODE'].includes(b.code_type)
    &&!!b.device_timing&&Object.keys(b.device_timing).sort().join(',')==='decoded_at,ended_at,started_at'&&Object.values(b.device_timing).every(time)
    &&Date.parse(b.device_timing.started_at)<=Date.parse(b.device_timing.decoded_at)
    &&b.device_timing.ended_at===b.device_timing.decoded_at
    &&['PREPARED','DISPATCHED','UNKNOWN','SUCCEEDED','REJECTED'].includes(r.phase);
}

/** New namespace only. Finished and uncertain rows survive app updates/logout. */
export function lookupScanJournal(scope:LookupScanScope,store:KeyValueStorage=getAppStorage()) {
  const prefix='lookup-scan/v1/'+[scope.profile,scope.origin,scope.actorId,scope.authSessionId,scope.warehouseId].map(encodeURIComponent).join('/')+'/';
  const pointer=prefix+'current';
  function get(key:string):LookupScanIntent|undefined {
    if(!ownerUuid(key))failure();
    const raw=store.getString(prefix+key);if(raw===undefined)return;
    let row:unknown;try{row=JSON.parse(raw!);}catch{failure();}
    if(!valid(row,scope)||row.requestId!==key)failure();
    return row as LookupScanIntent;
  }
  function load():LookupScanIntent|undefined {
    const key=store.getString(pointer);if(key===undefined){if(store.has(pointer))failure();return;}
    const row=get(key);if(!row)failure();return row;
  }
  function pending():LookupScanIntent[] {
    return store.keys().filter(key=>key.startsWith(prefix)&&ownerUuid(key.slice(prefix.length)))
      .map(key=>get(key.slice(prefix.length))!).filter(row=>!['SUCCEEDED','REJECTED'].includes(row.phase))
      .sort((a,b)=>a.body.device_timing.decoded_at.localeCompare(b.body.device_timing.decoded_at));
  }
  function put(row:LookupScanIntent) {
    if(!valid(row,scope))failure();
    const before=store.getString(prefix+row.requestId);
    if(before!==undefined){
      let old:LookupScanIntent;try{old=JSON.parse(before);}catch{failure();}
      if(!valid(old!,scope)||JSON.stringify(old!.body)!==JSON.stringify(row.body)||old!.requestId!==row.requestId)failure();
      if(['SUCCEEDED','REJECTED'].includes(old!.phase)&&old!.phase!==row.phase)failure();
    }
    const raw=JSON.stringify(row);store.setString(prefix+row.requestId,raw);
    if(store.getString(prefix+row.requestId)!==raw)failure();
    return row;
  }
  return {
    load,
    get,pending,
    select(requestId:string) {
      const row=get(requestId);if(!row)failure();store.setString(pointer,requestId);
      if(store.getString(pointer)!==requestId)failure();return row!;
    },
    prepare(rawCode:string,observation:LookupScanObservation,uuid=createWorkShiftIdempotencyKey,independentOf?:string) {
      const prior=load();
      if(prior&&!['SUCCEEDED','REJECTED'].includes(prior.phase)&&
        !(independentOf===prior.requestId&&['UNKNOWN','DISPATCHED'].includes(prior.phase)))
        throw new AppError({kind:'config',code:'LOOKUP_PENDING_REQUEST',message:'Có lượt quét đang chờ đối soát. Kiểm tra kết quả của lượt đó trước.'});
      if(pending().some(row=>parseScanPayload(row.body.raw_code).dedupeKey===parseScanPayload(rawCode).dedupeKey))
        throw new AppError({kind:'config',code:'LOOKUP_PENDING_SAME_CODE',message:'Mã này đang có lượt chờ đối soát. Mở lượt gốc để kiểm tra kết quả; chưa gửi lại mã này.'});
      const row=put({schema:'lookup-scan-intent-v1',scope:{...scope},requestId:uuid(),phase:'PREPARED',body:{
        warehouse_id:scope.warehouseId,session_id:uuid(),raw_code:rawCode,input_method:observation.inputMethod,code_type:observation.codeType,
        device_timing:{started_at:observation.startedAt,decoded_at:observation.observedAt,ended_at:observation.observedAt},
      }});
      store.setString(pointer,row.requestId);if(store.getString(pointer)!==row.requestId)failure();
      return row;
    },
    phase(requestId:string,phase:LookupScanIntent['phase']) {
      const row=get(requestId);if(!row)failure();
      return put({...row!,phase});
    },
  };
}
