import { apiClient, type ApiResponse } from '../../api/client';
import { assertP08Connected, P08_CONTRACT } from '../../config/p08Release';
import {
  AppError,
  extractErrorCode,
  extractErrorMessage,
} from '../../errors/AppError';
import { assertReadOnlyPath, type ReadClient } from './readOnlyClient';
import { P08_BUSINESSES, P08_SOURCES } from './p08Types';
import { parseP08RecordTarget } from './p08RecordTarget';
import {assertP08EventEvidenceMeta, parseP08EventEvidence, P08_EVENT_EVIDENCE_CONTRACT, P08_EVENT_EVIDENCE_HEADER} from './p08EventEvidence';
import {logP08EvidenceRead,logP08StatusRead} from './p08ReadEvidence';
import {p23SessionProjection} from './p23SessionProjection';
import {P23_V4_CONTRACT, P23_V4_HEADER} from './p23V4Projection';
import {P23_LOOKUP_REVISION} from './p23LookupProjection';
import {isP08StatusGroupFilter,parseP08StatusGroups,parseP08StatusGroupEvidence,p08StatusScopeKey,P08_STATUS_GROUP_HEADER,P08_STATUS_GROUP_CONTRACT,P08_STATUS_GROUP_REVISION,type P08StatusGroups} from './p08StatusGroups';
import type {
  P08Batch,
  P08Business,
  P08Context,
  P08Detail,
  P08DocumentWebHandoff,
  P08Event,
  P08HistoryService,
  P08Meta,
  P08PageMeta,
  P08Response,
  P08Scope,
  P08Source,
  P08Summary,
} from './p08Types';
export * from './p08Types';
export const P08_BASE = '/api/v1/mini-app/history';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Obj = Record<string, unknown>;
const obj = (v: unknown): v is Obj =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown): v is string =>
  typeof v === 'string' && v.trim().length > 0;
const nullableText = (v: unknown) => v === null || typeof v === 'string';
const count = (v: unknown): v is number =>
  Number.isSafeInteger(v) && (v as number) >= 0;
