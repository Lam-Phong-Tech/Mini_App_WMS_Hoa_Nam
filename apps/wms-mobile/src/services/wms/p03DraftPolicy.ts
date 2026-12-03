import { apiClient } from '../../api/client';
import { getActiveSession, type Session } from '../../auth/session';
import { AppError } from '../../errors/AppError';
import type { WorkflowDraft } from '../../sync/draftStore';
import { getAppStorage } from '../../storage/storage';
import { p03DraftNumberRead } from './p03DraftNumberRead';
import { vietnamTimeParts } from '../../time/vietnamTime';
import {
  createP03DraftsService,
  p03Scope,
  type P03Client,
  type P03Draft,
  type P03Operation,
  type P03Scope,
} from './p03Drafts';

export const MAX_ACTIVE_P03_DRAFTS = 3;
export const P03_DRAFT_LIMIT_CODE = 'P03_DRAFT_LIMIT_REACHED';
export const VALID_WMS_DOC_NO_RE = /^(P[NX]-(?:TEST-[A-Z0-9-]+|\d+-\d+|\d+))$/i;

export function extractValidWmsDocNo(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  const m = trimmed.match(VALID_WMS_DOC_NO_RE);
  return m ? m[1].toUpperCase() : undefined;
}

/** Tạo mã phiếu nhập kho chuẩn định dạng PN-YYYYMMDDHHmmss theo giờ Việt Nam */
export function generateP04DocumentNo(date: unknown = Date.now()): string {
  const parts = vietnamTimeParts(date);
  if (parts) {
    return `PN-${parts.year}${parts.month}${parts.day}${parts.hour}${parts.minute}${parts.second}`;
  }
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const utc = d.getTime() + d.getTimezoneOffset() * 60000;
  const vn = new Date(utc + 3600000 * 7);
  const y = vn.getFullYear();
  const m = pad(vn.getMonth() + 1);
  const day = pad(vn.getDate());
  const h = pad(vn.getHours());
  const min = pad(vn.getMinutes());
  const s = pad(vn.getSeconds());
  return `PN-${y}${m}${day}${h}${min}${s}`;
}

export type P03ActiveDraftSummary = P03Draft & {
  document_no?: string | null;
  document_number?: string | null;
  updated_at?: string | null;
  expires_at?: string | null;
  originalScope?: Partial<P03Scope>;
  localRef?: string;
  pending?: unknown;
  ownerChecks?: readonly unknown[];
  inventoryStatus?: 'LOCAL' | 'LOCAL_UNVERIFIED';
};

export interface P03ActiveDraftOverview {
  scope: P03Scope;
  limit: number;
  total: number;
  reached: boolean;
  items: readonly P03ActiveDraftSummary[];
  /** Only current-scope items are resumable. Retention never transfers ownership. */
  retained?: readonly {
    localRef: string;
    originalScope: Partial<P03Scope>;
    reason: 'OTHER_SCOPE' | 'UNVERIFIED_SCOPE' | 'UNREADABLE';
  }[];
  coverageComplete?: boolean;
  countStatus?: 'VERIFIED' | 'UNVERIFIED';
}

const record = (value: unknown): Record<string, any> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const sourceText = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;
/** Conflicting/missing owner fields stay unknown; the query scope is never a source. */
function originalScope(...sources: Record<string, any>[]): Partial<P03Scope> {
  const result: Partial<P03Scope> = {};
  for (const field of ['actorId', 'authSessionId', 'warehouseId'] as const) {
    const values = [...new Set(sources.map(source => sourceText(source[field])).filter(Boolean))];
    if (values.length === 1) Object.assign(result, { [field]: values[0] });
  }
  return result;
}
const wireScope = (value: Record<string, any>) => ({
  actorId: value.actor_id, authSessionId: value.auth_session_id, warehouseId: value.warehouse_id,
});
const unresolvedLocal = (value: Record<string, any>): boolean =>
  !!(value.pending || value.unknown || value.busy ||
    (Array.isArray(value.ownerChecks) && value.ownerChecks.some(
      (check: any) => !['SUCCEEDED', 'FAILED'].includes(check?.outcome),
    )));

