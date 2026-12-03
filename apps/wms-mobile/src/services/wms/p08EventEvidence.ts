import {AppError} from '../../errors/AppError';
import {parseVietnamTimestamp} from '../../time/vietnamTime';
import type {P08Event, P08EventFieldSources, P08Meta, P08Scope} from './p08Types';

export const P08_EVENT_EVIDENCE_CONTRACT = 'p08-event-evidence-v1';
export const P08_EVENT_EVIDENCE_REVISION = 'p08-event-evidence-r1';
export const P08_EVENT_EVIDENCE_HEADER = 'X-History-Evidence-Contract';
type Obj = Record<string, unknown>;
const object = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const uuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const nonempty = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
function requireEvidence(ok: unknown): asserts ok {
  if (!ok) throw new AppError({kind: 'parse', code: 'P08_EVENT_EVIDENCE_INVALID', message: 'Bằng chứng lịch sử chưa khớp nguồn, quyền hoặc định danh.'});
}
export function assertP08EventEvidenceMeta(meta: P08Meta): void {
  requireEvidence(meta.event_evidence_contract === P08_EVENT_EVIDENCE_CONTRACT &&
    meta.event_evidence_revision === P08_EVENT_EVIDENCE_REVISION);
}
const statuses = new Set([
  'NOT_SUPPORTED_FOR_SOURCE', 'SOURCE_UNAVAILABLE_OR_PARENT_NOT_READABLE',
  'NOT_RECORDED_IN_SOURCE_SCHEMA', 'NOT_RECORDED_IN_EVENT', 'PERSISTED_EVENT_ACTOR',
  'REDACTED_OWNER_PERMISSION', 'PERSISTED_EVENT_NOTE', 'NOT_RECORDED',
  'CURRENT_OWNER_VALUE_NOT_EVENT_SNAPSHOT', 'REDACTED_SOURCE_PERMISSION',
  'BATCH_SOURCE_UNAVAILABLE', 'MULTIPLE_CANONICAL_BATCHES', 'VERIFIED_OWNER_DOCUMENT_BATCH',
  'NO_VERIFIED_BATCH_RELATION', 'NOT_RECORDED_IN_EVENT_OR_SOURCE', 'PERSISTED_EVENT_BATCH',
  'REDACTED_DIRECTORY_PERMISSION', 'SOURCE_UNAVAILABLE', 'NOT_RECORDED_OR_DIRECTORY_INACTIVE',
  'CURRENT_DIRECTORY_LABEL_NOT_HISTORICAL_SNAPSHOT',
]);
const sourceNames = new Set(['document_status_history.changed_by', 'document_status_history.note',
  'stock_documents.note', 'app_user.display_name', 'scan_events.actor_id', 'scan_record_events.actor_id',
  'scan_events.scan_batch_id', 'scan_record_events.scan_batch_id',
  'scan_batch.source_type/source_id/warehouse_id', 'scan_batches.source_type/source_id/warehouse_id']);

