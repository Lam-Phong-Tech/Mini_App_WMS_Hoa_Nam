import {BUILD_PROFILE} from '../../config/buildProfile';
import {createLogger} from '../../logging/logger';
import type {ApiResponse} from '../../api/client';
import type {P08Detail, P08Meta,P08Filters,P08Event,P08Batch} from './p08Types';
const log = createLogger({minLevel: 'info'});
const requestId = (v: unknown) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v : null;

/** Bounded DEV receipt for an already validated GET. Never include names, notes, IDs, request headers or a response body. */
export function p08ReadEvidenceMetadata(operation: string, response: ApiResponse<unknown>, meta: P08Meta, data: unknown) {
  const selected = operation === 'detail' ? (data as P08Detail).selectedActivity : null;
  const projection = operation === 'session' ? (data as P08Batch).sessionProjection : undefined;
  return {
    operation, httpStatus: response.status,
    requestId: requestId(response.header?.('x-request-id')),
    bodyRequestId: requestId(meta.request_id),
    contract: meta.event_evidence_contract, revision: meta.event_evidence_revision,
    ...(operation === 'session' ? {p23Projection: projection ? {
      contract: projection.evidence.contract, revision: projection.evidence.revision,
      batchNumberRecorded: projection.batch.number !== null, createdAtRecorded: projection.batch.createdAt !== null,
      startedAtRecorded: projection.batch.startedAt !== null, endedAtRecorded: projection.batch.endedAt !== null,
      batchStatusRecorded: projection.batch.status !== null, scannerCount: projection.evidence.scanners?.length ?? null,
      recorderCount: projection.evidence.recorders?.length ?? null,
      recordedCodeCount: projection.events.filter(event => !!event.displayCode).length,
      relatedDocumentCount: projection.evidence.relatedDocuments.length,
    } : null} : {}),
    selectedActivityPresent: !!selected,
    selectedFieldStates: selected?.fieldSources ? Object.fromEntries(
      (['actorId', 'actorName', 'note', 'ownerNote', 'scanSessionId'] as const).map(k => [k, selected.fieldSources![k].status]),
    ) : null,
  };
}
export function logP08EvidenceRead(operation: string, response: ApiResponse<unknown>, meta: P08Meta, data: unknown): void {
  if (BUILD_PROFILE !== 'dev-test' || !['detail', 'session'].includes(operation)) return;
  try {log.info('P08_EVIDENCE_READ_VERIFIED', p08ReadEvidenceMetadata(operation, response, meta, data));}
  catch { /* Read acceptance does not depend on the diagnostic sink. */ }
}

/** Only finite contract states, counts and request correlation; no business payload. */
export function p08StatusReadMetadata(operation:string,response:ApiResponse<unknown>,meta:P08Meta,filters:Partial<P08Filters>&{cursor?:string}={},data?:unknown){
  const cap=meta.statusGroups;
  const rows=operation==='records'&&Array.isArray(data)?data as P08Event[]:undefined;
  return {operation,httpStatus:response.status,requestId:requestId(response.header?.('x-request-id')),
    bodyRequestId:requestId(meta.request_id),contract:cap?.contract??null,revision:cap?.revision??null,
    selection:cap?.selection??null,totalComplete:cap?.totalComplete??null,
    classificationComplete:cap?.classificationComplete??null,availableTotal:cap?.availableTotal??null,
    unknownActivityCount:cap?.unknownActivityCount??null,
    query:{source:filters.source??'ALL',business:filters.business??'ALL',dateMode:filters.date_mode??'ALL',
      ...(filters.date_mode==='DATE'?{date:filters.date}:filters.date_mode==='RANGE'?{from:filters.from,to:filters.to}:{}),
      keywordPresent:!!filters.keyword?.trim(),rawStatusPresent:!!filters.status?.trim(),cursorPresent:!!filters.cursor},
    decodedRowCount:rows?.length??null,
    // Finite decoded classifications only; never names, free-text or business IDs.
    decodedClassifications:rows?rows.map(row=>({source:row.source,groups:row.statusGroupEvidence?.groups??[],classification:row.statusGroupEvidence?.classificationStatus??null})):undefined};
}
export function logP08StatusRead(operation:string,response:ApiResponse<unknown>,meta:P08Meta,filters:Partial<P08Filters>&{cursor?:string}={},data?:unknown){
  if(BUILD_PROFILE!=='dev-test'||!['records','summary'].includes(operation))return;
  try{log.info('P08_STATUS_READ_VERIFIED',JSON.stringify(p08StatusReadMetadata(operation,response,meta,filters,data)));}catch{}
}