export type P03DraftLimitChecker = (
  scope: P03Scope,
  candidateDraftId?: string,
) => Promise<void>;

export function p03DraftLimitMessage(limit = MAX_ACTIVE_P03_DRAFTS): string {
  return `Đã đạt giới hạn ${limit} phiếu nháp đang mở (${limit}/${limit}). Vui lòng chọn sửa phiếu nháp hiện có, gửi lên Web hoặc hủy bớt nháp trước khi tạo mới.`;
}

export function createP03DraftLimitError(
  limit = MAX_ACTIVE_P03_DRAFTS,
): AppError {
  return new AppError({
    kind: 'http',
    status: 409,
    code: P03_DRAFT_LIMIT_CODE,
    message: p03DraftLimitMessage(limit),
  });
}

export function workflowDraftToP03Summary(
  draft: WorkflowDraft,
  _defaultWarehouseId?: string,
  _authSessionId?: string,
): P03ActiveDraftSummary {
  const op: P03Operation = draft.kind === 'inbound' ? 'INBOUND' : 'OUTBOUND';
  const payload = (draft.payload && typeof draft.payload === 'object'
    ? draft.payload
    : {}) as Record<string, unknown>;

  let warehouseId = '';
  let codes: Array<{ raw_code: string; quantity?: number }> = [];

  if (draft.kind === 'inbound') {
    const p = payload as {
      name?: unknown;
      warehouseId?: unknown;
      codes?: unknown;
      localDocumentRef?: unknown;
    };
    if (typeof p.warehouseId === 'string' && p.warehouseId) {
      warehouseId = p.warehouseId;
    }
    if (Array.isArray(p.codes)) {
      codes = p.codes.map(c => {
        const item = c as { raw?: unknown; raw_code?: unknown } | string;
        const raw =
          typeof item === 'string'
            ? item
            : typeof item?.raw === 'string'
            ? item.raw
            : typeof item?.raw_code === 'string'
            ? item.raw_code
            : '';
        return { raw_code: raw, quantity: 1 };
      });
    }
  } else {
    // outbound
    const form = (payload.form && typeof payload.form === 'object'
      ? payload.form
      : {}) as { name?: unknown; warehouseId?: unknown };
    if (typeof form.warehouseId === 'string' && form.warehouseId) {
      warehouseId = form.warehouseId;
    }
    if (Array.isArray(payload.codes)) {
      codes = (payload.codes as Array<unknown>).map(c => {
        const item = c as { raw?: unknown; raw_code?: unknown } | string;
        const raw =
          typeof item === 'string'
            ? item
            : typeof item?.raw === 'string'
            ? item.raw
            : typeof item?.raw_code === 'string'
            ? item.raw_code
            : '';
        return { raw_code: raw, quantity: 1 };
      });
    }
  }

  const data = record(payload), nested = record(data.p05_create);
  const saved = record(data.server ?? nested.serverDraft ?? data.serverDraft);
  const owned = originalScope(record(data.scope), record(nested.scope), wireScope(saved), {
    actorId: draft.userId ?? data.actorId ?? data.userId,
    authSessionId: data.authSessionId ?? data.auth_session_id,
    warehouseId,
  });
  const docNo = p03DraftDocumentNumber(saved as P03ActiveDraftSummary);
  const opLabel = p03DraftOperationLabel(op);
  const displayTitle = docNo
    ? `${docNo} · ${opLabel}`
    : `Chưa có mã phiếu · ${opLabel} · Tham chiếu cục bộ: ${draft.id}`;

  return {
    document_id: draft.id,
    document_kind: 'STAGING_DRAFT',
    scan_session_id: sourceText(saved.scan_session_id ?? data.scanSessionId ?? nested.scanSessionId) ?? '',
    auth_session_id: owned.authSessionId ?? '',
    warehouse_id: owned.warehouseId ?? '',
    operation: op,
    version: Number.isSafeInteger(saved.version) ? saved.version : 0,
    status: 'DRAFT',
    codes: codes as readonly any[],
    form: payload,
    title: displayTitle,
    document_no: docNo,
    document_number: docNo,
    updated_at: draft.updatedAt,
    expires_at: draft.expiresAt,
    codes_validated: false,
    business_document_id: null,
    business_status: null,
    last_request_id: null,
    stock_effect: 'NONE',
    originalScope: owned,
    localRef: draft.id,
    pending: data.pending ?? nested.pending,
    inventoryStatus: 'LOCAL_UNVERIFIED',
  };
}

