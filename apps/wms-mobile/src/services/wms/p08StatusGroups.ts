import {AppError} from '../../errors/AppError';
import type {P08Business,P08Event,P08Filters,P08Scope,P08Source} from './p08Types';

/** Independent read axis: never replace the persisted event status. */
export const P08_STATUS_GROUP_CONTRACT='p08-status-groups-v1' as const;
export const P08_STATUS_GROUP_REVISION='p08-status-groups-r1' as const;
export const P08_STATUS_GROUP_HEADER='X-History-Status-Contract' as const;
export const P08_STATUS_GROUP_KEYS=['WAITING_WEB','PROCESSING','LINKED','RECORDED'] as const;
export type P08StatusGroup=typeof P08_STATUS_GROUP_KEYS[number];
export type P08StatusGroupFilter=P08StatusGroup|'ALL';
export const P08_STATUS_GROUP_LABELS:Record<P08StatusGroup,string>={WAITING_WEB:'Chờ xử lý trên Web',PROCESSING:'Đang xử lý',LINKED:'Đã liên kết',RECORDED:'Đã ghi nhận'};
const SOURCES:P08Source[]=['DOCUMENT','WARRANTY','NFC','SCAN'];
const GROUP_SOURCES:Record<P08StatusGroup,P08Source[]>={WAITING_WEB:['DOCUMENT'],PROCESSING:['WARRANTY'],LINKED:['NFC'],RECORDED:['DOCUMENT','SCAN']};
type Obj=Record<string,unknown>;
const obj=(v:unknown):v is Obj=>!!v&&typeof v==='object'&&!Array.isArray(v);
const count=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>=0;
export function isP08StatusGroupFilter(v:unknown):v is P08StatusGroupFilter{return v==='ALL'||typeof v==='string'&&(P08_STATUS_GROUP_KEYS as readonly string[]).includes(v);}
export type P08StatusGroupOption={key:P08StatusGroup;label:string;applicability:'APPLICABLE'|'NOT_APPLICABLE'|'FORBIDDEN'|'SOURCE_UNAVAILABLE';eligibleSources:P08Source[];unavailableSources:P08Source[]};
export type P08StatusGroups={
 contract:typeof P08_STATUS_GROUP_CONTRACT;revision:typeof P08_STATUS_GROUP_REVISION;
 selection:P08StatusGroupFilter;scope:{warehouseId:string;source:P08Source|'ALL';business:P08Business|'ALL';rawStatus:string|null};
 options:P08StatusGroupOption[];totalComplete:boolean;classificationComplete:boolean;unknownActivityCount:number;
 membershipRevision:string;availableTotal:number;
};
export type P08StatusGroupEvidence={
 groups:P08StatusGroup[];classificationStatus:string;kind:string|null;basis:string|null;sourceFields:string[];
 observedAt:string;currentOwnerVersion:number|null;latestActivityId:string|null;
};
function check(v:unknown,code='P08_STATUS_GROUP_RESPONSE_INVALID'):asserts v{
 if(!v)throw new AppError({kind:'parse',code,message:'Chưa xác minh được bộ lọc trạng thái của nguồn lịch sử.'});
}
const sources=(v:unknown):v is P08Source[]=>Array.isArray(v)&&v.every(s=>SOURCES.includes(s))&&new Set(v).size===v.length;
export function p08StatusScopeKey(scope:P08Scope,filters:Partial<P08Filters>):string{
 return JSON.stringify([scope,filters.source??'ALL',filters.business??'ALL',filters.status?.trim()||null]);
}
/** A header marker alone is never a capability. Called only for opt-in reads. */
export function parseP08StatusGroups(m:Obj,scope:P08Scope,filters:Partial<P08Filters>):P08StatusGroups|undefined{
 if(m.status_filter_contract===undefined)return;
 check(m.status_filter_contract===P08_STATUS_GROUP_CONTRACT&&m.status_filter_revision===P08_STATUS_GROUP_REVISION);
 check(isP08StatusGroupFilter(m.status_group_selection)&&m.status_group_selection===(filters.status_group??'ALL'));
 const s=m.status_group_scope,c=m.status_group_coverage;
 check(obj(s)&&s.warehouse_id===scope.warehouseId&&s.source===(filters.source??'ALL')&&s.business===(filters.business??'ALL')&&s.raw_status===(filters.status?.trim()||null)&&s.count_unit==='ACTIVITY');
 check(obj(c)&&typeof c.total_complete==='boolean'&&typeof c.classification_complete==='boolean'&&count(c.unknown_activity_count)&&c.source_failure_policy==='FAIL_CLOSED_FOR_REQUIRED_GROUP_SOURCE');
 check(c.total_semantics===(m.status_group_selection==='ALL'?'AUTHORIZED_RAW_ACTIVITY_COUNT':'VERIFIED_GROUP_ACTIVITY_COUNT'));
 check(count(m.availableTotal)&&(c.total_complete?count(m.total)&&m.total===m.availableTotal:m.total===null));
 check(!c.classification_complete||c.unknown_activity_count===0);
 check(typeof m.status_group_membership_revision==='string'&&/^[a-f0-9]{64}$/.test(m.status_group_membership_revision));
 check(Array.isArray(m.status_group_options)&&m.status_group_options.length===4);
 const options=m.status_group_options.map((o:unknown,i:number):P08StatusGroupOption=>{
  const key=P08_STATUS_GROUP_KEYS[i];
  check(obj(o)&&o.key===key&&o.label===P08_STATUS_GROUP_LABELS[key]&&['APPLICABLE','NOT_APPLICABLE','FORBIDDEN','SOURCE_UNAVAILABLE'].includes(String(o.applicability))&&sources(o.eligible_sources)&&sources(o.unavailable_sources));
  check([...o.eligible_sources,...o.unavailable_sources].every(x=>GROUP_SOURCES[key].includes(x)));
  check(s.source==='ALL'||[...o.eligible_sources,...o.unavailable_sources].every(x=>x===s.source));
  check(o.applicability!=='APPLICABLE'||o.eligible_sources.length>0&&o.unavailable_sources.length===0);
  return {key,label:o.label as string,applicability:o.applicability as P08StatusGroupOption['applicability'],eligibleSources:[...o.eligible_sources],unavailableSources:[...o.unavailable_sources]};
 });
 return {contract:P08_STATUS_GROUP_CONTRACT,revision:P08_STATUS_GROUP_REVISION,selection:m.status_group_selection,scope:{warehouseId:scope.warehouseId,source:s.source as P08Source|'ALL',business:s.business as P08Business|'ALL',rawStatus:s.raw_status as string|null},options,totalComplete:c.total_complete as boolean,classificationComplete:c.classification_complete as boolean,unknownActivityCount:c.unknown_activity_count as number,membershipRevision:m.status_group_membership_revision,availableTotal:m.availableTotal};
}
const BASIS:Record<string,string>={
 CURRENT_WEB_SUBMISSION:'CURRENT_OWNER_STATE_AT_RESPONSE_SNAPSHOT_ANCHORED_TO_VERIFIED_LATEST_ACTIVITY_NOT_HISTORICAL_EVENT_STATUS',
 STOCK_POST_EVENT:'VERIFIED_HISTORICAL_STOCK_POST_EVENT',WARRANTY_PROCESSING_EVENT:'HISTORICAL_EVENT_TO_STATE_NOT_CURRENT_CASE_STATE',
 NFC_ASSIGNMENT_EVENT:'HISTORICAL_SUCCESSFUL_ASSIGNMENT_EVENT_NOT_CURRENT_TAG_STATE',SCAN_ACCEPTANCE:'EXPLICIT_SCAN_ACCEPTANCE_EVENT',
 LOOKUP_OBSERVATION:'PERSISTED_AUTHENTICATED_LOOKUP_OBSERVATION_NOT_STOCK_ACCEPTANCE',
};
const FIELDS=new Set([
 'audit_log.action/result/object_id','document_status_history.created_at/id','document_status_history.to_status/action',
 'mini_app_lookup_scan_receipts.state/session_id/event_id/warehouse_id/actor_id/target_snapshot',
 'mini_app_web_post_handoffs.stock_document_id/source/warehouse_id/submitted_at/document_version_at_record',
 'physical_codes.nfc_warehouse_id','scan_batches.source_type/source_id/created_by',
 'scan_record_events.result_status/scan_batch_id','scan_record_events.scan_batch_id/result_status',
 'stock_document_lines.id/stock_document_id/product_id','stock_documents.status/version',
 'stock_movements.stock_document_id/stock_document_line_id/warehouse_id/qty_delta',
 'warranty_case_warehouse_owners.warehouse_id','warranty_event.to_status',
]);
/** Require the complete row axis. No scan timestamp/actor/status is synthesized. */
export function parseP08StatusGroupEvidence(raw:unknown,e:P08Event,meta:Obj,cap:P08StatusGroups):P08StatusGroupEvidence{
 check(obj(raw)&&raw.contract===P08_STATUS_GROUP_CONTRACT&&raw.mapping_revision===P08_STATUS_GROUP_REVISION);
 check(Array.isArray(raw.groups)&&raw.groups.length<=1&&raw.groups.every(g=>g!=='ALL'&&isP08StatusGroupFilter(g)));
 check(['VERIFIED','NOT_ESTABLISHED','UNSUPPORTED_FOR_SOURCE','SOURCE_UNAVAILABLE','LATEST_ACTIVITY_UNVERIFIED','IDENTITY_OR_VERSION_MISMATCH'].includes(String(raw.classification_status)));
 check(obj(meta.snapshot)&&raw.observed_at===meta.snapshot.observed_at&&typeof raw.observed_at==='string');
 check(Array.isArray(raw.source_fields)&&raw.source_fields.every(f=>typeof f==='string'&&FIELDS.has(f))&&new Set(raw.source_fields).size===raw.source_fields.length);
 check(raw.current_owner_version===null||count(raw.current_owner_version)&&raw.current_owner_version>0);
 check(raw.latest_activity_id===null||typeof raw.latest_activity_id==='string'&&/^DOCUMENT:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw.latest_activity_id));
 const verified=raw.classification_status==='VERIFIED';
 if(verified){
  check(raw.groups.length===1&&typeof raw.kind==='string'&&BASIS[raw.kind]===raw.basis&&raw.source_fields.length>0);
  const g=raw.groups[0],kind=raw.kind;
  if(kind==='CURRENT_WEB_SUBMISSION'){
   const h=e.documentWebHandoff;
   check(g==='WAITING_WEB'&&e.source==='DOCUMENT'&&['DRAFT','SCANNING'].includes(e.status??'')&&h?.availability==='RECORDED'&&h.waitingForWeb===true&&h.latestActivityId===e.activityId&&raw.latest_activity_id===e.activityId&&raw.current_owner_version===h.currentVersion);
  }else{
   check(e.source==='DOCUMENT'||raw.current_owner_version===null&&raw.latest_activity_id===null);
   if(kind==='STOCK_POST_EVENT')check(g==='RECORDED'&&e.source==='DOCUMENT'&&e.status==='POSTED'&&(e.business==='INBOUND'&&e.action==='post_receipt'||e.business==='OUTBOUND'&&e.action==='post_issue'));
   else if(kind==='WARRANTY_PROCESSING_EVENT')check(g==='PROCESSING'&&e.source==='WARRANTY'&&['CHECKING','REPAIRING'].includes(e.status??''));
   else if(kind==='NFC_ASSIGNMENT_EVENT')check(g==='LINKED'&&e.source==='NFC'&&e.status==='SUCCESS'&&e.action==='ASSIGN_ITEM_NFC');
   else if(kind==='SCAN_ACCEPTANCE')check(g==='RECORDED'&&e.source==='SCAN'&&e.status==='ACCEPTED');
   else if(kind==='LOOKUP_OBSERVATION')check(g==='RECORDED'&&e.source==='SCAN'&&e.sourceTable==='scan_record_events'&&e.status==='RESOLVED');
   else check(false);
  }
 }else check(raw.groups.length===0&&raw.kind===null&&raw.basis===null);
 check(cap.selection==='ALL'||verified&&raw.groups[0]===cap.selection,'P08_STATUS_GROUP_ROW_MISMATCH');
 return {groups:[...raw.groups] as P08StatusGroup[],classificationStatus:String(raw.classification_status),kind:raw.kind as string|null,basis:raw.basis as string|null,sourceFields:[...raw.source_fields] as string[],observedAt:raw.observed_at,currentOwnerVersion:raw.current_owner_version as number|null,latestActivityId:raw.latest_activity_id as string|null};
}