/** Enrichment is an opt-in read axis. A name, owner note and batch relation have different provenance. */
export function parseP08EventEvidence(raw: unknown, event: Pick<P08Event, 'recordId' | 'source' | 'sourceTable'>,
  scope: P08Scope, meta: P08Meta): Pick<P08Event, 'actorId' | 'actorName' | 'note' | 'ownerNote' | 'scanSessionId' | 'scanSessionReadTarget' | 'fieldSources'> {
  requireEvidence(object(raw) && object(raw.fieldSources));
  const fs = raw.fieldSources;
  const keys = ['actorId', 'actorName', 'note', 'ownerNote', 'scanSessionId'] as const;
  for (const key of keys) {
    const f = fs[key];
    requireEvidence(object(f) && typeof f.status === 'string' && statuses.has(f.status) &&
      (f.source === null || (typeof f.source === 'string' && sourceNames.has(f.source)) ||
        (Array.isArray(f.source) && f.source.every(s=>typeof s === 'string' && sourceNames.has(s)))));
    requireEvidence(raw[key] === null || nonempty(raw[key]));
  }
  const sources = fs as unknown as P08EventFieldSources;
  const actorSource = event.source === 'DOCUMENT' ? 'document_status_history.changed_by'
    : event.source === 'SCAN' && ['scan_events', 'scan_record_events'].includes(event.sourceTable) ? event.sourceTable + '.actor_id' : null;
  if (raw.actorId !== null) requireEvidence(uuid(raw.actorId) && actorSource &&
    sources.actorId.status === 'PERSISTED_EVENT_ACTOR' && sources.actorId.source === actorSource);
  else requireEvidence(sources.actorId.status !== 'PERSISTED_EVENT_ACTOR');
  if (raw.actorName !== null) requireEvidence(raw.actorId !== null && scope.permissions.includes('iam.user.view') &&
    sources.actorName.status === 'CURRENT_DIRECTORY_LABEL_NOT_HISTORICAL_SNAPSHOT' &&
    sources.actorName.source === 'app_user.display_name' && sources.actorName.identitySource === actorSource);
  else requireEvidence(sources.actorName.status !== 'CURRENT_DIRECTORY_LABEL_NOT_HISTORICAL_SNAPSHOT');
  const documentId = event.recordId.slice('DOCUMENT:'.length);
  const notesAllowed = event.source === 'DOCUMENT' && scope.permissions.includes('documents.read');
  if (raw.note !== null) requireEvidence(notesAllowed && sources.note.status === 'PERSISTED_EVENT_NOTE' &&
    sources.note.source === 'document_status_history.note');
  else requireEvidence(sources.note.status !== 'PERSISTED_EVENT_NOTE');
  let ownerNote: P08Event['ownerNote'];
  if (raw.ownerNote !== null) {
    const f = sources.ownerNote;
    requireEvidence(notesAllowed && f.status === 'CURRENT_OWNER_VALUE_NOT_EVENT_SNAPSHOT' &&
      f.source === 'stock_documents.note' && f.documentId === documentId &&
      (f.version === null || (Number.isSafeInteger(f.version) && Number(f.version) > 0)) &&
      typeof f.observedAt === 'string' && parseVietnamTimestamp(f.observedAt).status === 'RECORDED' &&
      f.observedAt === meta.snapshot.observed_at);
    ownerNote = {value: raw.ownerNote as string, documentId, version: f.version!, observedAt: f.observedAt!};
  } else requireEvidence(sources.ownerNote.status !== 'CURRENT_OWNER_VALUE_NOT_EVENT_SNAPSHOT');
  const batchId = raw.scanSessionId;
  if (batchId !== null) {
    const f = sources.scanSessionId;
    requireEvidence(uuid(batchId) && scope.permissions.includes('inventory.view'));
    if (event.source === 'DOCUMENT') requireEvidence(f.status === 'VERIFIED_OWNER_DOCUMENT_BATCH' &&
      f.relation === 'BATCH_SOURCE_TYPE_AND_SOURCE_ID_TO_EVENT_OWNER_NOT_EVENT_FK_OR_P03_SESSION' &&
      Array.isArray(f.source) && f.source.length > 0 && f.source.every(s =>
        ['scan_batch.source_type/source_id/warehouse_id', 'scan_batches.source_type/source_id/warehouse_id'].includes(s)));
    else requireEvidence(event.source === 'SCAN' && event.recordId === 'SCAN:' + batchId &&
      f.status === 'PERSISTED_EVENT_BATCH' && f.source === event.sourceTable + '.scan_batch_id');
    const t = raw.scanSessionReadTarget;
    requireEvidence(object(t) && t.method === 'GET' && t.path === '/api/v1/mini-app/history/scan-sessions/' + batchId &&
      Object.keys(t).every(k => ['method', 'path', 'query'].includes(k)) && object(t.query) &&
      Object.keys(t.query).length === 1 && t.query.warehouse_id === scope.warehouseId);
  } else requireEvidence(raw.scanSessionReadTarget === null &&
    !['VERIFIED_OWNER_DOCUMENT_BATCH', 'PERSISTED_EVENT_BATCH'].includes(sources.scanSessionId.status));
  return {actorId: raw.actorId as string | null, actorName: raw.actorName as string | null,
    note: raw.note as string | null, ...(ownerNote ? {ownerNote} : {}),
    scanSessionId: batchId as string | null,
    scanSessionReadTarget: raw.scanSessionReadTarget as P08Event['scanSessionReadTarget'],
    fieldSources: Object.fromEntries(keys.map(key => [key, {
      status: sources[key].status, source: sources[key].source,
      ...(key === 'actorName' && raw.actorName !== null ? {identitySource: actorSource} : {}),
      ...(key === 'ownerNote' && ownerNote ? {documentId: ownerNote.documentId, version: ownerNote.version, observedAt: ownerNote.observedAt} : {}),
      ...(key === 'scanSessionId' && batchId !== null && event.source === 'DOCUMENT'
        ? {relation: 'BATCH_SOURCE_TYPE_AND_SOURCE_ID_TO_EVENT_OWNER_NOT_EVENT_FK_OR_P03_SESSION'} : {}),
    }])) as P08EventFieldSources};
}
