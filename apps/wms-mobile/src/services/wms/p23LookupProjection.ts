/** Opt-in r3. New receipt evidence is decoded separately from unchanged r2 legacy facts. */
import {AppError} from '../../errors/AppError';
import {ownerUuid} from '../../app/ownerNavigation';
import {parseVietnamTimestamp} from '../../time/vietnamTime';
import {p23Batch,p23Counts} from './p23Projection';
import {P23_V4_CONTRACT,P23_V4_REVISION,p23V4Evidence,p23V4Events,p23V4ListMeta,
  type P23V4Actor,type P23V4Evidence,type P23V4Event,type P23V4Metric,type P23LookupSnapshot} from './p23V4Projection';
export const P23_LOOKUP_REVISION='p23-session-evidence-r3' as const;
const TABLE='mini_app_lookup_scan_receipts';
type Obj=Record<string,any>;
function check(ok:unknown):asserts ok {if(!ok)throw new AppError({kind:'parse',code:'P23_V4_EVIDENCE_INVALID',
  message:'Dữ liệu phiên tra cứu chưa khớp biên nhận và nguồn thời gian.',cause:{p23SourceCheck:'SCHEMA'}});}
function obj(v:unknown):Obj {check(!!v&&typeof v==='object'&&!Array.isArray(v));return v as Obj;}
function text(v:unknown):string|null {check(v===null||typeof v==='string');return v as string|null;}
function instant(v:unknown):string {check(typeof v==='string'&&parseVietnamTimestamp(v).status==='RECORDED');return v;}
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
function field(fields:Obj,key:string,source:string|null,status:string) {const f=obj(fields[key]);check(f.source===source&&f.status===status);return f;}
function metric(v:unknown,value:number|null,status:string,unit:string,source?:string):P23V4Metric {
  const m=obj(v);check(m.value===value&&m.status===status&&m.unit===unit&&typeof m.source==='string'&&m.source.length>0);
  if(source)check(m.source===source);return {value,status,unit,source:m.source};
}
function lookupActor(value:unknown,permissions:readonly string[]):P23V4Actor {
  const a=obj(value),fields=obj(a.fieldSources),name=text(a.displayName);
  check(ownerUuid(a.userId)&&a.source===TABLE+'.actor_id'&&a.role==='EVENT_ACTOR_NOT_BATCH_CREATOR'
    &&a.identityProof==='AUTHENTICATED_LOOKUP_SUBMITTER_NOT_HARDWARE_ATTESTATION');
  check(a.currentDirectoryName===undefined||a.currentDirectoryName===null);
  check(name===null?['REDACTED_PERMISSION','NOT_RECORDED'].includes(a.displayNameStatus)
    :permissions.includes('iam.user.view')&&a.displayNameStatus==='PERSISTED_EVENT_SNAPSHOT'&&name.trim().length>0&&name.length<=200);
  field(fields,'userId',TABLE+'.actor_id','RECORDED');field(fields,'displayName',TABLE+'.actor_name_snapshot',a.displayNameStatus);
  return {userId:a.userId,displayName:name,source:a.source,displayNameStatus:a.displayNameStatus};
}
function snapshot(value:unknown,warehouse:string,permissions:readonly string[]):P23LookupSnapshot {
  const s=obj(value),target=obj(s.readTarget),query=obj(target.requiredQuery);
  check(permissions.includes('sku.view')&&['SKU','ITEM'].includes(s.kind)
    &&ownerUuid(s.id)&&ownerUuid(s.skuId)&&s.warehouseId===warehouse&&(s.kind!=='ITEM'||permissions.includes('item_instance.view'))
    &&(s.kind!=='SKU'||s.id===s.skuId)&&s.source==='SERVER_CATALOG_RESOLUTION_FROZEN_AT_LOOKUP');
  check(typeof s.skuCode==='string'&&s.skuCode.length>0&&typeof s.skuName==='string'&&s.skuName.length>0);
  const serial=text(s.serial),itemCode=text(s.itemCode),unit=text(s.unit);
  check(s.kind!=='SKU'||serial===null&&itemCode===null);
  check(target.method==='GET'&&target.url==='/api/v1/mini-app/catalog/'+(s.kind==='ITEM'?'items/':'skus/')+s.id
    &&target.permissionRecheckedOnOpen===true&&Object.keys(query).length===1&&query.warehouse_id===warehouse);
  return {kind:s.kind,id:s.id,skuId:s.skuId,warehouseId:warehouse,skuCode:s.skuCode,skuName:s.skuName,unit,serial,itemCode,
    readTarget:{method:'GET',url:target.url,requiredQuery:{warehouse_id:warehouse},permissionRecheckedOnOpen:true}};
}
export function p23R3Events(value:unknown,session:string,warehouse:string,permissions:readonly string[]):P23V4Event[] {
  check(Array.isArray(value));
  const rows=value.map(raw=>{
    const e=obj(raw);
    if(e.timePolicy!=='SERVER_RECORDED_LOOKUP_OBSERVATION_NOT_ORIGINAL_PHYSICAL_SCAN_TIME')
      return p23V4Events([e],session,warehouse,permissions)[0];
    const fields=obj(e.fieldSources),timing=obj(e.deviceTiming),actor=lookupActor(e.actor,permissions);
    const created=instant(e.createdAt),occurred=instant(e.occurredAt),scanned=instant(e.scannedAt);
    const start=instant(timing.startedAt),decoded=instant(timing.decodedAt),end=instant(timing.endedAt);
    check(ownerUuid(e.eventId)&&e.activityId==='SCAN:'+e.eventId&&e.sessionId===session&&e.sourceTable==='scan_record_events'
      &&e.status==='RESOLVED'&&e.eventType==='LOOKUP_RECORDED'&&e.acceptanceStatus==='RESOLVED_NOT_ACCEPTED'
      &&e.rawCode===null&&e.rawCodePolicy==='NOT_EXPOSED_USE_AUTHORIZED_DISPLAY_CODE'&&e.isConfirmationReceipt===false
      &&e.quantity===null&&e.relatedDocument===null&&e.recorderReference===null&&same(created,occurred)&&e.time===created
      &&e.actorId===actor.userId&&e.displayName===actor.displayName);
    check(['CAMERA','MANUAL','HARDWARE','IMAGE'].includes(e.inputMethod)&&e.inputMethodStatus==='CLIENT_REPORTED_INPUT_METHOD'
      &&timing.status==='CLIENT_REPORTED_NOT_SERVER_ATTESTED'&&decoded===scanned
      &&Date.parse(start)<=Date.parse(decoded)&&Date.parse(decoded)<=Date.parse(end));
    field(fields,'actor',TABLE+'.actor_id','RECORDED');
    field(fields,'createdAt',TABLE+'.recorded_at','RECORDED');
    check(field(fields,'occurredAt',TABLE+'.recorded_at','RECORDED').semanticRole==='SERVER_RECORDED_LOOKUP_OBSERVATION');
    check(field(fields,'scannedAt',TABLE+'.device_decoded_at','CLIENT_REPORTED_NOT_SERVER_ATTESTED').semanticRole==='DEVICE_DECODED_AT_NOT_SERVER_CLOCK');
    field(fields,'quantity',null,'NOT_APPLICABLE_LOOKUP_NO_STOCK');
    field(fields,'status',TABLE+'.state','LOOKUP_RESOLVED_NOT_ACCEPTED');
    const code=text(e.displayCode);check(code===null||permissions.includes('inventory.trace')
      &&!/token|password|secret|bearer|authorization|cookie|^eyJ/i.test(code)
      &&/^(?:HN1\|SKU=[A-Z0-9._-]+\|ITEM=[A-Z0-9._-]+(?:\|SER=[A-Z0-9._-]+)?|[A-Z0-9][A-Z0-9._-]{1,149})$/i.test(code));
    field(fields,'displayCode',TABLE+'.raw_code',code===null?'REDACTED_PERMISSION':'SAFE_PERSISTED_IDENTIFIER');
    check(e.codeType===null||['QR','BARCODE'].includes(e.codeType));
    field(fields,'codeType',TABLE+'.code_type',e.codeType===null?'NOT_RECORDED':'CLIENT_REPORTED_CODE_TYPE');
    const s=e.targetSnapshot===null?null:snapshot(e.targetSnapshot,warehouse,permissions);
    check(e.targetSnapshotStatus===(s?'SERVER_RESOLVED_FROZEN_AT_LOOKUP':'REDACTED_PERMISSION'));
    field(fields,'sku',TABLE+'.target_snapshot',s?'SERVER_RESOLVED_FROZEN_AT_LOOKUP':'REDACTED_PERMISSION');
    field(fields,'resolvedReference',TABLE+'.target_snapshot',s?'SERVER_RESOLVED_FROZEN_AT_LOOKUP':'REDACTED_PERMISSION');
    if(s){const sku=obj(e.sku),ref=obj(e.resolvedReference);
      check(sku.id===s.skuId&&sku.code===s.skuCode&&sku.name===s.skuName&&sku.unit===s.unit
        &&ref.kind===s.kind&&ref.id===s.id&&ref.skuId===s.skuId&&ref.warehouseId===warehouse
        &&ref.source===TABLE+'.target_snapshot'&&same(ref.readTarget,s.readTarget));
    } else check(e.sku===null&&e.resolvedReference===null&&e.serial===null&&code===null);
    check(e.serial===(code===null?null:s?.serial??null));
    return {eventId:e.eventId,activityId:e.activityId,sessionId:session,status:e.status,occurredAt:occurred,displayCode:code,
      codeType:e.codeType,quantity:null,actor,acceptanceStatus:e.acceptanceStatus,fieldSources:fields,relatedDocument:null,
      createdAt:created,scannedAt:scanned,time:created,timePolicy:e.timePolicy,serial:text(e.serial),sku:s?.skuCode??null,
      recorderReference:null,resolvedReference:null,lookupSnapshot:s,lookupTiming:{startedAt:start,decodedAt:decoded,endedAt:end,inputMethod:e.inputMethod}};
  });
  check(new Set(rows.map(e=>e.eventId)).size===rows.length);return rows;
}
export function p23R3ListMeta(meta:unknown) {
  const m=obj(meta);check(m.revision===P23_LOOKUP_REVISION);
  p23V4ListMeta({...m,revision:P23_V4_REVISION});
}
export function p23R3Evidence(value:unknown,warehouse:string,permissions:readonly string[]):P23V4Evidence {
  const b=obj(value);check(b.contract===P23_V4_CONTRACT&&b.revision===P23_LOOKUP_REVISION);
  if(b.lookupObservation===undefined)return {...p23V4Evidence({...b,revision:P23_V4_REVISION},warehouse,permissions),revision:P23_LOOKUP_REVISION};
  const observation=obj(b.lookupObservation),fields=obj(b.fieldSources),session=obj(b.session),s=obj(b.summary),activity=obj(b.scanActivity);
  check(ownerUuid(b.sessionId)&&b.warehouseId===warehouse&&b.sessionType==='SCAN_BATCH'&&b.sourceTable==='scan_batches'
    &&b.sourceType==='LOOKUP'&&b.status==='COMPLETED'&&b.isConfirmationReceipt===false
    &&typeof b.batchNo==='string'&&/^LS-\d{14}-[A-F0-9]{32}$/.test(b.batchNo)
    &&b.timePolicy==='DEVICE_REPORTED_LOOKUP_WINDOW_SERVER_RECORDED_AT_SEPARATE');
  const recorded=instant(observation.recordedAt),start=instant(b.startedAt),end=instant(b.endedAt);
  check(observation.source===TABLE&&observation.version===1&&observation.stockEffect==='NONE'
    &&observation.actorProof==='AUTHENTICATED_LOOKUP_SUBMITTER_NOT_HARDWARE_ATTESTATION'
    &&['CAMERA','MANUAL','HARDWARE','IMAGE'].includes(observation.inputMethod)&&recorded===instant(b.createdAt)&&Date.parse(start)<=Date.parse(end));
  field(fields,'batchNo',TABLE+'.batch_no','RECORDED');field(fields,'createdAt',TABLE+'.recorded_at','RECORDED');
  field(fields,'startedAt',TABLE+'.device_started_at','CLIENT_REPORTED_NOT_SERVER_ATTESTED');
  field(fields,'endedAt',TABLE+'.device_ended_at','CLIENT_REPORTED_NOT_SERVER_ATTESTED');
  field(fields,'status',TABLE+'.state','SERVER_COMMITTED_LOOKUP_OBSERVATION_NOT_DOCUMENT_STATUS');
  check(session.source===TABLE&&session.start.value===start&&session.end.value===end&&session.status.value==='COMPLETED'
    &&session.start.status==='CLIENT_REPORTED_NOT_SERVER_ATTESTED'&&session.end.status==='CLIENT_REPORTED_NOT_SERVER_ATTESTED'
    &&session.status.status==='SERVER_COMMITTED_LOOKUP_OBSERVATION_NOT_DOCUMENT_STATUS');
  check(s.scope==='WHOLE_SESSION_AT_ASOF_NOT_PAGE_OR_EVENT_FILTER'&&s.resolvedIsAccepted===false&&s.otherIsRejected===false);instant(s.asOf);
  check(Array.isArray(b.relatedDocuments)&&b.relatedDocuments.length===0&&b.primaryDocument===null
    &&b.relatedDocumentsStatus==='NOT_APPLICABLE_LOOKUP_NO_BUSINESS_DOCUMENT');
  const latest=p23R3Events([b.latestEvent],b.sessionId,warehouse,permissions)[0];
  check(latest.lookupTiming&&latest.lookupTiming.startedAt===start&&latest.lookupTiming.endedAt===end
    &&latest.lookupTiming.inputMethod===observation.inputMethod&&latest.createdAt===recorded);
  check(Array.isArray(b.scanners)&&b.scanners.length===1&&b.scannersStatus==='PERSISTED_EVENT_ACTORS');
  const scanner=lookupActor(b.scanners[0],permissions);check(same(scanner,latest.actor));
  const creator=obj(b.actor);check(creator.userId===scanner.userId&&creator.role==='BATCH_CREATOR_NOT_EVENT_ACTOR'
    &&creator.source==='scan_batches.created_by'&&creator.displayName===null);
  check(b.recorders===null?['NOT_RECORDED','REDACTED_PERMISSION'].includes(b.recordersStatus):Array.isArray(b.recorders)&&b.recorders.length===0);
  const range=obj(activity.recordedSourceTimestampRange);
  check(activity.status==='RECORDED_SCAN_EVENTS'&&activity.eventCount===1&&activity.firstScannedAt===latest.scannedAt
    &&activity.lastScannedAt===latest.scannedAt&&activity.physicalScanRangeStatus==='CLIENT_REPORTED_NOT_SERVER_ATTESTED'
    &&activity.policy==='CLIENT_REPORTED_LOOKUP_DECODE_TIME_NOT_HARDWARE_ATTESTATION'
    &&range.first===latest.scannedAt&&range.last===latest.scannedAt&&range.source===TABLE+'.device_decoded_at');
  const w=obj(b.warehouse);check(w.warehouseId===warehouse&&['CURRENT_DIRECTORY_NOT_HISTORICAL_SNAPSHOT','SOURCE_UNAVAILABLE'].includes(w.nameStatus));
  return {contract:P23_V4_CONTRACT,revision:P23_LOOKUP_REVISION,summary:{
    verifiedValidCodes:metric(s.verifiedValidCodes,null,'NOT_APPLICABLE_LOOKUP_NOT_ADMISSION','UNIQUE_CODE','LOOKUP_RESOLVED_NOT_ACCEPTED'),
    resolvedLookupCodes:metric(s.resolvedLookupCodes,1,'VERIFIED_SERVER_LOOKUP_RESOLUTION','LOOKUP_OBSERVATION',TABLE+'.state'),
    explicitRejectedAttempts:metric(s.explicitRejectedAttempts,0,'RECORDED_RESULTS','ATTEMPT'),
    duplicateAttempts:metric(s.duplicateAttempts,0,'RECORDED_RESULTS','ATTEMPT'),
    issuedComponentQuantity:metric(s.issuedComponentQuantity,null,'NOT_APPLICABLE_LOOKUP_NO_STOCK','COMPONENT_UNIT'),
  },primaryDocument:null,relatedDocuments:[],scanners:[scanner],recorders:b.recorders===null?null:[],creator:{userId:creator.userId,displayName:null},
    latestEvent:latest,scanActivity:activity as P23V4Evidence['scanActivity'],
    warehouse:{warehouseId:warehouse,name:text(w.name),code:text(w.code),nameStatus:w.nameStatus},fieldSources:fields,
    lookupObservation:{recordedAt:recorded,inputMethod:observation.inputMethod,version:1,stockEffect:'NONE',source:TABLE}};
}
export function p23R3Batch(value:unknown,warehouse:string,permissions:readonly string[]) {
  const b=obj(value),evidence=p23R3Evidence(b,warehouse,permissions);
  const row=evidence.lookupObservation?{
    id:b.sessionId as string,number:b.batchNo as string,sourceType:'LOOKUP',status:'COMPLETED',createdAt:b.createdAt as string,
    startedAt:b.startedAt as string,endedAt:b.endedAt as string,counts:p23Counts(b.counts),latestEvent:null,latestEventStatus:'RECORDED',
  }:p23Batch(b,warehouse);
  return {...row,evidence};
}
export function p23R3DetailRoot(value:unknown,meta:Obj,session:string,warehouse:string,permissions:readonly string[]) {
  const r=obj(value),batch=obj(r.batch);check(r.contract===P23_V4_CONTRACT&&r.revision===P23_LOOKUP_REVISION
    &&meta.p23_revision===P23_LOOKUP_REVISION&&batch.sessionId===session&&r.isConfirmationReceipt===false);
  const row=p23R3Batch(batch,warehouse,permissions);
  check(same(r.summary,batch.summary)&&same(r.counts,batch.counts));
  const events=p23R3Events(r.events,session,warehouse,permissions);
  if(row.evidence.lookupObservation)check(events.every(e=>e.eventId===row.evidence.latestEvent?.eventId));
  return {row,evidence:row.evidence,events};
}