export async function readActiveP03Drafts(
  scope: P03Scope = p03Scope(),
  options: {
    client?: P03Client;
    readSession?: () => Session | undefined;
    signal?: AbortSignal;
    page?: number;
  } = {},
): Promise<P03ActiveDraftOverview> {
  let serverItems: readonly P03ActiveDraftSummary[] = [];
  let serverTotal = 0;
  let serverComplete = false;
  try {
    const service = createP03DraftsService(
      options.client ?? apiClient, options.readSession ?? getActiveSession,
    );
    const res = await service.list(scope, undefined, options.page ?? 1, { signal: options.signal });
    serverItems = res.data;
    serverTotal = res.meta.total;
    serverComplete = res.meta.page === 1 && res.meta.last_page <= 1 && serverTotal === serverItems.length;
  } catch {
    // Local recovery remains readable, but a failed GET never proves capacity.
  }

  let coverageComplete = serverComplete;
  const local = new Map<string, P03ActiveDraftSummary>();
  const retained: NonNullable<P03ActiveDraftOverview['retained']>[number][] = [];
  const consider = (summary: P03ActiveDraftSummary) => {
    const owned = summary.originalScope ?? {};
    if (owned.actorId && owned.actorId !== scope.actorId) return;
    if (Object.entries(owned).some(([key, value]) => value !== scope[key as keyof P03Scope])) {
      retained.push({ localRef: summary.localRef!, originalScope: owned, reason: 'OTHER_SCOPE' });
      return;
    }
    if (!owned.actorId || !owned.authSessionId || !owned.warehouseId || !summary.scan_session_id) {
      retained.push({ localRef: summary.localRef!, originalScope: owned, reason: 'UNVERIFIED_SCOPE' });
      coverageComplete = false;
      return;
    }
    if (summary.pending || summary.inventoryStatus === 'LOCAL_UNVERIFIED') coverageComplete = false;
    local.set(summary.document_id, summary);
  };
  const unreadable = (localRef: string) => {
    retained.push({ localRef, originalScope: {}, reason: 'UNREADABLE' });
    coverageComplete = false;
  };
  try {
    const store = getAppStorage();
    // Do not call getAllActiveDrafts: that convenience reader expires rows.
    if (store.has('workflow.drafts.v1')) {
      const drafts = store.getObject<unknown>('workflow.drafts.v1');
      if (!Array.isArray(drafts)) unreadable('workflow.drafts.v1');
      else for (const value of drafts) {
        const draft = record(value);
        if (draft.status === 'CANCELLED') continue;
        if (draft.status !== 'DRAFT' || !sourceText(draft.id) || !['inbound', 'outbound'].includes(draft.kind)) {
          unreadable(sourceText(draft.id) ?? 'workflow.drafts.v1');
          continue;
        }
        consider(workflowDraftToP03Summary(draft as WorkflowDraft));
      }
    }
    for (const key of store.keys().filter(k => k.startsWith('p04.runs.v1/'))) {
      const run = record(store.getObject(key));
      if (!sourceText(run.identity?.documentId)) { unreadable(key); continue; }
      if ((run.closed || run.result) && !unresolvedLocal(run)) continue;
      const saved = record(run.server);
      if (!unresolvedLocal(run) && !run.items?.length && !run.server) continue;
      const owned = originalScope(record(run.scope), wireScope(saved));
      const docNo = p03DraftDocumentNumber(saved as P03ActiveDraftSummary);
      const localRef = run.identity.documentId;
      consider({
        document_id: localRef, document_kind: 'STAGING_DRAFT',
        scan_session_id: sourceText(run.identity.scanSessionId) ?? '',
        auth_session_id: owned.authSessionId ?? '', warehouse_id: owned.warehouseId ?? '',
        operation: 'INBOUND', version: saved.version ?? 0, status: 'DRAFT',
        codes: (run.items ?? []).map((item: any) => ({ raw_code: item.raw, ...(item.quantity === undefined ? {} : { quantity: item.quantity }) })),
        form: run.ui ?? {}, title: docNo ? `${docNo} · Nhập kho` : null,
        document_no: docNo, document_number: docNo,
        updated_at: run.updatedAt ?? null, expires_at: null,
        codes_validated: false, business_document_id: saved.business_document_id ?? null,
        business_status: saved.business_status ?? null,
        last_request_id: run.pending?.requestId ?? run.pending?.key ?? saved.last_request_id ?? null,
        stock_effect: 'NONE', originalScope: owned, localRef, pending: run.pending,
        ownerChecks: run.ownerChecks,
        inventoryStatus: unresolvedLocal(run) || run.closed || run.result ? 'LOCAL_UNVERIFIED' : 'LOCAL',
      });
    }
    for (const key of store.keys().filter(k => k.startsWith('hn-p05-create-v1:'))) {
      const entry = record(store.getObject(key)), state = record(entry.state);
      if (!sourceText(state.draftId)) { unreadable(key); continue; }
      if ((state.outcome || state.discarded) && !unresolvedLocal(state)) continue;
      if (!unresolvedLocal(state) && !state.accepted?.length && !state.serverDraft &&
          !state.form?.name?.trim() && !state.form?.recipientId && !state.form?.note?.trim()) continue;
      const saved = record(state.serverDraft);
      const owned = originalScope(record(entry.scope), wireScope(saved));
      const docNo = p03DraftDocumentNumber(saved as P03ActiveDraftSummary) ??
        (state.serverDraft && !Object.hasOwn(saved, 'document_no_availability')
          ? extractValidWmsDocNo(state.documentNo) : undefined);
      const localRef = state.draftId;
      consider({
        document_id: localRef, document_kind: 'STAGING_DRAFT',
        scan_session_id: sourceText(state.scanSessionId) ?? '',
        auth_session_id: owned.authSessionId ?? '', warehouse_id: owned.warehouseId ?? '',
        operation: 'OUTBOUND', version: state.version ?? 0, status: 'DRAFT',
        codes: (state.accepted ?? []).map((code: any) => ({ raw_code: code.raw, ...(code.quantity === undefined ? {} : { quantity: code.quantity }) })),
        form: { p05_create: state, form: state.form }, title: docNo ? `${docNo} · Xuất kho` : null,
        document_no: docNo, document_number: docNo,
        updated_at: state.updatedAt ?? null, expires_at: null,
        codes_validated: false, business_document_id: saved.business_document_id ?? null,
        business_status: saved.business_status ?? null,
        last_request_id: state.pending?.requestId ?? state.pending?.key ?? saved.last_request_id ?? null,
        stock_effect: 'NONE', originalScope: owned, localRef, pending: state.pending,
        ownerChecks: state.ownerChecks,
        inventoryStatus: unresolvedLocal(state) || state.outcome || state.discarded ? 'LOCAL_UNVERIFIED' : 'LOCAL',
      });
    }
  } catch {
    // No partial storage read can certify new-draft capacity.
    coverageComplete = false;
  }
  const combined = new Map(serverItems.map(row => [row.document_id, row]));
  for (const [id, row] of local) combined.set(id, row);
  for (const entry of retained) {
    if (combined.delete(entry.localRef)) coverageComplete = false;
  }
  const unmatched = [...local.keys()].filter(id => !serverItems.some(row => row.document_id === id));
  const total = serverComplete ? serverTotal + unmatched.length : Math.max(serverTotal, combined.size);
  return {
    scope, limit: MAX_ACTIVE_P03_DRAFTS, total,
    reached: total >= MAX_ACTIVE_P03_DRAFTS,
    items: [...combined.values()].slice(0, MAX_ACTIVE_P03_DRAFTS),
    retained, coverageComplete, countStatus: coverageComplete ? 'VERIFIED' : 'UNVERIFIED',
  };
}

