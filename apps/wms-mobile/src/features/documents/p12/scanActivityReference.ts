import {parseDocumentTimestamp} from '../../../services/wms/documentTimestamps';

export interface ScanActivityEntry {
  id:string; lineId:string; scanEventId:string|null;
  kind:'CAPTURE'|'MATCH'; occurredAt:string|null; timestampSource:string;
  actorId:string|null; actorField:'captured_by'|'matched_by';
  currentActorName:string|null;
  actorNameStatus:'CURRENT_DIRECTORY_FOR_RECORDED_ID'|'REDACTED_PERMISSION'|'NOT_RECORDED';
}
export interface ScanActivityReference {
  availability:'RECORDED'|'NO_RECORDED_ACTIVITY'|'SOURCE_UNAVAILABLE';
  total:number|null; entries:ScanActivityEntry[];
}
const contract='p12-scan-activity-reference-v1';
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(v);
const nullableId=(v:unknown)=>v===null||uuid(v);
const instant=(v:unknown)=>v===null||(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/.test(v)&&parseDocumentTimestamp(v).status==='RECORDED');

/** Optional, already authorized owner activity; never a synthetic CHECKED/SENT event. */
export function parseScanActivityReference(value:unknown,marker:unknown,parent:{id:string;warehouseId:string|null;type:string},rights:string[]=[]):{
  scanActivityReference:ScanActivityReference|null;scanActivityReferenceIssue:'NOT_PROVIDED'|'UNVERIFIED'|'INVALID'|null;
} {
  const fail=(scanActivityReferenceIssue:'NOT_PROVIDED'|'UNVERIFIED'|'INVALID')=>({scanActivityReference:null,scanActivityReferenceIssue});
  if(value===undefined&&marker===undefined)return fail('NOT_PROVIDED');
  if(marker!==contract)return fail('UNVERIFIED');
  if(!obj(value)||value.contract!==contract||!['inbound','outbound'].includes(parent.type)||value.document_id!==parent.id||value.warehouse_id!==parent.warehouseId||value.source!==parent.type.toUpperCase()
    ||!Array.isArray(value.entries)||value.entries.length>20)return fail('INVALID');
  const availability=value.availability,total=value.total,raw=value.entries;
  if(availability==='SOURCE_UNAVAILABLE') {
    if(total!==null||raw.length)return fail('INVALID');
    return {scanActivityReference:{availability,total:null,entries:[]},scanActivityReferenceIssue:null};
  }
  if(!Number.isSafeInteger(total)||Number(total)<0||Number(total)<raw.length
    ||(availability==='NO_RECORDED_ACTIVITY'?(total!==0||raw.length!==0):(availability!=='RECORDED'||!raw.length||Number(total)<1)))return fail('INVALID');
  const inbound=parent.type==='inbound',kind=inbound?'CAPTURE':'MATCH',actorField=inbound?'captured_by':'matched_by';
  const timestampSource=inbound?'inbound_scan_entries.captured_at':'outbound_item_matches.matched_at';
  const entries:ScanActivityEntry[]=[],seen=new Set<string>();
  for(const row of raw) {
    if(!obj(row)||!uuid(row.id)||seen.has(row.id.toLowerCase())||!uuid(row.line_id)||!nullableId(row.scan_event_id)||row.kind!==kind||row.actor_field!==actorField
      ||row.timestamp_source!==timestampSource||!instant(row.occurred_at)||!nullableId(row.actor_id)
      ||typeof row.actor_name_status!=='string'||!['CURRENT_DIRECTORY_FOR_RECORDED_ID','REDACTED_PERMISSION','NOT_RECORDED'].includes(row.actor_name_status))return fail('INVALID');
    const hasName=typeof row.current_actor_name==='string'&&!!row.current_actor_name.trim()&&Array.from(row.current_actor_name).length<=255;
    if(hasName?(!uuid(row.actor_id)||row.actor_name_status!=='CURRENT_DIRECTORY_FOR_RECORDED_ID'):(row.current_actor_name!==null||row.actor_name_status==='CURRENT_DIRECTORY_FOR_RECORDED_ID'))return fail('INVALID');
    seen.add(row.id.toLowerCase());
    const mayName=rights.includes('iam.user.view');
    entries.push({id:row.id,lineId:row.line_id,scanEventId:row.scan_event_id as string|null,kind,occurredAt:row.occurred_at as string|null,timestampSource,
      actorId:row.actor_id as string|null,actorField,currentActorName:mayName&&hasName?(row.current_actor_name as string).trim():null,
      actorNameStatus:!mayName&&row.actor_id!==null?'REDACTED_PERMISSION':row.actor_name_status as ScanActivityEntry['actorNameStatus']});
  }
  return {scanActivityReference:{availability:availability as ScanActivityReference['availability'],total:Number(total),entries},scanActivityReferenceIssue:null};
}
