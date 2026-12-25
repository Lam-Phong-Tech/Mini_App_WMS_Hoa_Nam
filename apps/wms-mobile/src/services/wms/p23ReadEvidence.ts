import type {ApiResponse} from '../../api/client';
import {BUILD_PROFILE} from '../../config/buildProfile';
import {createLogger} from '../../logging/logger';
import {AppError} from '../../errors/AppError';
const log=createLogger({minLevel:'info'});
const V3='mini-app-p23-read-v3',V4='mini-app-p23-read-v4';
const R2='p23-session-evidence-r2',R3='p23-session-evidence-r3';
const uuid=(v:unknown)=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)?v:null;
/** Transport and already-checked contract metadata only, not payload acceptance or any historical field. */
export function p23ReadMetadata(path:string,response:ApiResponse<unknown>,meta:Record<string,unknown>,contract:unknown,requested:unknown,requestedRevision?:unknown){
  const family=path==='/api/v1/mini-app/scan-sessions'?'P23_LIST'
    :/^\/api\/v1\/mini-app\/history\/scan-sessions\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(path)?'P23_DETAIL':null;
  if(!family||response.status!==200||(contract!==V3&&contract!==V4))return null;
  let header:unknown;try{header=response.header?.('x-request-id');}catch{header=undefined;}
  return {family,httpStatus:response.status,requestId:uuid(header),bodyRequestId:uuid(meta.request_id),
    responseContract:contract,envelopeContract:typeof meta.contract==='string'&&[V3,V4,'mini-app-p08-v1'].includes(meta.contract)?meta.contract:null,
    requestContractHeaderSent:requested===V4,requestedContract:requested===V4?V4:null,
    responseRevision:contract===V4&&[R2,R3].includes(String(family==='P23_DETAIL'?meta.p23_revision:meta.revision))?String(family==='P23_DETAIL'?meta.p23_revision:meta.revision):null,
    revisionSupported:contract===V4&&[R2,R3].includes(String(family==='P23_DETAIL'?meta.p23_revision:meta.revision)),
    ...(requestedRevision===R3?{requestedRevision:R3}:{}),
    v4Advertised:contract===V4,payloadOrFieldAcceptanceClaimed:false};
}
export type P23ReadReceipt=ReturnType<typeof p23ReadMetadata>;
export function logP23ReadMetadata(path:string,response:ApiResponse<unknown>,meta:Record<string,unknown>,contract:unknown,requested:unknown,requestedRevision?:unknown){
  const receipt=p23ReadMetadata(path,response,meta,contract,requested,requestedRevision);
  if(BUILD_PROFILE==='dev-test')try{if(receipt)log.info('P23_READ_CONTRACT_RECEIVED',receipt);}catch{/* Read unaffected. */}
  return receipt;
}
/** Schema decode is a separate phase from transport and from native visual acceptance. */
export function logP23PayloadValidated(receipt:P23ReadReceipt|undefined,records:number){
  if(BUILD_PROFILE!=='dev-test'||!receipt||!Number.isSafeInteger(records)||records<0)return;
  try{log.info('P23_READ_PAYLOAD_VALIDATED',{...receipt,recordsDecoded:records,schemaValidationPassed:true,nativeVisualAcceptanceClaimed:false});}
  catch{/* Diagnostics cannot change a read outcome. */}
}
/** DEV diagnostics of an already-decoded GET. No keyword, cursor, person,
 * document payload, headers, credentials or unvalidated free text are logged. */
export function logP23FilterRead(receipt:P23ReadReceipt|undefined,
  query:Record<string,string|number>,meta:Record<string,unknown>,
  rows:readonly {id:string;status:string|null;sourceType:string|null}[],statuses:readonly string[]){
  if(BUILD_PROFILE!=='dev-test'||!receipt||receipt.family!=='P23_LIST')return;
  const code=(v:unknown)=>typeof v==='string'&&/^[A-Z_]{1,32}$/.test(v)?v:null;
  const date=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v:null;
  const count=(v:unknown)=>Number.isSafeInteger(v)&&Number(v)>=0?v:null;
  try{log.info('P23_FILTER_READ_VALIDATED '+JSON.stringify({...receipt,
    query:{source:code(query.source_type)??'ALL',status:code(query.status)??'ALL',
      dateMode:code(query.date_mode),from:date(query.from),to:date(query.to),
      searchPresent:typeof query.keyword==='string'&&!!query.keyword,
      page:count(query.page),cursorPresent:typeof query.cursor==='string'},
    total:count(meta.total),availableTotal:count(meta.availableTotal),hasMore:meta.hasMore===true,
    scopedStatuses:statuses.filter(x=>x==='COMPLETED'),
    rows:rows.map(row=>({id:uuid(row.id),status:code(row.status),source:code(row.sourceType)})),
    schemaValidationPassed:true,nativeVisualAcceptanceClaimed:false}));}
  catch{/* Diagnostics cannot change a read outcome. */}
}
/** Fixed check labels only, for diagnosing rejected legacy variants without exporting data. */
export function logP23PayloadRejected(receipt:P23ReadReceipt|undefined,error:unknown){
  if(BUILD_PROFILE!=='dev-test'||!receipt||!(error instanceof AppError))return;
  const cause=error.cause&&typeof error.cause==='object'?error.cause as Record<string,unknown>:{};
  const known=['SCHEMA','ACTOR','RECORDER','SCAN_TIME','OWNER_LINK','BATCH_FIELDS','NULL_METRIC_REASON','RESOLVED_REFERENCE'];
  const check=error.code==='P23_PROJECTION_INVALID'?'BASE_PROJECTION'
    :error.code==='P23_V4_EVIDENCE_INVALID'&&typeof cause.p23SourceCheck==='string'&&known.includes(cause.p23SourceCheck)?cause.p23SourceCheck:null;
  if(!check)return;
  try{log.info('P23_READ_SCHEMA_REJECTED',{...receipt,sourceCheck:check,schemaValidationPassed:false,nativeVisualAcceptanceClaimed:false});}
  catch{/* Never change the original read failure. */}
}