export async function assertCanCreateP03Draft(
  scope: P03Scope = p03Scope(),
  candidateDraftId?: string,
  loader?: (
    scope: P03Scope,
  ) => Promise<{
    total: number;
    items: readonly Pick<P03Draft, 'document_id'>[];
    coverageComplete?: boolean;
  }>,
): Promise<void> {
  const overview = loader ? await loader(scope) : await readActiveP03Drafts(scope);
  if (
    candidateDraftId &&
    overview.items.some(item => item.document_id === candidateDraftId)
  ) {
    return;
  }
  if (overview.coverageComplete === false)
    throw new AppError({
      kind: 'blocked_by_gate', code: 'P03_INVENTORY_UNVERIFIED',
      message: 'Chưa xác minh đầy đủ nháp của đúng phiên/kho. Giữ nguyên dữ liệu và đối chiếu yêu cầu gốc trước khi tạo nháp mới.',
    });
  if (overview.total >= MAX_ACTIVE_P03_DRAFTS) {
    throw createP03DraftLimitError(MAX_ACTIVE_P03_DRAFTS);
  }
}

export function p03DraftOperationLabel(operation: P03Operation): string {
  switch (operation) {
    case 'INBOUND':
      return 'Nhập kho';
    case 'OUTBOUND':
      return 'Xuất kho';
    case 'WARRANTY':
      return 'Bảo hành';
    case 'COMPONENT_ISSUE':
      return 'Xuất linh kiện';
  }
}

