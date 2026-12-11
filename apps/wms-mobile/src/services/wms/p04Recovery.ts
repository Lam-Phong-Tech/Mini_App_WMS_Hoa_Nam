import {AppError} from '../../errors/AppError';
import {P03_UUID,type P03Scope,type P03Identity,type P03Receipt} from './p03Drafts';
import type {P04Record} from './p04Inbound';

export const P04_RECOVERY_CONTRACT='mini-app-p04-recovery-v1';
export type P04RecoveryIntent={key:string;version:number;command:'SAVE'|'CANCEL'|'RECORD'|'VALIDATE'|'REVIEW'};
export interface P04RecoveryProof {
  actor_id:string; observer_auth_session_id:string;original_auth_session_id:string;warehouse_id:string;
  document_id:string;scan_session_id:string;operation:'INBOUND';request_id:string;
  command:P04RecoveryIntent['command'];request_version:number;outcome:'UNKNOWN'|'SUCCEEDED'|'READ_ONLY_NOT_RECORDED';
  resolved:boolean;receipt:(P03Receipt&{actor_id:string;auth_session_id:string;committed_at:string})|null;
  document:{document_id:string;scan_session_id:string;actor_id:string;auth_session_id:string;warehouse_id:string;
    operation:'INBOUND';status:'DRAFT'|'CANCELLED'|'RECORDED';version:number;last_request_id:string|null;
    business_document_id:string|null;document_no:string|null};
  record_result:{data:P04Record;receipt:NonNullable<P04RecoveryProof['receipt']>;business_status:string;posted_on_web:boolean}|null;
  read_only:true;mutation_allowed:false;retry:'NONE';cancel_allowed:false;check_result_recorded:false;stock_effect:'NONE';observed_at:string;
}
const obj=(v:unknown):Record<string,unknown>|undefined=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:undefined;
function invalid():never {throw new AppError({kind:'parse',code:'INVALID_P04_RECOVERY_RESPONSE',message:'Kết quả đối soát chưa khớp yêu cầu gốc. Dữ liệu được giữ nguyên; không gửi lại phiếu.'});}
const positive=(v:unknown)=>Number.isSafeInteger(v)&&(v as number)>0;
const instant=(v:unknown)=>typeof v==='string'&&/(Z|[+-]\d\d:\d\d)$/.test(v)&&Number.isFinite(Date.parse(v));

/** Validate the current reader and original intent independently. A read is never replay authority. */
export function parseP04Recovery(body:unknown,observer:P03Scope,original:P03Scope,id:P03Identity,intent:P04RecoveryIntent):P04RecoveryProof {
  const b=obj(body),d=obj(b?.data),meta=obj(b?.meta),draft=obj(d?.document);
  if(b?.success!==true||meta?.contract!=='mini-app-p04-v1'||meta.recovery_contract!==P04_RECOVERY_CONTRACT||!d||!draft)invalid();
  if(observer.actorId!==original.actorId||observer.warehouseId!==original.warehouseId||
    d.actor_id!==original.actorId||d.observer_auth_session_id!==observer.authSessionId||d.original_auth_session_id!==original.authSessionId||
    d.warehouse_id!==original.warehouseId||d.document_id!==id.documentId||d.scan_session_id!==id.scanSessionId||d.operation!=='INBOUND'||
    d.request_id!==intent.key||d.command!==intent.command||d.request_version!==intent.version||
    d.read_only!==true||d.mutation_allowed!==false||d.retry!=='NONE'||d.cancel_allowed!==false||d.check_result_recorded!==false||d.stock_effect!=='NONE'||!instant(d.observed_at))invalid();
  if(draft.document_id!==id.documentId||draft.scan_session_id!==id.scanSessionId||draft.actor_id!==original.actorId||draft.auth_session_id!==original.authSessionId||
    draft.warehouse_id!==original.warehouseId||draft.operation!=='INBOUND'||!positive(draft.version)||!['DRAFT','CANCELLED','RECORDED'].includes(String(draft.status))||
    (draft.document_no!==null&&(typeof draft.document_no!=='string'||!draft.document_no.trim()||draft.document_no.length>200))||
    (draft.business_document_id!==null&&!P03_UUID.test(String(draft.business_document_id)))||
    (draft.last_request_id!==null&&!P03_UUID.test(String(draft.last_request_id))))invalid();
  const receipt=(value:unknown,command:string,key:string,version:number)=>{
    const r=obj(value);
    if(!r||r.actor_id!==original.actorId||r.auth_session_id!==original.authSessionId||r.request_id!==key||r.command!==command||r.version!==version||
      r.document_id!==id.documentId||r.scan_session_id!==id.scanSessionId||r.warehouse_id!==original.warehouseId||r.operation!=='INBOUND'||r.outcome!=='SUCCEEDED'||!instant(r.committed_at))invalid();
  };
  if(['VALIDATE','REVIEW'].includes(intent.command)) {
    if(d.outcome!=='READ_ONLY_NOT_RECORDED'||d.resolved!==true||d.receipt!==null||intent.version>(draft.version as number))invalid();
  } else if(d.outcome==='UNKNOWN') {
    if(d.resolved!==false||d.receipt!==null)invalid();
  } else if(d.outcome==='SUCCEEDED') {
    if(d.resolved!==true||intent.version+1>(draft.version as number))invalid();
    receipt(d.receipt,intent.command,intent.key,intent.version+1);
  } else invalid();
  if(draft.status==='RECORDED') {
    const result=obj(d.record_result),data=obj(result?.data),rr=obj(result?.receipt);
    if(!result||!data||!rr||typeof result.business_status!=='string'||result.posted_on_web!==(result.business_status==='POSTED')||
      data.document_id!==draft.business_document_id||data.draft_id!==id.documentId||data.doc_no!==draft.document_no||data.record_status!=='RECORDED'||
      data.posted!==false||data.stock_effect!=='NONE'||typeof data.status!=='string'||!P03_UUID.test(String(rr.request_id))||rr.request_id!==draft.last_request_id)invalid();
    receipt(rr,'RECORD',rr.request_id as string,draft.version as number);
  } else if(d.record_result!==null)invalid();
  return d as unknown as P04RecoveryProof;
}