function ensure(
  ok: unknown,
  code = 'P08_INVALID_RESPONSE',
  kind: 'parse' | 'config' | 'auth' = 'parse',
): asserts ok {
  if (!ok)
    throw new AppError({
      kind,
      code,
      message:
        kind === 'parse'
          ? 'Dữ liệu lịch sử chưa xác minh đúng định danh hoặc hợp đồng.'
          : 'Phiên, quyền hoặc bộ lọc lịch sử chưa hợp lệ.',
    });
}
export function p08Identity(id: string): { source: P08Source; uuid: string } {
  const parts = /^(DOCUMENT|WARRANTY|NFC|SCAN):([0-9a-f-]+)$/i.exec(id);
  ensure(parts && UUID.test(parts[2]), 'P08_INVALID_ID', 'config');
  return {
    source: parts[1].toUpperCase() as P08Source,
    uuid: parts[2].toLowerCase(),
  };
}
const canonical = (id: string) => {
  const x = p08Identity(id);
  return x.source + ':' + x.uuid;
};
export function p08Scope(context: P08Context): P08Scope {
  const { session: s, user: u } = context;
  ensure(
    s?.accessToken &&
      text(s.userId) &&
      text(s.authSessionId) &&
      (s.expiresAtMs === undefined ||
        (Number.isFinite(s.expiresAtMs) && s.expiresAtMs > Date.now())),
    'P08_AUTH_REQUIRED',
    'auth',
  );
  ensure(
    u &&
      u.id === s.userId &&
      u.auth_session_id === s.authSessionId &&
      u.active_warehouse_id === s.activeWarehouseId &&
      UUID.test(s.activeWarehouseId || '') &&
      u.warehouse_context?.status === 'READY' &&
      Array.isArray(u.available_warehouses) &&
      u.available_warehouses.some(
        w => w.warehouse_id === s.activeWarehouseId && w.status === 'ACTIVE',
      ),
    'P08_CONTEXT_REQUIRED',
    'config',
  );
  if (
    !Array.isArray(u.permissions) ||
    !u.permissions.every(text) ||
    !u.permissions.includes('history.read')
  )
    throw new AppError({
      kind: 'http',
      status: 403,
      code: 'HISTORY_READ_FORBIDDEN',
      message: 'Tài khoản chưa được cấp quyền đọc lịch sử.',
    });
  return {
    actorId: s.userId,
    authSessionId: s.authSessionId,
    warehouseId: s.activeWarehouseId!,
    permissions: [...u.permissions!].sort(),
  };
}
const permitted = (s: P08Scope, source: P08Source, business?: string) => {
  const has = (p: string) => s.permissions.includes(p);
  if (source === 'DOCUMENT')
    return business === 'INBOUND'
      ? has('inbound.view')
      : business === 'OUTBOUND'
      ? has('outbound.view')
      : has('inbound.view') || has('outbound.view');
  if (source === 'WARRANTY')
    return has('warranty.view') || has('warranty.manage');
  if (source === 'NFC')
    return has('physical_code.assign_rfid') || has('inventory.trace');
  return has('inventory.view');
};
export function p08ContextKey(context: P08Context): string {
  try {
    return JSON.stringify(p08Scope(context));
  } catch {
    return '';
  }
}
function validDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}
// Both timestamp projections used by the pinned PostgreSQL/SQLite source.
function projectionTime(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  const m =
    /^(\d{4}-\d{2}-\d{2})[T ]([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(?:\.\d{1,6})?(?:Z|[+-](?:[01]\d|2[0-3])(?::[0-5]\d)?)?$/.exec(
      v,
    );
  return !!m && validDate(m[1]);
}
/** Deliberately strict per-operation query bags. Nothing is forwarded blindly. */
export function p08Query(
  operation: 'records' | 'detail' | 'session' | 'summary',
  warehouseId: string,
  bag: Record<string, unknown> = {},
): string {
  ensure(UUID.test(warehouseId), 'P08_WAREHOUSE_UUID', 'config');
  const filterKeys = [
    'source',
    'business',
    'status',
    'status_group',
    'keyword',
    'date_mode',
    'date',
    'from',
    'to',
  ];
  const allowed =
    operation === 'session'
      ? ['limit', 'cursor']
      : operation === 'detail'
      ? ['activityId', 'limit', 'cursor']
      : operation === 'summary'
      ? filterKeys
      : [...filterKeys, 'limit', 'cursor'];
  ensure(
    Object.keys(bag).every(k => allowed.includes(k)),
    'P08_QUERY_NOT_ALLOWED',
    'config',
  );
  const q = new URLSearchParams({ warehouse_id: warehouseId.toLowerCase() });
  if (operation === 'records' || operation === 'summary') {
    const mode = bag.date_mode ?? 'ALL';
    ensure(
      ['ALL', 'DATE', 'RANGE'].includes(String(mode)),
      'P08_DATE_MODE',
      'config',
    );
    ensure(
      mode === 'ALL'
        ? bag.date === undefined &&
            bag.from === undefined &&
            bag.to === undefined
        : mode === 'DATE'
        ? validDate(bag.date) && bag.from === undefined && bag.to === undefined
        : validDate(bag.from) &&
          validDate(bag.to) &&
          bag.from <= bag.to &&
          bag.date === undefined,
      'P08_DATE_RANGE',
      'config',
    );
    q.set('date_mode', String(mode));
    for (const k of ['date', 'from', 'to'])
      if (bag[k] !== undefined) q.set(k, String(bag[k]));
    ensure(
      bag.source === undefined ||
        ['ALL', ...P08_SOURCES].includes(bag.source as P08Source),
      'P08_SOURCE',
      'config',
    );
    ensure(
      bag.business === undefined ||
        ['ALL', ...P08_BUSINESSES].includes(bag.business as never),
      'P08_BUSINESS',
      'config',
    );
    q.set('source', String(bag.source ?? 'ALL'));
    q.set('business', String(bag.business ?? 'ALL'));
    if(bag.status_group!==undefined){
      ensure(isP08StatusGroupFilter(bag.status_group),'P08_INVALID_STATUS_GROUP','config');
      ensure(bag.status===undefined,'P08_AMBIGUOUS_STATUS_FILTER','config');
      q.set('status_group',bag.status_group);
    }
    for (const [key, max] of [
      ['status', 100],
      ['keyword', 200],
    ] as const) {
      ensure(
        bag[key] === undefined ||
          (typeof bag[key] === 'string' &&
            Array.from(bag[key] as string).length <= max),
        'P08_FILTER_LENGTH',
        'config',
      );
      if (text(bag[key])) q.set(key, bag[key] as string);
    }
  }
  if (operation !== 'summary') {
    const limit = bag.limit ?? 20;
    ensure(
      Number.isInteger(limit) && Number(limit) >= 1 && Number(limit) <= 100,
      'P08_LIMIT',
      'config',
    );
    q.set('limit', String(limit));
    ensure(
      bag.cursor === undefined ||
        (typeof bag.cursor === 'string' && bag.cursor.length <= 4096),
      'P08_CURSOR',
      'config',
    );
    if (text(bag.cursor)) q.set('cursor', bag.cursor);
  }
  if (bag.activityId !== undefined) {
    ensure(text(bag.activityId), 'P08_ACTIVITY_ID', 'config');
    p08Identity(bag.activityId);
    q.set('activityId', bag.activityId);
  }
  return q.toString();
}
function meta(
  response: ApiResponse<unknown>,
  scope: P08Scope,
  paged: boolean,
  statusFilters?: Partial<import('./p08Types').P08Filters>,
): { data: unknown; meta: P08Meta | P08PageMeta } {
  const body = response.data;
  if (
    response.status < 200 ||
    response.status >= 300 ||
    (obj(body) && body.success === false)
  )
    throw new AppError({
      kind: 'http',
      status: response.status,
      code: extractErrorCode(body),
      message: extractErrorMessage(body) || 'Không tải được lịch sử.',
    });
  ensure(
    obj(body) && body.success === true && obj(body.meta),
    'P08_INVALID_ENVELOPE',
  );
  const m = body.meta;
  const groups=statusFilters?parseP08StatusGroups(m,scope,statusFilters):undefined;
  if(statusFilters?.status_group!==undefined)ensure(groups,'P08_STATUS_GROUP_UNAVAILABLE');
  ensure(
    m.contract === P08_CONTRACT &&
      (m.status_filter_contract === undefined || m.status_filter_contract === 'p08-status-groups-v1') &&
      m.warehouseId === scope.warehouseId &&
      text(m.timezone) &&
      m.countUnit === 'ACTIVITY' &&
      m.historyExportAvailable === false &&
      obj(m.sources) &&
      (count(m.total)||!!groups&&!groups.totalComplete&&m.total===null) &&
      m.paginationConsistency === 'KEYSET_UPPER_BOUND_NOT_FROZEN_SNAPSHOT' &&
      projectionTime(m.asOf) &&
      obj(m.snapshot) &&
      typeof m.snapshot.id === 'string' &&
      UUID.test(m.snapshot.id) &&
      projectionTime(m.snapshot.observed_at) &&
      ['SINGLE_RESPONSE_DATABASE_SNAPSHOT', 'ENCLOSING_TRANSACTION'].includes(
        String(m.snapshot.consistency),
      ) &&
      m.snapshot.cross_request_snapshot === false &&
      (obj(m.organizationScope) ||
        (Array.isArray(m.organizationScope) &&
          m.organizationScope.length === 0)) &&
      Object.values(m.organizationScope).every(text) &&
      [
        'SINGLE_TENANT_DATABASE_REQUIRED',
        'TRUSTED_ACTOR_AND_WAREHOUSE_COLUMNS',
      ].includes(String(m.tenantIsolation)) &&
      m.scopePolicy === 'PERSISTED_OWNER_WAREHOUSE_BEFORE_DEDUP_AND_TOTAL' &&
      m.coveragePolicy ===
        'ONLY_PERSISTED_SCOPED_EVENTS_NOT_ALL_BUSINESS_RECORDS' &&
      m.nfcLegacyPolicy === 'EXCLUDED_WHEN_ASSIGNMENT_WAREHOUSE_NOT_RECORDED' &&
      nullableText(m.request_id) &&
      projectionTime(m.timestamp) &&
      ['DATE', 'RANGE', 'ALL'].includes(String(m.dateMode)),
    'P08_INVALID_META',
  );
  for (const source of P08_SOURCES) {
    const entry = m.sources[source];
    ensure(
      obj(entry) &&
        [
          'INCLUDED',
          'FORBIDDEN',
          'NOT_REQUESTED',
          'UNAVAILABLE',
          'PARTIAL',
        ].includes(String(entry.status)) &&
        (entry.adapters === undefined ||
          (obj(entry.adapters) &&
            Object.values(entry.adapters).every(v =>
              ['INCLUDED', 'UNAVAILABLE'].includes(String(v)),
            ))),
      `P08_INVALID_SOURCE_META_${source}`,
    );
    ensure(
      !['INCLUDED', 'PARTIAL'].includes(String(entry.status)) ||
        permitted(scope, source),
      `P08_INVALID_SOURCE_PERMISSION_${source}`,
    );
  }
  if (paged)
    ensure(
      count(m.limit) &&
        m.limit >= 1 &&
        m.limit <= 100 &&
        typeof m.hasMore === 'boolean' &&
        (m.hasMore ? text(m.nextCursor) : m.nextCursor === null) &&
        (!text(m.nextCursor) || m.nextCursor.length <= 4096),
      'P08_INVALID_PAGING_META',
    );
  return {
    data: body.data,
    meta: {
      ...m,
      statusGroups:groups,
      organizationScope: Array.isArray(m.organizationScope)
        ? {}
        : m.organizationScope,
    } as unknown as P08Meta,
  };
}
/** Only exact relative owner routes from the pinned source; no host/token forwarding. */
export function p08OwnerPath(
  activity: Pick<P08Event, 'recordId' | 'source' | 'business'>,
): string | null {
  const id = p08Identity(activity.recordId);
  ensure(id.source === activity.source);
  const base = '/api/v1/mini-app/';
  if (activity.source === 'DOCUMENT')
    return activity.business === 'INBOUND'
      ? base + 'inbound-documents/' + id.uuid
      : activity.business === 'OUTBOUND'
      ? base + 'outbound-documents/' + id.uuid
      : null;
  if (activity.source === 'WARRANTY') return base + 'warranty-cases/' + id.uuid;
  if (activity.source === 'NFC') return base + 'nfc-tags/' + id.uuid;
  return null;
}
function documentWebHandoff(value: unknown, event: Obj, scope: P08Scope): P08DocumentWebHandoff | undefined {
  // Withhold a bad optional axis without hiding otherwise valid history.
  if (!obj(value) || event.source !== 'DOCUMENT' || !['INBOUND', 'OUTBOUND'].includes(String(event.business))) return;
  const h = value;
  try {
    const owner = p08Identity(String(event.recordId));
    const latest = p08Identity(String(h.latest_activity_id));
    if (h.contract !== 'p08-document-web-handoff-v1' || owner.source !== 'DOCUMENT' ||
      h.document_id !== owner.uuid || h.warehouse_id !== scope.warehouseId ||
      h.business !== event.business || latest.source !== 'DOCUMENT' ||
      !text(h.canonical_status) || h.canonical_status.length > 100 ||
      !count(h.current_document_version) || Number(h.current_document_version) < 1 ||
      h.source !== 'mini_app_web_post_handoffs+stock_documents.status' ||
      h.semantics !== 'PERSISTED_SUBMISSION_INTENT_NOT_WEB_DELIVERY_ACK' ||
      h.stock_effect !== 'READ_ONLY_PROJECTION') return;
    const waiting = ['DRAFT', 'SCANNING'].includes(h.canonical_status)
      ? true : ['POSTED', 'CANCELLED'].includes(h.canonical_status) ? false : null;
    if (h.availability === 'RECORDED') {
      if (h.current_waiting_for_web !== waiting || !projectionTime(h.submitted_at) ||
        !count(h.document_version_at_record) || Number(h.document_version_at_record) < 1 ||
        Number(h.document_version_at_record) > Number(h.current_document_version)) return;
    } else if (h.availability === 'NOT_ESTABLISHED' || h.availability === 'SOURCE_UNAVAILABLE') {
      if (h.current_waiting_for_web !== (h.availability === 'NOT_ESTABLISHED' ? false : null) ||
        h.submitted_at !== null || h.document_version_at_record !== null) return;
    } else return;
    return {
      documentId: owner.uuid, warehouseId: scope.warehouseId,
      latestActivityId: 'DOCUMENT:' + latest.uuid, canonicalStatus: h.canonical_status,
      currentVersion: Number(h.current_document_version), availability: h.availability,
      waitingForWeb: h.current_waiting_for_web as boolean | null,
    };
  } catch { return; }
}
function event(v: unknown, scope: P08Scope, parent?: string, evidenceMeta?: P08Meta): P08Event {
  ensure(
    obj(v) &&
      text(v.activityId) &&
      text(v.recordId) &&
      text(v.eventId) &&
      UUID.test(v.eventId) &&
      P08_SOURCES.includes(v.source as P08Source) &&
      text(v.sourceTable) &&
      P08_BUSINESSES.includes(v.business as P08Business),
    'P08_INVALID_EVENT_SHAPE',
  );
  const r = p08Identity(v.recordId),
    a = p08Identity(v.activityId);
  ensure(
    r.source === v.source &&
      a.source === v.source &&
      a.uuid === v.eventId.toLowerCase() &&
      (!parent || canonical(v.recordId) === canonical(parent)) &&
      permitted(scope, v.source as P08Source, v.business as string),
    'P08_INVALID_EVENT_IDENTITY',
  );
  ensure(
    nullableText(v.status) &&
      nullableText(v.action) &&
      nullableText(v.label) &&
      nullableText(v.codeId),
    'P08_INVALID_EVENT_TEXT_FIELDS',
  );
  ensure(
    nullableText(v.time) &&
      (v.time === null
        ? v.timeStatus === 'NOT_RECORDED'
        : v.timeStatus === 'SOURCE_TIMESTAMP' && projectionTime(v.time)),
    'P08_INVALID_EVENT_TIME',
  );
  ensure(
    v.rawCode === null &&
      v.quantity === null &&
      v.rawCodePolicy === 'OMITTED_MAY_CONTAIN_PII_OR_SECRETS' &&
      v.isConfirmationReceipt === false,
    'P08_INVALID_EVENT_PRIVACY',
  );
  ensure(obj(v.detail) && obj(v.attachments), 'P08_INVALID_EVENT_LINKS');
  const owner = p08OwnerPath(v as unknown as P08Event);
  ensure(
    typeof v.detail.canOpen === 'boolean' &&
      typeof v.attachments.canOpen === 'boolean' &&
      v.detail.ownerPermissionRechecked === true &&
      v.attachments.policy === 'OWNER_ENDPOINT_REAUTHORIZATION_NO_STORAGE_URL',
    'P08_INVALID_EVENT_CAPABILITY',
  );
  ensure(
    v.detail.canOpen
      ? !!owner &&
          v.detail.url === owner &&
          (v.source !== 'DOCUMENT' ||
            scope.permissions.includes('documents.read'))
      : v.detail.url === null,
    'P08_INVALID_DETAIL_OWNER',
  );
  ensure(
    v.attachments.canOpen
      ? v.detail.canOpen &&
          scope.permissions.includes('documents.read') &&
          ['DOCUMENT', 'WARRANTY'].includes(String(v.source)) &&
          v.attachments.url === owner + '/attachments'
      : v.attachments.url === null,
    'P08_INVALID_ATTACHMENT_OWNER',
  );
  const handoff = documentWebHandoff(v.document_web_handoff, v, scope);
  // Whitelist projection. Unexpected actor/raw/PII fields never hydrate UI.
  return {
    ...(handoff ? { documentWebHandoff: handoff } : {}),
    activityId: v.activityId,
    recordId: v.recordId,
    eventId: v.eventId,
    source: v.source as P08Source,
    sourceTable: v.sourceTable,
    business: v.business as P08Business,
    status: v.status as string | null,
    action: v.action as string | null,
    label: v.label as string | null,
    codeId: v.codeId as string | null,
    time: v.time as string | null,
    timeStatus: v.timeStatus as P08Event['timeStatus'],
    rawCode: null,
    quantity: null,
    rawCodePolicy: 'OMITTED_MAY_CONTAIN_PII_OR_SECRETS',
    isConfirmationReceipt: false,
    detail: {
      canOpen: v.detail.canOpen,
      url: v.detail.url as string | null,
      ownerPermissionRechecked: true,
    },
    attachments: {
      canOpen: v.attachments.canOpen,
      url: v.attachments.url as string | null,
      policy: 'OWNER_ENDPOINT_REAUTHORIZATION_NO_STORAGE_URL',
    },
    actorName:
      (v as any).actorName ??
      (v as any).actor_name ??
      (v as any).actor?.display_name ??
      (v as any).actor?.name ??
      (typeof (v as any).actor === 'string' ? (v as any).actor : null) ??
      null,
    scanSessionId:
      (v as any).scanSessionId ??
      (v as any).scan_session_id ??
      (v as any).sessionId ??
      (v as any).session_id ??
      null,
    note: typeof (v as any).note === 'string' ? (v as any).note : null,
    ...(evidenceMeta ? parseP08EventEvidence(v, v as unknown as P08Event, scope, evidenceMeta) : {}),
  };
}
export function p08Dedup(rows: readonly P08Event[]): P08Event[] {
  const map = new Map<string, P08Event>();
  for (const row of rows) {
    const previous = map.get(row.activityId);
    if (
      previous?.source === 'SCAN' &&
      previous.sourceTable === 'scan_events' &&
      row.sourceTable === 'scan_record_events'
    )
      continue;
    map.set(row.activityId, row);
  }
  return [...map.values()];
}
const countsObject = (v: unknown): v is Record<string, number> =>
  obj(v) && Object.values(v).every(count);
function batch(v: unknown, scope: P08Scope, id: string, evidenceMeta?: P08Meta, sessionMeta?: P08PageMeta): P08Batch {
  // PHP serializes an empty pluck()->all() map as [] for an existing empty batch.
  const totals =
    obj(v) && Array.isArray(v.statusTotals) && !v.statusTotals.length
      ? {}
      : obj(v)
      ? v.statusTotals
      : undefined;
  ensure(
    obj(v) &&
      v.sessionId === id &&
      v.sessionType === 'SCAN_BATCH' &&
      Array.isArray(v.sourceTables) &&
      v.sourceTables.every(text) &&
      count(v.total) &&
      count(v.accepted) &&
      count(v.duplicate) &&
      count(v.other) &&
      v.total === v.accepted + v.duplicate + v.other &&
      countsObject(totals) &&
      Object.values(totals).reduce((n, x) => n + x, 0) === v.total &&
      (totals.ACCEPTED || 0) === v.accepted &&
      (totals.DUPLICATE || 0) === v.duplicate &&
      v.quantity === null &&
      v.quantityStatus === 'NOT_RECORDED_IN_SCAN_EVIDENCE' &&
      JSON.stringify(v.acceptedStatusValues) === '["ACCEPTED"]' &&
      JSON.stringify(v.duplicateStatusValues) === '["DUPLICATE"]' &&
      Array.isArray(v.events),
  );
  return {
    sessionId: id,
    ...(sessionMeta ? {sessionProjection: {
      ...p23SessionProjection(v.p23, sessionMeta as unknown as Record<string, unknown>, id, scope.warehouseId, scope.permissions, P23_LOOKUP_REVISION),
      timezone: sessionMeta.timezone, total: sessionMeta.total, availableTotal: sessionMeta.total,
      hasMore: sessionMeta.hasMore, nextCursor: sessionMeta.nextCursor, nextPage: null,
      meta: sessionMeta as unknown as Record<string, unknown>,
    }} : {}),
    sessionType: 'SCAN_BATCH',
    sourceTables: v.sourceTables as string[],
    total: v.total,
    accepted: v.accepted,
    duplicate: v.duplicate,
    other: v.other,
    statusTotals: totals,
    quantity: null,
    quantityStatus: 'NOT_RECORDED_IN_SCAN_EVIDENCE',
    acceptedStatusValues: ['ACCEPTED'],
    duplicateStatusValues: ['DUPLICATE'],
    events: p08Dedup(v.events.map(e => event(e, scope, 'SCAN:' + id, evidenceMeta))),
  };
}
function summary(v: unknown, m: P08Meta): P08Summary {
  ensure(
    obj(v) &&
      (v.grandTotal === null || count(v.grandTotal)) &&
      count(v.availableTotal) &&
      v.availableTotal === (m.statusGroups?.availableTotal??m.total) &&
      v.countUnit === 'ACTIVITY' &&
      Array.isArray(v.groups) &&
      v.groups.length === P08_BUSINESSES.length &&
      v.groups.every(
        g =>
          obj(g) &&
          P08_BUSINESSES.includes(g.business as P08Business) &&
          count(g.availableTotal),
      ) &&
      new Set(v.groups.map(g => g.business)).size === P08_BUSINESSES.length &&
      Array.isArray(v.statusTotals) &&
      v.statusTotals.every(
        s =>
          obj(s) &&
          P08_SOURCES.includes(s.source as P08Source) &&
          nullableText(s.status) &&
          count(s.total),
      ) &&
      v.quantity === null &&
      v.quantityStatus === 'NOT_AN_ACTIVITY_COUNT',
  );
  const partial = m.statusGroups ? !m.statusGroups.totalComplete : Object.values(m.sources).some(s =>
    ['UNAVAILABLE', 'PARTIAL'].includes(s.status),
  );
  ensure(
    partial
      ? v.coverage === 'PARTIAL' && v.grandTotal === null
      : v.coverage === 'COMPLETE_FOR_AUTHORIZED_SUPPORTED_SCOPE' &&
          v.grandTotal === v.availableTotal,
  );
  return {
    grandTotal: v.grandTotal as number | null,
    availableTotal: v.availableTotal,
    countUnit: 'ACTIVITY',
    groups: v.groups as P08Summary['groups'],
    statusTotals: v.statusTotals as P08Summary['statusTotals'],
    coverage: v.coverage as P08Summary['coverage'],
    quantity: null,
    quantityStatus: 'NOT_AN_ACTIVITY_COUNT',
  };
}
function service(
  readContext: () => P08Context,
  client: ReadClient,
  activate: () => void,
  eventEvidence = false,
  statusGroups = false,
  sessionEvidence = false,
): P08HistoryService {
  // Cursor provenance is retained in memory only, without inspecting opaque text.
  const cursors = new Map<string, string>();
  const capabilities=new Map<string,P08StatusGroups>();
  let cursorScope = '';
  const scopeKey = () => {
    const key = p08ContextKey(readContext());
    if (cursorScope !== key) {cursors.clear();capabilities.clear();}
    cursorScope = key;
    return key;
  };
  async function read<T>(
    operation: 'records' | 'detail' | 'session' | 'summary',
    path: string,
    bag: Record<string, unknown>,
    parse: (v: unknown, s: P08Scope, m: P08Meta) => T,
    signal?: AbortSignal,
  ): Promise<P08Response<T, P08Meta>> {
    activate();
    scopeKey();
    const scope = p08Scope(readContext()),
      key = JSON.stringify(scope);
    const first = p08Query(operation, scope.warehouseId, {
      ...bag,
      ...(operation === 'summary' ? {} : { cursor: undefined }),
    });
    const groupedRead=statusGroups&&(operation==='records'||operation==='summary');
    const filters=bag as import('./p08Types').P08Filters;
    const capabilityKey=p08StatusScopeKey(scope,filters);
    if(bag.status_group!==undefined){
      ensure(groupedRead,'P08_STATUS_GROUP_OPT_IN_REQUIRED','config');
      if(!capabilities.has(capabilityKey)){
        const {status_group:_group,cursor:_cursor,limit:_limit,...discovery}=bag;
        await read('summary',P08_BASE+'/summary',discovery,(v,_s,m)=>summary(v,m),signal);
      }
      ensure(!signal?.aborted&&scopeKey()===key,'P08_CONTEXT_CHANGED','auth');
      const capability=capabilities.get(capabilityKey);
      ensure(capability,'P08_STATUS_GROUP_UNAVAILABLE','config');
      const option=capability.options.find(o=>o.key===bag.status_group);
      ensure(bag.status_group==='ALL'||option?.applicability==='APPLICABLE','P08_STATUS_GROUP_NOT_APPLICABLE','config');
    }
    const sessionRead = sessionEvidence && operation === 'session';
    const binding = key + '|' + (sessionRead ? P23_V4_CONTRACT+'|'+P23_LOOKUP_REVISION : groupedRead?P08_STATUS_GROUP_CONTRACT+'|'+P08_STATUS_GROUP_REVISION:'legacy') + '|' + path + '?' + first;
    if (text(bag.cursor))
      ensure(
        cursors.get(bag.cursor) === binding,
        'P08_CURSOR_SCOPE_MISMATCH',
        'config',
      );
    const url = path + '?' + p08Query(operation, scope.warehouseId, bag);
    assertReadOnlyPath(path);
    const enrich = eventEvidence && operation !== 'summary';
    const response = await client.get<unknown>(url, {
      signal,
      ...((enrich||groupedRead||sessionRead)?{headers:{
        ...(sessionRead ? {[P23_V4_HEADER]: P23_V4_CONTRACT, 'X-Scan-Session-Revision': P23_LOOKUP_REVISION} : {}),
        ...(enrich?{[P08_EVENT_EVIDENCE_HEADER]:P08_EVENT_EVIDENCE_CONTRACT}:{}),
        ...(groupedRead?{[P08_STATUS_GROUP_HEADER]:P08_STATUS_GROUP_CONTRACT}:{}),
      }}:{}),
    });
    ensure(
      !signal?.aborted && scopeKey() === key,
      'P08_CONTEXT_CHANGED',
      'auth',
    );
    const envelope = meta(response, scope, operation !== 'summary',groupedRead?filters:undefined);
    if (enrich) assertP08EventEvidenceMeta(envelope.meta);
    ensure(envelope.meta.dateMode === (bag.date_mode ?? 'ALL'));
    if (operation !== 'summary')
      ensure((envelope.meta as P08PageMeta).limit === (bag.limit ?? 20));
    const data = parse(envelope.data, scope, envelope.meta);
    if(groupedRead){
      if(envelope.meta.statusGroups)capabilities.set(capabilityKey,envelope.meta.statusGroups);
      else capabilities.delete(capabilityKey);
      logP08StatusRead(operation,response,envelope.meta,filters,data);
    }
    if (enrich) logP08EvidenceRead(operation, response, envelope.meta, data);
    if (text((envelope.meta as P08PageMeta).nextCursor))
      cursors.set((envelope.meta as P08PageMeta).nextCursor!, binding);
    return { data, meta: envelope.meta };
  }
  return {
    scopeKey,
    records: (filters, paging = {}, signal) =>
      read(
        'records',
        P08_BASE + '/records',
        { ...filters, ...paging },
        (v, s, m) => {
          ensure(Array.isArray(v));
          return p08Dedup(v.map(e => {
            const row=event(e,s,undefined,eventEvidence?m:undefined);
            if(m.statusGroups)row.statusGroupEvidence=parseP08StatusGroupEvidence(e.status_group_evidence,row,m as unknown as Record<string,unknown>,m.statusGroups);
            return row;
          }));
        },
        signal,
      ) as Promise<P08Response<P08Event[]>>,
    detail: (recordId, activityId, paging = {}, signal) => {
      const id = canonical(recordId);
      return read(
        'detail',
        P08_BASE + '/records/' + encodeURIComponent(id),
        { ...(activityId ? { activityId } : {}), ...paging },
        (v, s, m) => {
          ensure(
            obj(v) &&
              v.recordId === id &&
              Array.isArray(v.events) &&
              (activityId
                ? obj(v.selectedActivity)
                : v.selectedActivity === null),
          );
          const selected =
            v.selectedActivity === null
              ? null
              : event(v.selectedActivity, s, id, eventEvidence ? m : undefined);
          ensure(!activityId || selected?.activityId === canonical(activityId));
          const hasTarget = Object.hasOwn(v, 'record_target') || m.record_target_contract !== undefined;
          if (hasTarget) ensure(m.record_target_contract === 'p08-record-target-v1' && Object.hasOwn(v, 'record_target'), 'P08_RECORD_TARGET_CONTRACT');
          return {
            recordId: id,
            ...(hasTarget ? { recordTarget: parseP08RecordTarget(v.record_target, id, s) } : {}),
            selectedActivity: selected,
            events: p08Dedup(v.events.map(e => event(e, s, id, eventEvidence ? m : undefined))),
          };
        },
        signal,
      ) as Promise<P08Response<P08Detail>>;
    },
    session: (batchId, paging = {}, signal) => {
      ensure(UUID.test(batchId), 'P08_BATCH_UUID', 'config');
      const id = batchId.toLowerCase();
      return read(
        'session',
        P08_BASE + '/scan-sessions/' + encodeURIComponent(id),
        { ...paging },
        (v, s, m) => {
          const data = batch(v, s, id, eventEvidence ? m : undefined, sessionEvidence ? m as P08PageMeta : undefined);
          ensure(data.total === m.total);
          return data;
        },
        signal,
      ) as Promise<P08Response<P08Batch>>;
    },
    summary: (filters, signal) =>
      read(
        'summary',
        P08_BASE + '/summary',
        { ...filters },
        (v, _s, m) => summary(v, m),
        signal,
      ),
  };
}
export const createP08History = (
  readContext: () => P08Context,
): P08HistoryService => service(readContext, apiClient, assertP08Connected, true, true, true);
/** Explicit mock HTTP seam. Runtime caller uses createP08History, never a URL bypass. */
export const createP08MockHistory = (
  readContext: () => P08Context,
  mockHttp: ReadClient,
  options: {eventEvidence?: boolean;statusGroups?: boolean;sessionEvidence?:boolean} = {},
): P08HistoryService => service(readContext, mockHttp, () => {}, options.eventEvidence === true, options.statusGroups === true, options.sessionEvidence === true);
