/** Explicit P23 r2 decoder. Legacy counts, recorders and original scan facts stay separate. */
import { AppError } from '../../errors/AppError';
import { ownerUuid } from '../../app/ownerNavigation';
import {parseVietnamTimestamp} from '../../time/vietnamTime';

export const P23_V4_CONTRACT = 'mini-app-p23-read-v4' as const;
export const P23_V4_HEADER = 'X-Scan-Session-Contract' as const;
export const P23_V4_REVISION = 'p23-session-evidence-r2' as const;
type Row = Record<string, any>;
const object = (v: unknown): Row => {
  check(!!v && typeof v === 'object' && !Array.isArray(v));
  return v as Row;
};
export type P23SourceCheck='SCHEMA'|'ACTOR'|'RECORDER'|'SCAN_TIME'|'OWNER_LINK'|'BATCH_FIELDS'|'NULL_METRIC_REASON'|'RESOLVED_REFERENCE';
function check(ok: unknown,site:P23SourceCheck='SCHEMA'): asserts ok {
  if (!ok) throw new AppError({ kind: 'parse', code: 'P23_V4_EVIDENCE_INVALID', message: 'Dữ liệu phiên quét v4 chưa khớp nguồn đã xác minh.',cause:{p23SourceCheck:site} });
}
const text = (v: unknown): string | null => {
  check(v === null || typeof v === 'string');
  return v as string | null;
};
const integer = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const instant = (v: unknown): string | null => {
  const value = text(v);
  check(value === null || (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) && parseVietnamTimestamp(value).status === 'RECORDED'));
  return value;
};
export interface P23V4Metric { value: number | null; status: string; unit: string; source: string }
export interface P23V4Link {
  kind: 'INBOUND' | 'OUTBOUND' | 'WARRANTY' | 'COMPONENT_ISSUE';
  id: string; number: string | null; status: string; version: number | null; warehouseId: string;
  readTarget: { method: 'GET'; path: string; query: { warehouse_id: string }; ownerPermissionRechecked: true };
}
export interface P23V4Actor { userId: string | null; displayName: string | null; source: string | null; displayNameStatus: string; currentDirectoryName?: string | null }
export interface P23V4Recorder extends P23V4Actor {
  userId: string; source: string; role: 'SOURCE_DOCUMENT_RECORDER_NOT_EVENT_SCANNER'; evidenceId: string;
}
export interface P23V4ScanActivity {
  eventCount: number | null;
  firstScannedAt: string | null;
  lastScannedAt: string | null;
  status: 'RECORDED_SCAN_EVENTS' | 'NO_RECORDED_SCANS' | 'PARTIAL_SOURCE';
  timestampCoverage?: string;
  physicalScanRangeStatus?: 'NOT_ESTABLISHED_BY_LEGACY_PRODUCER'|'CLIENT_REPORTED_NOT_SERVER_ATTESTED';
  recordedSourceTimestampRange?: {first: string | null; last: string | null; source: string};
  policy?: string;
}
export interface P23V4Event {
  eventId: string; activityId: string; sessionId: string; status: string | null; occurredAt: string | null;
  displayCode: string | null; codeType: string | null; quantity: number | null; actor: P23V4Actor;
  acceptanceStatus: string; fieldSources: Row; relatedDocument: P23V4Link | null;
  scannedAt?: string | null;
  createdAt?: string | null;
  time?: string | null;
  timePolicy?: string;
  serial?: string|null; sku?: string|null;
  recorderReference?: P23V4Recorder | null;
  resolvedReference?: {objectId: string; objectType: 'ITEM' | 'ITEM_INSTANCE' | 'BOX' | 'CONTAINER' | 'SKU'; skuId: string | null; skuIdSource: string; policy: string} | null;
  lookupSnapshot?: P23LookupSnapshot|null;
  lookupTiming?: {startedAt:string;decodedAt:string;endedAt:string;inputMethod:string};
}
export interface P23LookupSnapshot {
  kind:'SKU'|'ITEM';id:string;skuId:string;warehouseId:string;skuCode:string;skuName:string;unit:string|null;
  serial:string|null;itemCode:string|null;
  readTarget:{method:'GET';url:string;requiredQuery:{warehouse_id:string};permissionRecheckedOnOpen:true};
}
export interface P23V4Evidence {
  contract: typeof P23_V4_CONTRACT;
  revision?: typeof P23_V4_REVISION|'p23-session-evidence-r3';
  summary: { verifiedValidCodes: P23V4Metric; explicitRejectedAttempts: P23V4Metric; duplicateAttempts: P23V4Metric; issuedComponentQuantity: P23V4Metric;resolvedLookupCodes?:P23V4Metric };
  lookupObservation?: {recordedAt:string;inputMethod:string;version:1;stockEffect:'NONE';source:'mini_app_lookup_scan_receipts'};
  primaryDocument: P23V4Link | null; relatedDocuments: P23V4Link[];
  scanners: P23V4Actor[] | null; creator: { userId: string | null; displayName: string | null; currentDirectoryName?: string | null };
  scanActivity?: P23V4ScanActivity;
  recorders?: P23V4Recorder[] | null;
  latestEvent?: P23V4Event | null;
  warehouse: { warehouseId: string; name: string | null; code: string | null; nameStatus: string };
  fieldSources: Row;
}
export function p23V4ListMeta(v: unknown): void {
  const m = object(v);
  check(m.contract === P23_V4_CONTRACT && m.revision === P23_V4_REVISION && m.countUnit === 'SCAN_SESSION'
    && m.scopePolicy === 'PERSISTED_BATCH_WAREHOUSE_BEFORE_DEDUP_FILTER_TOTAL'
    && ['SUPPORTED_PERSISTED_BATCHES', 'PARTIAL_SOURCE'].includes(m.coverage)
    && integer(m.availableTotal));
  check(m.coverage === 'PARTIAL_SOURCE' ? m.total === null : integer(m.total) && m.total === m.availableTotal);
}
function actor(v: unknown, permissions: readonly string[],table?:string): P23V4Actor {
  const a = object(v), id = text(a.userId), name = text(a.displayName), source = text(a.source);
  check((id === null || ownerUuid(id)) && (id !== null || name === null));
  check(id === null ? source === null : typeof source === 'string' && /^(scan_events|scan_record_events)\.actor_id$/.test(source),'ACTOR');
  check(id===null||table===undefined||source===table+'.actor_id');
  check(name === null || (permissions.includes('iam.user.view') && a.displayNameStatus === 'PERSISTED_EVENT_SNAPSHOT'));
  if(name!==null){const field=object(object(a.fieldSources).displayName);check(field.status==='PERSISTED_EVENT_SNAPSHOT'
    &&field.source===source!.replace(/actor_id$/,'actor_display_name'));}
  check(a.role === 'EVENT_ACTOR_NOT_BATCH_CREATOR' && typeof a.displayNameStatus === 'string');
  // R2 has no current-directory hydration for an event scanner.
  check(a.currentDirectoryName === undefined || a.currentDirectoryName === null);
  return { userId: id, displayName: name, source, displayNameStatus: a.displayNameStatus };
}
function directoryName(person: Row, id: string | null, permissions: readonly string[]): {currentDirectoryName?: string | null} {
  if (!Object.prototype.hasOwnProperty.call(person,'currentDirectoryName')) return {};
  const name=text(person.currentDirectoryName), field=object(object(person.fieldSources).currentDirectoryName);
  check(field.source==='app_user.display_name' && field.subjectUserId===id);
  check(name===null
    ? ['REDACTED_PERMISSION','NOT_RECORDED','SOURCE_UNAVAILABLE'].includes(field.status)
    : id!==null && permissions.includes('iam.user.view') && field.status==='CURRENT_DIRECTORY_FOR_RECORDED_ID' && name.trim().length>0);
  return {currentDirectoryName:name};
}
const recorderSources=['inbound_scan_entries.scanned_by','outbound_item_matches.matched_by','component_issue_items.selected_by'];
function recorder(value:unknown,permissions:readonly string[]):P23V4Recorder {
  const r=object(value);
  check(ownerUuid(r.userId)&&ownerUuid(r.evidenceId)&&r.role==='SOURCE_DOCUMENT_RECORDER_NOT_EVENT_SCANNER'
    &&recorderSources.includes(r.source)&&r.displayName===null&&r.displayNameStatus==='HISTORICAL_SNAPSHOT_NOT_RECORDED','RECORDER');
  check(permissions.includes('documents.read')&&(r.source==='inbound_scan_entries.scanned_by'?permissions.includes('inbound.view')
    :r.source==='outbound_item_matches.matched_by'?permissions.includes('outbound.view')
    :permissions.includes('warranty.component_issue')&&permissions.some(p=>p==='warranty.view'||p==='warranty.manage')));
  return {userId:r.userId,source:r.source,role:r.role,evidenceId:r.evidenceId,displayName:null,
    displayNameStatus:r.displayNameStatus,...directoryName(r,r.userId,permissions)};
}
function scanActivity(value: unknown): P23V4ScanActivity {
  const a=object(value), count=a.eventCount, first=instant(a.firstScannedAt), last=instant(a.lastScannedAt);
  check(['RECORDED_SCAN_EVENTS','NO_RECORDED_SCANS','PARTIAL_SOURCE'].includes(a.status));
  check(first===null&&last===null&&a.physicalScanRangeStatus==='NOT_ESTABLISHED_BY_LEGACY_PRODUCER','SCAN_TIME');
  if(a.status==='PARTIAL_SOURCE')check(count===null && first===null && last===null);
  else if(a.status==='NO_RECORDED_SCANS')check(count===0 && first===null && last===null);
  else check(integer(count) && count>0);
  check(['PARTIAL_SOURCE','COMPLETE_RECORDED_SCANNED_AT','MISSING_OR_PARTIAL_SCANNED_AT'].includes(a.timestampCoverage)
    &&a.policy==='RECORDED_SCANNED_AT_MAY_BE_TRANSACTION_DEFAULT_NOT_FORMAL_START_END_OR_PHYSICAL_SCAN_TIME');
  const range=object(a.recordedSourceTimestampRange),rangeFirst=instant(range.first),rangeLast=instant(range.last);
  check(range.source==='EVENT_SCANNED_AT_COLUMN_NOT_ORIGINAL_CLIENT_SCAN_TIME'&&(rangeFirst===null)===(rangeLast===null));
  check(a.timestampCoverage==='COMPLETE_RECORDED_SCANNED_AT'
    ? count!==null&&count>0&&rangeFirst!==null&&rangeLast!==null&&Date.parse(rangeFirst)<=Date.parse(rangeLast)
    : rangeFirst===null&&rangeLast===null);
  return {eventCount:count,firstScannedAt:first,lastScannedAt:last,status:a.status,timestampCoverage:a.timestampCoverage,
    physicalScanRangeStatus:a.physicalScanRangeStatus,policy:a.policy,
    recordedSourceTimestampRange:{first:rangeFirst,last:rangeLast,source:range.source}};
}
function link(v: unknown, warehouse: string, permissions:readonly string[]): P23V4Link {
  const l = object(v), target = object(l.readTarget);
  const route: Record<string, string> = { INBOUND: 'inbound-documents', OUTBOUND: 'outbound-documents', WARRANTY: 'warranty-cases', COMPONENT_ISSUE: 'warranty-component-issues' };
  check(ownerUuid(l.id) && Object.hasOwn(route,l.kind) && l.warehouseId === warehouse
    && (l.version===null || integer(l.version) && l.version > 0),'OWNER_LINK');
  check(permissions.includes('documents.read')&&(l.kind==='INBOUND'?permissions.includes('inbound.view')
    :l.kind==='OUTBOUND'?permissions.includes('outbound.view')
    :permissions.some(p=>p==='warranty.view'||p==='warranty.manage')&&(l.kind!=='COMPONENT_ISSUE'||permissions.includes('warranty.component_issue'))));
  check(l.relationStatus === 'VERIFIED_OWNER_RELATION' && l.statusSource === 'CURRENT_OWNER_DOCUMENT' && typeof l.status === 'string');
  check(target.method === 'GET' && target.path === '/api/v1/mini-app/' + route[l.kind] + '/' + l.id && target.ownerPermissionRechecked === true);
  check(object(target.query).warehouse_id === warehouse && Object.keys(target.query).length === 1);
  const version=object(object(l.fieldSources).version);
  check(version.source==='CURRENT_OWNER_DOCUMENT_VERSION'&&version.status===(l.version===null?'NOT_RECORDED':'RECORDED'));
  return { kind: l.kind, id: l.id, number: text(l.number), status: l.status, version: l.version, warehouseId: warehouse, readTarget: target as P23V4Link['readTarget'] };
}
function metric(v: unknown, unit: string, status: string): P23V4Metric {
  const m = object(v);
  check(m.unit === unit && typeof m.source === 'string' && typeof m.status === 'string');
  check(m.value === null || (integer(m.value) && m.status === status));
  check(m.value !== null || ['NOT_RECORDED', 'PARTIAL_SOURCE', 'IDENTITY_NOT_RECORDED', 'NOT_POSTED', 'LEDGER_EVIDENCE_MISMATCH', 'NOT_ESTABLISHED', 'REDACTED_PERMISSION', 'NOT_APPLICABLE', 'SOURCE_UNAVAILABLE', 'AMBIGUOUS_OWNER_EVIDENCE','SOURCE_QUANTITY_UNSAFE'].includes(m.status),'NULL_METRIC_REASON');
  return { value: m.value, status: m.status, unit, source: m.source };
}
export function p23V4Evidence(v: unknown, warehouse: string, permissions: readonly string[]): P23V4Evidence {
  const b = object(v), s = object(b.summary), fields = object(b.fieldSources), w = object(b.warehouse), creator = object(b.actor);
  check(b.contract === P23_V4_CONTRACT && b.revision === P23_V4_REVISION && ownerUuid(b.sessionId) && b.warehouseId === warehouse
    &&['scan_batch','scan_batches'].includes(b.sourceTable));
  const columns:Record<string,string>={batchNo:'batch_no',createdAt:'created_at',startedAt:'started_at',endedAt:'ended_at',status:'status'};
  for (const key of Object.keys(columns)) {
    const value = text(b[key]), source = object(fields[key]);
    check(source.source===b.sourceTable+'.'+columns[key] && source.status === (value === null ? 'NOT_RECORDED' : 'RECORDED'),'BATCH_FIELDS');
  }
  instant(b.createdAt); instant(b.startedAt); instant(b.endedAt);
  check(s.scope === 'WHOLE_SESSION_AT_ASOF_NOT_PAGE_OR_EVENT_FILTER' && s.resolvedIsAccepted === false && s.otherIsRejected === false);
  instant(s.asOf);
  check(w.warehouseId === warehouse && ['CURRENT_DIRECTORY_NOT_HISTORICAL_SNAPSHOT', 'SOURCE_UNAVAILABLE'].includes(w.nameStatus));
  check(creator.role === 'BATCH_CREATOR_NOT_EVENT_ACTOR' && (creator.userId === null || ownerUuid(creator.userId)) && creator.displayName === null
    &&creator.source===b.sourceTable+'.created_by');
  check(Array.isArray(b.relatedDocuments) && (b.scanners === null || Array.isArray(b.scanners))&&(b.recorders===null||Array.isArray(b.recorders)));
  const related = b.relatedDocuments.map((x: unknown) => link(x, warehouse,permissions));
  check(new Set(related.map((x: P23V4Link) => x.kind + ':' + x.id)).size === related.length);
  const primary = b.primaryDocument === null ? null : link(b.primaryDocument, warehouse,permissions);
  check(primary === null || related.some((x: P23V4Link) => JSON.stringify(x)===JSON.stringify(primary)));
  const scanners=b.scanners===null?null:b.scanners.map((x:unknown)=>actor(x,permissions));
  const recorders=b.recorders===null?null:b.recorders.map((x:unknown)=>recorder(x,permissions));
  const scanned=object(fields.scanners),recorded=object(fields.recorders);
  check(scanned.source==='PERSISTED_EVENT_ACTOR_ID_ONLY_NO_RECORDER_OR_AUDIT_FALLBACK'&&scanned.status===b.scannersStatus
    &&(scanners===null?['NOT_RECORDED','PARTIAL_SOURCE'].includes(scanned.status):scanned.status==='PERSISTED_EVENT_ACTORS'));
  check(recorded.source==='VERIFIED_OWNER_SCAN_EVIDENCE_RECORDER'&&recorded.status===b.recordersStatus
    &&(recorders===null?['NOT_RECORDED','PARTIAL_SOURCE','SOURCE_UNAVAILABLE','REDACTED_PERMISSION'].includes(recorded.status)
      :['VERIFIED_SOURCE_DOCUMENT_RECORDERS_NOT_SCANNERS','PARTIAL_SOURCE','SOURCE_UNAVAILABLE','REDACTED_PERMISSION'].includes(recorded.status)));
  const latest=b.latestEvent===null?null:p23V4Events([b.latestEvent],b.sessionId,warehouse,permissions)[0];
  return { contract: P23_V4_CONTRACT,revision:P23_V4_REVISION, summary: {
    verifiedValidCodes: metric(s.verifiedValidCodes, 'UNIQUE_CODE', 'VERIFIED_PERSISTED_RESULTS'),
    explicitRejectedAttempts: metric(s.explicitRejectedAttempts, 'ATTEMPT', 'RECORDED_RESULTS'),
    duplicateAttempts: metric(s.duplicateAttempts, 'ATTEMPT', 'RECORDED_RESULTS'),
    issuedComponentQuantity: metric(s.issuedComponentQuantity, 'COMPONENT_UNIT', 'VERIFIED_POSTED_LEDGER'),
  }, primaryDocument: primary, relatedDocuments: related,
    scanners,recorders,latestEvent:latest,
    creator: { userId: creator.userId, displayName: creator.displayName, ...directoryName(creator,creator.userId,permissions) },
    scanActivity:scanActivity(b.scanActivity),
    warehouse: { warehouseId: warehouse, name: text(w.name), code: text(w.code), nameStatus: w.nameStatus }, fieldSources: fields };
}
export function p23V4Events(v: unknown, session: string, warehouse: string, permissions: readonly string[]): P23V4Event[] {
  check(Array.isArray(v));
  const events = v.map(raw => {
    const e = object(raw), fields = object(e.fieldSources), code = text(e.displayCode);
    check(ownerUuid(e.eventId) && e.activityId === 'SCAN:' + e.eventId && e.sessionId === session && e.rawCode === null);
    check(['scan_events','scan_record_events'].includes(e.sourceTable));
    check(e.rawCodePolicy === 'NOT_EXPOSED_USE_AUTHORIZED_DISPLAY_CODE' && e.isConfirmationReceipt === false);
    check(code === null || (permissions.includes('inventory.trace') && object(fields.displayCode).status === 'SAFE_PERSISTED_IDENTIFIER'
      &&object(fields.displayCode).source===e.sourceTable+'.raw_code'
      && !/token|password|secret|bearer|authorization|cookie|^eyJ/i.test(code)
      && (!/^\d+$/.test(code)||['QR','BARCODE','RFID','NFC'].includes(e.codeType)||(e.relatedDocument!==null&&e.resolvedReference!==null))
      && /^(?:HN1\|SKU=[A-Z0-9._-]+\|ITEM=[A-Z0-9._-]+(?:\|SER=[A-Z0-9._-]+)?|[A-Z0-9][A-Z0-9._-]{1,149})$/i.test(code)));
    check(e.quantity === null || (integer(e.quantity) && e.quantity > 0));
    check(['NOT_VERIFIED_ACCEPTANCE','RESOLVED_NOT_ACCEPTED','PERSISTED_ACCEPTED_RESULT','VERIFIED_VALID_CODE_NOT_ACCEPTED'].includes(e.acceptanceStatus));
    check(e.status==='RESOLVED'?e.acceptanceStatus==='RESOLVED_NOT_ACCEPTED'
      :e.acceptanceStatus==='PERSISTED_ACCEPTED_RESULT'?e.status==='ACCEPTED'
      :e.acceptanceStatus==='VERIFIED_VALID_CODE_NOT_ACCEPTED'?e.status==='VALID'&&e.quantity!==null&&e.relatedDocument!==null
      :e.acceptanceStatus==='NOT_VERIFIED_ACCEPTANCE');
    const created=instant(e.createdAt),occurred=instant(e.occurredAt),scanned=instant(e.scannedAt);
    check(e.time===created&&e.timePolicy==='TIME_ALIAS_IS_CREATED_AT_NOT_FORMAL_START_END_OR_PHYSICAL_SCAN_TIME');
    for(const [key,value,column] of [['createdAt',created,'created_at'],['occurredAt',occurred,'occurred_at'],['scannedAt',scanned,'scanned_at']] as const){
      const field=object(fields[key]);check(field.source===e.sourceTable+'.'+column&&field.status===(value===null?'NOT_RECORDED':'RECORDED'));
    }
    check(object(fields.scannedAt).semanticRole==='SOURCE_SCANNED_AT_COLUMN_NOT_ORIGINAL_CLIENT_SCAN_TIME');
    check(e.serial===null&&e.sku===null&&e.reason===null&&(e.codeType===null||['QR','BARCODE','RFID','NFC'].includes(e.codeType)));
    const codeTypeSource=object(fields.codeType);check(codeTypeSource.source===e.sourceTable+'.code_type'&&codeTypeSource.status===(e.codeType===null?'NOT_RECORDED':'RECORDED'));
    const quantitySource=object(fields.quantity);
    check(e.quantity===null?typeof quantitySource.status==='string'
      :quantitySource.status==='RECORDED'&&[e.sourceTable+'.quantity','inbound_scan_entries.quantity','outbound_item_matches.quantity','component_issue_items.quantity'].includes(quantitySource.source));
    const related=e.relatedDocument===null?null:link(e.relatedDocument,warehouse,permissions);
    const record=e.recorderReference===null?null:recorder(e.recorderReference,permissions);
    check(record===null||related!==null&&object(fields.recorderReference).status==='VERIFIED_SOURCE_DOCUMENT_RECORDER_NOT_SCANNER'
      &&object(fields.recorderReference).source===record.source);
    let resolved:P23V4Event['resolvedReference']=null;
    if(e.resolvedReference!==null){
      const ref=object(e.resolvedReference);
      check(related!==null&&object(fields.resolvedReference).status==='VERIFIED_OWNER_RELATION'&&ownerUuid(ref.objectId)
        &&['ITEM','ITEM_INSTANCE','BOX','CONTAINER','SKU'].includes(ref.objectType)&&(ref.skuId===null||ownerUuid(ref.skuId))
        &&(ref.objectType!=='SKU'||ref.objectId===ref.skuId)
        &&['stock_document_lines.product_id','component_issue_lines.sku_id'].includes(ref.skuIdSource)
        &&ref.policy==='PERSISTED_OWNER_LINE_REFERENCE_NOT_EVENT_SKU_CODE_SNAPSHOT','RESOLVED_REFERENCE');
      resolved={objectId:ref.objectId,objectType:ref.objectType,skuId:ref.skuId,skuIdSource:ref.skuIdSource,policy:ref.policy};
    }
    return { eventId: e.eventId, activityId: e.activityId, sessionId: session, status: text(e.status), occurredAt:occurred,
      displayCode: code, codeType: text(e.codeType), quantity: e.quantity, actor: actor(e.actor, permissions,e.sourceTable),
      acceptanceStatus:e.acceptanceStatus,fieldSources:fields,createdAt:created,scannedAt:scanned,time:created,timePolicy:e.timePolicy,
      serial:null,sku:null,recorderReference:record,resolvedReference:resolved,relatedDocument:related };
  });
  check(new Set(events.map(e => e.eventId)).size === events.length);
  return events;
}
/** Detail r2 owns its own events/summary; never parse the legacy P08 events as v4. */
export function p23V4DetailRoot(value:unknown,meta:Row,session:string,warehouse:string,permissions:readonly string[]){
  const root=object(value),batch=object(root.batch);
  check(root.contract===P23_V4_CONTRACT&&root.revision===P23_V4_REVISION&&meta.p23_revision===P23_V4_REVISION
    &&batch.sessionId===session&&root.isConfirmationReceipt===false);
  const evidence=p23V4Evidence(batch,warehouse,permissions),summary=object(root.summary);
  for(const key of ['verifiedValidCodes','explicitRejectedAttempts','duplicateAttempts','issuedComponentQuantity']){
    const a=object(summary[key]),b=object(object(batch.summary)[key]);
    check(['value','status','unit','source'].every(k=>a[k]===b[k]));
  }
  check(summary.asOf===object(batch.summary).asOf&&summary.scope==='WHOLE_SESSION_AT_ASOF_NOT_PAGE_OR_EVENT_FILTER'
    &&summary.resolvedIsAccepted===false&&summary.otherIsRejected===false);
  const events=p23V4Events(root.events,session,warehouse,permissions);
  return {evidence,events};
}