export function p03DraftDocumentNumber(
  draft: P03ActiveDraftSummary,
): string | undefined {
  try {
    const info = p03DraftNumberRead(draft as unknown as Record<string, unknown>);
    if (info) return info.availability === 'AVAILABLE' ? info.number ?? undefined : undefined;
  } catch {
    return undefined;
  }
  if (typeof draft.document_no === 'string' && draft.document_no.trim()) {
    return draft.document_no.trim();
  }
  if (
    typeof draft.document_number === 'string' &&
    draft.document_number.trim()
  ) {
    return draft.document_number.trim();
  }
  return undefined;
}

export function p03DraftDisplayTitle(draft: P03ActiveDraftSummary): string {
  const docNo = p03DraftDocumentNumber(draft);
  const opLabel = p03DraftOperationLabel(draft.operation);
  const form = (draft.form && typeof draft.form === 'object' ? draft.form : {}) as Record<string, unknown>;
  const meta =
    form.metadata && typeof form.metadata === 'object'
      ? (form.metadata as Record<string, unknown>)
      : undefined;
  const p05 =
    form.p05_create && typeof form.p05_create === 'object'
      ? (form.p05_create as Record<string, unknown>)
      : undefined;
  const rawTitle =
    (typeof draft.title === 'string' && draft.title.trim()) ||
    (typeof meta?.name === 'string' && meta.name.trim()) ||
    (typeof p05?.name === 'string' && p05.name.trim()) ||
    (typeof p05?.recipient === 'string' && p05.recipient.trim()) ||
    undefined;
  if (docNo) {
    if (rawTitle === `${docNo} · ${opLabel}`) return rawTitle;
    if (rawTitle && rawTitle !== docNo && !rawTitle.startsWith('Phiếu ') && !rawTitle.startsWith('Nháp ')) {
      return `${docNo} · ${rawTitle}`;
    }
    return `${docNo} · ${opLabel}`;
  }
  return `Chưa có mã phiếu · ${opLabel} · Tham chiếu cục bộ: ${draft.localRef ?? draft.document_id}`;
}
