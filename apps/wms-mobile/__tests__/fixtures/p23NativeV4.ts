/** Isolated R2 examples. Never a production fallback or live acceptance evidence. */
import {id} from './p09Mock';
import {p23BatchFixture,p23DetailFixture,p23MetaFixture} from './p23V3';
import {p23R2Detail} from './p23R2';
import {P23_V4_CONTRACT,P23_V4_REVISION} from '../../src/services/wms/p23V4Projection';
const instant='2026-10-15T03:45:57.000000Z';
const field=(value:unknown,source:string)=>({source,status:value==null?'NOT_RECORDED':'RECORDED'});
function isolatedEvent():any{
 const e=p23R2Detail().events[0];
 return {...e,eventId:id(7),activityId:'SCAN:'+id(7),sessionId:id(6),status:'RESOLVED',acceptanceStatus:'RESOLVED_NOT_ACCEPTED',
  createdAt:instant,occurredAt:instant,scannedAt:null,time:instant,displayCode:'OFFLINE-RAW',codeType:'QR',quantity:null,
  recorderReference:null,resolvedReference:null,relatedDocument:null,
  fieldSources:{...e.fieldSources,createdAt:field(instant,'scan_events.created_at'),occurredAt:field(instant,'scan_events.occurred_at'),
   scannedAt:{...field(null,'scan_events.scanned_at'),semanticRole:'SOURCE_SCANNED_AT_COLUMN_NOT_ORIGINAL_CLIENT_SCAN_TIME'},
   codeType:field('QR','scan_events.code_type'),quantity:field(null,'scan_events.quantity'),
   recorderReference:{status:'NOT_RECORDED',source:null},resolvedReference:{status:'NOT_ESTABLISHED',source:'VERIFIED_EVENT_OWNER_LINE_FKS'}}};
}
export function p23NativeV4BatchFixture():any{
 const b=p23BatchFixture(),r=p23R2Detail().batch;
 return {...r,...b,contract:P23_V4_CONTRACT,revision:P23_V4_REVISION,createdAt:instant,latestEvent:isolatedEvent(),
  actor:{userId:id(1),displayName:null,role:'BATCH_CREATOR_NOT_EVENT_ACTOR',source:'scan_batch.created_by',displayNameStatus:'NOT_PERSISTED_AS_HISTORY_SNAPSHOT'},
  warehouse:{warehouseId:id(3),name:null,code:null,nameStatus:'CURRENT_DIRECTORY_NOT_HISTORICAL_SNAPSHOT'},
  scanners:null,scannersStatus:'NOT_RECORDED',recorders:null,recordersStatus:'NOT_RECORDED',primaryDocument:null,relatedDocuments:[],
  scanActivity:{...r.scanActivity,firstScannedAt:null,lastScannedAt:null,timestampCoverage:'MISSING_OR_PARTIAL_SCANNED_AT',
   recordedSourceTimestampRange:{...r.scanActivity.recordedSourceTimestampRange,first:null,last:null}},
  summary:{...r.summary,asOf:instant,verifiedValidCodes:{...r.summary.verifiedValidCodes,value:null,status:'NOT_ESTABLISHED'},
   issuedComponentQuantity:{...r.summary.issuedComponentQuantity,value:null,status:'NOT_ESTABLISHED'}},
  fieldSources:{...r.fieldSources,batchNo:field(b.batchNo,'scan_batch.batch_no'),createdAt:field(instant,'scan_batch.created_at'),
   startedAt:field(b.startedAt,'scan_batch.started_at'),endedAt:field(b.endedAt,'scan_batch.ended_at'),status:field(b.status,'scan_batch.status'),
   recorders:{status:'NOT_RECORDED',source:'VERIFIED_OWNER_SCAN_EVIDENCE_RECORDER'},primaryDocument:{status:'NOT_ESTABLISHED',source:'EVENT_OWNER_FK_LINE_DOCUMENT_WAREHOUSE'}}};
}
export const p23NativeV4MetaFixture=()=>({...p23MetaFixture(),contract:P23_V4_CONTRACT,revision:P23_V4_REVISION});
export function p23NativeV4DetailFixture():any{
 const old=p23DetailFixture(),batch=p23NativeV4BatchFixture();
 return {...old,data:{...old.data,p23:{...old.data.p23,contract:P23_V4_CONTRACT,revision:P23_V4_REVISION,batch,
  summary:batch.summary,relatedDocuments:[],events:[isolatedEvent()],isConfirmationReceipt:false}},
  meta:{...old.meta,p23_contract:P23_V4_CONTRACT,p23_revision:P23_V4_REVISION}};
}
