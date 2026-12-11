import { getActiveSession, type Session } from '../../auth/session';
import { getAppStorage, type KeyValueStorage } from '../../storage/storage';
import { createRepository } from '../../storage/repository';
import { AppError, toAppError } from '../../errors/AppError';
import { logger } from '../../logging/logger';
import { assertReadableP04Run, p04BootstrapError, type P04BootstrapStage, type P04BootstrapFailure } from './p04Bootstrap';
import { p04ScanMessage } from './p04ScanMessage';
import type {P04RecoveryProof,P04RecoveryIntent} from '../../services/wms/p04Recovery';
import {
  verifyP04Admission,
  type P04Admission,
  type P04CommandBinding,
} from '../../shift/p04Admission';
import { serverNow } from '../../auth/serverClock';
import { p08ValidDate, p08QuickDate } from '../history/p08Dates';
import { parseScanPayload } from '../../scanner/scanPayload';
import type { P04ViewState } from './p04View';
import {
  P03_UUID,
  createP03Identity,
  createP03RequestId,
  parseP03Receipt,
  p03Scope,
  sameP03Scope,
  uncertainP03,
  p03ErrorMessage,
  type P03Identity,
  type P03Scope,
  type P03RequestCommand,
  type P03Receipt,
} from '../../services/wms/p03Drafts';
import {
  assertCanCreateP03Draft,
  type P03DraftLimitChecker,
} from '../../services/wms/p03DraftPolicy';
import {
  createP04Service,
  parseP04Record,
  type P04Service,
  type P04Body,
  type P04Item,
  type P04Row,
  type P04Context,
  type P04Draft,
  type P04Review,
  type P04Record,
} from '../../services/wms/p04Inbound';
import {
  initialInboundDraft,
  parseComponentBoxCode,
  removeNewestSkuCode,
  type InboundDraft,
  type ScannedCode,
} from './inboundDraft';
type Pending = {
  /** Absent in old journals: GET-only; never backfilled to replay them. */
  requestId?: string;
  shiftId?: string;
  command: P03RequestCommand;
  key: string;
  version: number;
  body:
    | P04Body
    | {
        warehouse_id: string;
        scan_session_id: string;
        confirmed_request_id?: string;
        reason?: string;
      };
  outcome: 'IN_FLIGHT' | 'UNKNOWN' | 'FAILED' | 'CONFLICT';
  retryAllowed?: boolean;
  message?: string;
};
export interface P04Run {
  /** Opt-in is stamped only when a new run is created; never migrate old journals. */
  nameMode?: 'BE_DOCUMENT_NO';
  ownerChecks?: {
    command: 'VALIDATE' | 'REVIEW';
    requestId: string;
    shiftId: string;
    version: number;
    body: unknown;
    outcome: 'IN_FLIGHT' | 'UNKNOWN' | 'SUCCEEDED' | 'FAILED';
  }[];
  view?: P04ViewState;
  id: string;
  identity: P03Identity;
  scope: P03Scope;
  ui: InboundDraft;
  items: P04Item[];
  rows: P04Row[];
  savedBody?: P04Body;
  server?: P04Draft;
  saveReceipt?: P03Receipt;
  pending?: Pending;
  completed?: { request: Pending; receipt: P03Receipt }[];
  /** Original uncertain snapshots are retained; observations never authorize replay. */
  recoveryHistory?: {intent:unknown;proof:P04RecoveryProof}[];
  result?: {
    data: P04Record;
    receipt: P03Receipt;
    sentAt?: string;
    postedOnWeb?: boolean;
  };
  closed: boolean;
  updatedAt: number;
}
export interface P04FlowState {
  phase: 'loading' | 'ready' | 'error';
  context?: P04Context;
  types: { id: 'receipt'; code: 'receipt'; label: string; allowed: boolean }[];
  run?: P04Run;
  busy: boolean;
  review?: P04Review;
  message?: string;
  messageCode?: string;
  /** Fixed diagnostic metadata only, never response bodies or journal contents. */
  bootstrapFailure?: P04BootstrapFailure;
  resume: boolean;
  recovery?: {runId:string;documentNo?:string;status:'REQUIRED'|'UNRESOLVED'|'RESOLVED';command?:string;businessDocumentId?:string;message?:string};
}
/** Read-only presentation binding. Contains no credential or replay authority. */
export type P04RunBinding = Pick<P04Run, 'id' | 'scope' | 'identity'>;
/** Resolve a P12 draft to one exact P04 journal in the current session/kho. */
export function findResumableP04Draft(
  documentId: string,
  documentNo?: string | null,
  storage: KeyValueStorage = getAppStorage(),
  getSession: () => Session | undefined = getActiveSession,
): string | undefined {
  try {
    const scope = p03Scope(getSession());
    const matches = createRepository<P04Run>(storage, 'p04.runs.v1').list().filter(run =>
      !run.closed && !run.result && run.server?.status === 'DRAFT' &&
      (!run.scope?.actorId || run.scope.actorId === scope.actorId) &&
      (!run.scope?.warehouseId || run.scope.warehouseId === scope.warehouseId) &&
      (run.identity.documentId === documentId ||
        (!!documentNo?.trim() && run.server.document_no === documentNo.trim())),
    );
    return matches.length === 1 ? matches[0].identity.documentId : undefined;
  } catch {
    return undefined;
  }
}
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
export function p04Body(run: P04Run): P04Body {
  return {
    warehouse_id: run.scope.warehouseId,
    scan_session_id: run.identity.scanSessionId,
    inbound_type: 'receipt',
    ...(run.ui.inboundCategory
      ? { inbound_category: run.ui.inboundCategory }
      : {}),
    supplier_id: run.ui.supplierId ?? null,
    ...(run.ui.docDate ? { doc_date: run.ui.docDate } : {}),
    name: run.ui.name,
    note: run.ui.note ?? '',
    items: clone(run.items),
  };
}
export function createP04Flow({
  service = createP04Service(),
  storage = getAppStorage(),
  getSession = getActiveSession,
  onChange = () => undefined,
  admission,
  autoNameFromDocumentCode = false,
  checkDraftLimit,
}: {
  service?: P04Service;
  storage?: KeyValueStorage;
  getSession?: () => Session | undefined;
  onChange?: (state: P04FlowState) => void;
  admission?: P04Admission;
  autoNameFromDocumentCode?: boolean;
  checkDraftLimit?: P03DraftLimitChecker;
} = {}) {
  const admit: P04Admission =
    admission ??
    (service.live
      ? verifyP04Admission
      : async () => ({ shiftId: '00000000-0000-4000-8000-000000000001' }));
  const verifyDraftLimit: P03DraftLimitChecker =
    checkDraftLimit ??
    (service.live ? assertCanCreateP03Draft : async () => undefined);
  const repository = createRepository<P04Run>(storage, 'p04.runs.v1');
  let state: P04FlowState = {
      phase: 'loading',
      types: [],
      busy: false,
      resume: false,
    },
    disposed = false,
    locked = false,
    epoch = 0;
  const snapshot = () => clone(state);
  function emit(changes: Partial<P04FlowState> = {}) {
    if (disposed) return;
    state = { ...state, ...changes };
    if (state.run) {
      state.run.updatedAt = serverNow();
      repository.put(clone(state.run));
    }
    onChange(snapshot());
  }
  function run() {
    if (!state.run)
      throw new AppError({
        kind: 'config',
        message: 'Chưa xác nhận phiên và phiếu nhập.',
      });
    let current: P03Scope;
    try {
      current = p03Scope(getSession());
    } catch {
      throw new AppError({
        kind: 'cancelled',
        message: 'Phiên hoặc kho đã thay đổi. Dữ liệu vẫn được giữ.',
      });
    }
    if (disposed)
      throw new AppError({
        kind: 'cancelled',
        message: 'Phiên hoặc kho đã thay đổi. Dữ liệu vẫn được giữ.',
      });
    if (!sameP03Scope(state.run.scope, current))
      throw new AppError({
        kind: 'cancelled',
        message: 'Phiên hoặc kho đã thay đổi. Dữ liệu vẫn được giữ.',
      });
    return state.run;
  }
  function make(scope: P03Scope): P04Run {
    const identity = createP03Identity();
    return {
      id: identity.documentId,
      identity,
      scope,
      ...(autoNameFromDocumentCode
        ? { nameMode: 'BE_DOCUMENT_NO' as const }
        : {}),
      ui: {
        ...initialInboundDraft,
        warehouseId: scope.warehouseId,
        warehouseName: state.context?.available_warehouses.find(
          w => w.warehouse_id === scope.warehouseId,
        )?.name,
      },
      items: [],
      rows: [],
      closed: false,
      updatedAt: serverNow(),
    };
  }
  function assignDocumentName(r: P04Run) {
    const value = r.server?.document_no;
    if (
      autoNameFromDocumentCode &&
      r.nameMode === 'BE_DOCUMENT_NO' &&
      !r.pending &&
      !r.result &&
      !r.ui.name &&
      typeof value === 'string' &&
      value.trim() &&
      value.length <= 200
    )
      r.ui = { ...r.ui, name: value };
  }
  function isCleanP04Run(r: P04Run): boolean {
    if (!r.server) {
      return (
        r.items.length === 0 &&
        !r.ui.name.trim() &&
        !r.ui.supplierId &&
        !r.ui.inboundCategory &&
        !r.ui.docDate &&
        !(r.ui.note ?? '').trim()
      );
    }
    if (!r.savedBody) return false;
    const current = p04Body(r);
    const normalized =
      r.nameMode === 'BE_DOCUMENT_NO' &&
      r.savedBody.name === '' &&
      r.ui.name === r.server.document_no
        ? { ...current, name: '' }
        : current;
    return JSON.stringify(r.savedBody) === JSON.stringify(normalized);
  }
  function enrichUiCodesFromReview(r: P04Run, review: P04Review) {
    if (!r.ui.codes.length) return;
    let changed = false;
    const updated = r.ui.codes.map(code => {
      const matched = review.items.find(
        row =>
          row.raw_code === code.raw &&
          row.outcome === 'ACCEPTED' &&
          row.resolved,
      )?.resolved;
      if (!matched) return code;
      const sku = code.sku ?? matched.sku_code;
      const skuName = code.skuName ?? matched.sku_name ?? undefined;
      const itemId = code.itemId ?? matched.item_id ?? undefined;
      const item =
        code.item ??
        matched.serial_number ??
        matched.item_unique ??
        undefined;
      if (
        sku === code.sku &&
        skuName === code.skuName &&
        itemId === code.itemId &&
        item === code.item
      )
        return code;
      changed = true;
      return { ...code, sku, skuName, itemId, item };
    });
    if (changed) r.ui = { ...r.ui, codes: updated };
  }
  function hydrateServerRun(scope: P03Scope, doc: P04Draft): P04Run {
    if (doc.status !== 'DRAFT') {
      throw new AppError({
        kind: 'config',
        message: 'Phiếu nháp không còn ở trạng thái DRAFT để chỉnh sửa.',
      });
    }
    const items = clone(doc.items);
    const uiCodes: ScannedCode[] = items.map((item, idx) => {
      const box = parseComponentBoxCode(item.raw_code);
      const parsed = parseScanPayload(item.raw_code);
      return {
        key: `${doc.document_id}:${idx}:${item.raw_code}`,
        raw: item.raw_code,
        sku: box?.sku ?? parsed.sku,
        item: parsed.item,
        boxNumber: item.box_number ?? box?.boxNumber,
        itemType: item.new_sku_type ?? undefined,
        quantity: item.quantity,
        source: item.scan_source,
        at: serverNow(),
      };
    });
    const rawServerName = doc.metadata.name ?? '';
    const displayName =
      rawServerName ||
      (typeof doc.title === 'string' && doc.title.trim()
        ? doc.title.trim()
        : '') ||
      (autoNameFromDocumentCode && doc.document_no ? doc.document_no : '');
    const hydrated: P04Run = {
      id: doc.document_id,
      identity: {
        documentId: doc.document_id,
        scanSessionId: doc.scan_session_id,
      },
      scope,
      ...(autoNameFromDocumentCode
        ? { nameMode: 'BE_DOCUMENT_NO' as const }
        : {}),
      ui: {
        ...initialInboundDraft,
        warehouseId: scope.warehouseId,
        warehouseName: state.context?.available_warehouses.find(
          w => w.warehouse_id === scope.warehouseId,
        )?.name,
        inboundCategory: doc.metadata.inbound_category,
        supplierId: doc.metadata.supplier_id ?? undefined,
        docDate: doc.metadata.doc_date,
        name: rawServerName,
        note: doc.metadata.note ?? '',
        codes: uiCodes,
        step: items.length > 0 ? 1 : 0,
      },
      items,
      rows: [],
      server: clone(doc),
      ...(doc.last_request_id && P03_UUID.test(doc.last_request_id)
        ? {
            saveReceipt: {
              request_id: doc.last_request_id,
              document_id: doc.document_id,
              scan_session_id: doc.scan_session_id,
              warehouse_id: doc.warehouse_id,
              operation: 'INBOUND' as const,
              command: 'SAVE' as const,
              outcome: 'SUCCEEDED' as const,
              version: doc.version,
            },
          }
        : {}),
      closed: false,
      updatedAt: serverNow(),
    };
    hydrated.savedBody = p04Body(hydrated);
    hydrated.ui = { ...hydrated.ui, name: displayName };
    return hydrated;
  }
  async function permission(action: 'read' | 'save' | 'record' | 'cancel') {
    const r = run(),
      c = await service.context(r.scope);
    run();
    emit({ context: c });
    if (
      c.warehouse_context.status !== 'READY' ||
      c.warehouse_status !== 'ACTIVE' ||
      !c.inbound_supported ||
      !c.permissions[action]
    )
      throw new AppError({
        kind: 'http',
        code:
          c.warehouse_context.error_code ?? 'WAREHOUSE_OR_PERMISSION_DENIED',
        message:
          'Kho hoặc quyền nhập chưa cho phép thao tác. Phiếu được giữ nguyên.',
      });
  }
  async function setPending(
    command: P03RequestCommand,
    body: Pending['body'],
    key = createP03RequestId(),
    version = run().server?.version ?? 0,
  ) {
    const r = run();
    if (
      r.ownerChecks?.some(
        c => c.outcome === 'UNKNOWN' || c.outcome === 'IN_FLIGHT',
      )
    )
      throw new AppError({
        kind: 'blocked_by_gate',
        code: 'P04_CHECK_OUTCOME_UNKNOWN',
        message:
          'Lượt kiểm tra cũ chưa rõ kết quả. Giữ nguyên; không gửi thêm lệnh.',
      });
    const bound = await admit(r.scope, command, version);
    run();
    const requestId = createP03RequestId();
    if (requestId === key)
      throw new AppError({
        kind: 'config',
        code: 'P04_TRACE_KEY_CONFLICT',
        message: 'Không dùng operation key làm trace.',
      });
    r.pending = {
      requestId,
      shiftId: bound.shiftId,
      command,
      key,
      body: clone(body),
      version,
      outcome: 'IN_FLIGHT',
    };
    emit();
    return clone(r.pending);
  }
  function failure(error: unknown, bootstrapStage?: P04BootstrapStage) {
    const e = toAppError(error),
      r = state.run;
    if (r?.pending?.outcome === 'IN_FLIGHT') {
      r.pending.message = p03ErrorMessage(e);
      r.pending.outcome = uncertainP03(e)
        ? 'UNKNOWN'
        : [
            'STALE_VERSION',
            'IDEMPOTENCY_CONFLICT',
            'REQUEST_IDENTITY_MISMATCH',
            'DRAFT_STATE_CONFLICT',
            'DRAFT_OUTCOME_UNKNOWN',
          ].includes(e.code ?? '')
        ? 'CONFLICT'
        : 'FAILED';
    }
    if (bootstrapStage && !r?.pending &&
        !r?.ownerChecks?.some(c => c.outcome === 'IN_FLIGHT' || c.outcome === 'UNKNOWN')) {
      const readError = p04BootstrapError(e, bootstrapStage);
      logger.warn('P04 bootstrap read failed', readError.diagnostic);
      emit({ message: readError.message, messageCode: e.code, bootstrapFailure: readError.diagnostic });
    } else {
      emit({ message: p03ErrorMessage(e), messageCode: e.code });
    }
  }
  async function mutation(p: Pending) {
    const r = run();
    if (!p.requestId || !p.shiftId)
      throw new AppError({
        kind: 'blocked_by_gate',
        code: 'P04_LEGACY_INTENT_CHECK_ONLY',
        message:
          'Yêu cầu cũ thiếu trace/ca đã lưu. Giữ nguyên và chỉ đối chiếu bằng GET; không gắn định danh mới để gửi lại.',
      });
    await admit(r.scope, p.command, p.version, p.shiftId);
    run();
    const binding: P04CommandBinding = {
      requestId: p.requestId,
      shiftId: p.shiftId,
    };
    r.pending = clone({ ...p, outcome: 'IN_FLIGHT' });
    emit();
    if (p.command === 'SAVE') {
      const saved = await service.save(
        r.scope,
        r.identity,
        p.body as P04Body,
        p.key,
        p.version,
        binding,
      );
      run();
      r.server = saved.document;
      r.savedBody = clone(p.body as P04Body);
      r.saveReceipt = saved.receipt;
      r.completed = [
        ...(r.completed ?? []),
        { request: clone(p), receipt: saved.receipt },
      ];
      r.pending = undefined;
      assignDocumentName(r);
      emit();
      return;
    }
    if (p.command === 'RECORD') {
      const recorded = await service.record(
        r.scope,
        r.identity,
        p.version,
        p.key,
        binding,
      );
      run();
      r.result = {
        data: recorded.data,
        receipt: recorded.receipt,
        sentAt: recorded.sentAt,
      };
      r.completed = [
        ...(r.completed ?? []),
        { request: clone(p), receipt: recorded.receipt },
      ];
      r.pending = undefined;
      emit({ message: undefined });
      return;
    }
    const body = p.body as { confirmed_request_id: string; reason: string };
    const cancelled = await service.cancel(
      r.scope,
      r.identity,
      p.version,
      p.key,
      body.confirmed_request_id,
      body.reason,
      binding,
    );
    run();
    r.server = cancelled.document;
    r.pending = undefined;
    r.closed = true;
    emit();
  }
  async function save() {
    const r = run();
    if (r.pending)
      throw new AppError({
        kind: 'config',
        message: 'Cần đối chiếu yêu cầu trước khi lưu/gửi tiếp.',
      });
    if (r.result || r.server?.status === 'CANCELLED')
      throw new AppError({
        kind: 'config',
        message: 'Phiếu đã kết thúc; không lưu lại.',
      });
    // Capability/warehouse/permission may change while S01 is open. Read the
    // authoritative context before deciding whether this snapshot can be sent.
    await permission('save');
    if (
      r.ui.inboundCategory &&
      (state.context?.ui_metadata_extension !== 'p04-ui-options-v1' ||
        !state.context.inbound_categories?.some(
          c => c.id === r.ui.inboundCategory,
        ))
    )
      throw new AppError({
        kind: 'config',
        code: 'P04_CATEGORY_CONTRACT_PENDING',
        message:
          'Loại nhập đã chọn được giữ trên thiết bị. Backend DEV chưa công bố bản cập nhật ba loại nhập; chưa lưu/gửi để tránh mất lựa chọn.',
      });
    const body = p04Body(r);
    if (
      r.savedBody &&
      JSON.stringify(r.savedBody) === JSON.stringify(body) &&
      (state.context?.document_number_assignment !== 'WITH_DRAFT_SAVE' ||
        r.server?.document_no)
    )
      return;
    if (!r.server) {
      await verifyDraftLimit(r.scope, r.identity.documentId);
    }
    await mutation(await setPending('SAVE', body));
  }
  async function ownerCheck<T>(
    command: 'VALIDATE' | 'REVIEW',
    body: unknown,
    send: (binding: P04CommandBinding) => Promise<T>,
  ): Promise<T> {
    const r = run();
    if (
      r.ownerChecks?.some(
        c => c.outcome === 'UNKNOWN' || c.outcome === 'IN_FLIGHT',
      )
    )
      throw new AppError({
        kind: 'blocked_by_gate',
        code: 'P04_CHECK_OUTCOME_UNKNOWN',
        message: 'Lượt kiểm tra cũ chưa rõ kết quả; không tự kiểm tra/gửi lại.',
      });
    const version = r.server!.version,
      bound = await admit(r.scope, command, version);
    run();
    const intent = {
      command,
      requestId: createP03RequestId(),
      shiftId: bound.shiftId,
      version,
      body: clone(body),
      outcome: 'IN_FLIGHT' as const,
    };
    r.ownerChecks = [...(r.ownerChecks ?? []), intent];
    emit();
    try {
      const response = await send(intent);
      run();
      r.ownerChecks = r.ownerChecks!.map(c =>
        c.requestId === intent.requestId ? { ...c, outcome: 'SUCCEEDED' } : c,
      );
      emit();
      return response;
    } catch (error) {
      // No receipt protocol for these read-only POSTs: do not fabricate one.
      r.ownerChecks = r.ownerChecks!.map(c =>
        c.requestId === intent.requestId
          ? { ...c, outcome: uncertainP03(error) ? 'UNKNOWN' : 'FAILED' }
          : c,
      );
      emit();
      throw error;
    }
  }
  async function operation(fn: () => Promise<unknown>, bootstrapStage?: () => P04BootstrapStage | undefined) {
    if (locked || disposed) return false;
    locked = true;
    emit({ busy: true, message: undefined, messageCode: undefined, bootstrapFailure: undefined });
    try {
      await fn();
      return true;
    } catch (e) {
      failure(e, bootstrapStage?.());
      return false;
    } finally {
      locked = false;
      emit({ busy: false });
    }
  }
  function updateUiCode(row: P04Row, item: P04Item) {
    const r = run(),
      resolved = row.resolved!;
    const code: ScannedCode = {
      key: resolved.item_id ?? resolved.item_unique ?? item.raw_code,
      raw: item.raw_code,
      sku: resolved.sku_code,
      skuName: resolved.sku_name ?? undefined,
      itemId: resolved.item_id ?? undefined,
      item: resolved.serial_number ?? resolved.item_unique ?? undefined,
      itemType: item.new_sku_type ?? undefined,
      quantity: row.quantity!,
      boxNumber: item.box_number ?? undefined,
      source: item.scan_source,
      at: serverNow(),
    };
    r.ui = { ...r.ui, codes: [...r.ui.codes, code] };
  }
  async function validate(
    raw: string,
    source: P04Item['scan_source'],
    options: Partial<P04Item> = {},
    event = createP03RequestId(),
  ): Promise<P04Row> {
    const r = run();
    await permission('save');
    await save();
    await service.scanSession(r.scope, r.identity, r.server!.version);
    const item = {
      ...options,
      raw_code: raw,
      scan_source: source,
      quantity: options.quantity ?? 1,
    };
    return ownerCheck(
      'VALIDATE',
      {
        warehouse_id: r.scope.warehouseId,
        scan_session_id: r.identity.scanSessionId,
        client_event_id: event,
        item,
      },
      binding =>
        service.validate(
          r.scope,
          r.identity,
          r.server!.version,
          event,
          item,
          binding,
        ),
    );
  }
  function attempt(raw: string, row: P04Row) {
    const r = run();
    r.ui = {
      ...r.ui,
      scanAttempts: [
        ...(r.ui.scanAttempts ?? []),
        {
          raw,
          at: serverNow(),
          kind:
            row.outcome === 'ACCEPTED'
              ? 'valid'
              : row.outcome === 'DUPLICATE'
              ? 'duplicate'
              : 'invalid',
          reason:
            row.outcome === 'ACCEPTED' ? undefined : p04ScanMessage(row, raw),
          reasonCode: row.reason_code ?? undefined,
        },
      ],
    };
    emit();
  }
  async function applyRow(
    raw: string,
    source: P04Item['scan_source'],
    row: P04Row,
    options: Partial<P04Item>,
  ) {
    const r = run();
    attempt(raw, row);
    if (row.outcome !== 'ACCEPTED') return;
    const resolved = row.resolved!,
      item: P04Item = {
        raw_code: raw,
        scan_source: source,
        quantity: row.quantity!,
        item_type: resolved.item_type,
        ...(resolved.box_number ? { box_number: resolved.box_number } : {}),
        ...(options.new_sku_type ? { new_sku_type: options.new_sku_type } : {}),
      };
    r.items.push(item);
    r.rows.push(row);
    updateUiCode(row, item);
    emit({ review: undefined });
    await save();
  }
  return {
    snapshot,
    isCurrent(expected: P04RunBinding) {
      try {
        const current = run();
        return (
          current.id === expected.id &&
          sameP03Scope(current.scope, expected.scope) &&
          current.identity.documentId === expected.identity.documentId &&
          current.identity.scanSessionId === expected.identity.scanSessionId
        );
      } catch {
        return false;
      }
    },
    view(patch: P04ViewState) {
      if (disposed) return;
      let r: P04Run;
      try {
        r = run();
      } catch {
        return;
      }
      r.view = {
        ...r.view,
        ...patch,
        scroll: { ...r.view?.scroll, ...patch.scroll },
      };
      repository.put(clone(r));
    },
    async begin(
      returnDocumentId?: string,
      seed?: {
        supplierId: string | null;
        supplierName?: string;
        note: string;
        docDate?: string;
      },
      resumeDraftId?: string,
      startNew = false,
    ) {
      let stage: P04BootstrapStage | undefined = 'session';
      const ok = await operation(async () => {
        emit({recovery:undefined});
        const scope = p03Scope(getSession());
        stage = 'context';
        const context = await service.context(scope);
        emit({ context });
        if (
          context.warehouse_context.status !== 'READY' ||
          context.warehouse_status !== 'ACTIVE'
        )
          throw new AppError({
            kind: 'config',
            code:
              context.warehouse_status === 'INACTIVE'
                ? 'WAREHOUSE_INACTIVE'
                : 'WAREHOUSE_CONTEXT_REQUIRED',
            message: 'Kho chưa xác nhận hoạt động. Phiếu được giữ nguyên.',
          });
        stage = 'types';
        const types = await service.types(scope);
        state.types = types;
        stage = 'local-drafts';
        const retainedRuns = storage.keys().filter(key => key.startsWith('p04.runs.v1/')).map(key => {
          const value = storage.getObject<unknown>(key);
          assertReadableP04Run(value, key.slice('p04.runs.v1/'.length));
          return value as P04Run;
        });
        const scopedRuns = retainedRuns
          .filter(r => {
            const actorOk = !r.scope?.actorId || r.scope.actorId === scope.actorId;
            const whOk = !r.scope?.warehouseId || r.scope.warehouseId === scope.warehouseId;
            return actorOk && whOk;
          })
          .sort((a, b) => b.updatedAt - a.updatedAt);
        const candidates = scopedRuns.filter(r => !r.closed);
        const localCandidate = resumeDraftId
          ? scopedRuns.find(
              r =>
                r.identity.documentId === resumeDraftId &&
                !r.result &&
                r.server?.status !== 'CANCELLED',
            )
          : returnDocumentId
          ? candidates.find(
              r => r.result?.data.document_id === returnDocumentId,
            )
          : startNew
          ? undefined
          : candidates.find(r => !r.result && sameP03Scope(r.scope, scope));
        let candidate = localCandidate;
        // A new login cannot take ownership of a retained draft or its intents.
        // Token refresh keeps the same auth session and passes this guard.
        if (candidate && !sameP03Scope(candidate.scope, scope)) {
          if(candidate.pending||candidate.ownerChecks?.some(c=>c.outcome==='UNKNOWN'||c.outcome==='IN_FLIGHT'))
            emit({run:undefined,recovery:{runId:candidate.id,documentNo:candidate.server?.document_no??candidate.ui.name,status:'REQUIRED',command:candidate.pending?.command}});
          throw new AppError({
            kind: 'cancelled',
            code: 'P04_SESSION_CHANGED',
            message: 'Phiên hoặc kho đã thay đổi. Dữ liệu vẫn được giữ.',
          });
        }
        let hydratedFromServer = false;
        if (
          resumeDraftId &&
          !candidate &&
          typeof service.detailById === 'function'
        ) {
          try {
            stage = 'restore-draft';
            const remote = await service.detailById(scope, resumeDraftId);
            if (remote.status === 'DRAFT') {
              candidate = hydrateServerRun(scope, remote);
              hydratedFromServer = true;
            }
          } catch {
            // Fall through to the explicit resume error below when missing on BE.
          }
        }
        if ((returnDocumentId || resumeDraftId) && !candidate)
          throw new AppError({
            kind: 'config',
            message: resumeDraftId
              ? 'Chưa tìm thấy phiếu nháp ở trạng thái có thể chỉnh sửa trong tài khoản/kho hiện tại.'
              : 'Không tìm thấy kết quả của đúng phiếu trong phiên/kho này.',
          });
        // Default entry may create independent work after a fresh login, but
        // retained intents from another family still fence that new run.
        if (!returnDocumentId && (resumeDraftId || startNew || !candidate)) {
          const targetId = candidate?.identity.documentId;
          // A NEW document must see intents hidden by closed/result UI state.
          // Existing-target recovery retains its prior active-other rules.
          const otherRuns = (
            candidate ? candidates.filter(r => !r.result) : scopedRuns
          ).filter(r => r.identity.documentId !== targetId);
          for (const other of otherRuns) {
            if (
              other.pending ||
              other.ownerChecks?.some(
                c => c.outcome === 'IN_FLIGHT' || c.outcome === 'UNKNOWN',
              )
            ) {
              emit({run:undefined,recovery:{runId:other.id,documentNo:other.server?.document_no??other.ui.name,status:'REQUIRED',command:other.pending?.command??other.ownerChecks?.find(c=>c.outcome==='UNKNOWN'||c.outcome==='IN_FLIGHT')?.command}});
              throw new AppError({
                kind: 'blocked_by_gate',
                code: 'P04_OTHER_DRAFT_PENDING',
                message:
                  'Đang có phiếu Nhập kho khác cần đối chiếu kết quả trước khi chuyển phiếu.',
              });
            }
            if (
              !other.closed && !other.result &&
              sameP03Scope(other.scope, scope) && !isCleanP04Run(other)
            )
              throw new AppError({
                kind: 'blocked_by_gate',
                code: 'P04_OTHER_DRAFT_UNSAVED',
                message:
                  'Phiếu Nhập kho hiện tại có thay đổi chưa lưu. Lưu hoặc xác nhận bỏ phiếu trước khi chuyển phiếu.',
              });
          }
        }
        if (!candidate && !returnDocumentId && !resumeDraftId) {
          stage = 'draft-capacity';
          await verifyDraftLimit(scope);
        }
        stage = 'prepare-draft';
        if (candidate?.closed && resumeDraftId) {
          candidate.closed = false;
        }
        if (!returnDocumentId)
          for (const finished of candidates.filter(r => r.result && sameP03Scope(r.scope, scope))) {
            finished.closed = true;
            repository.put(clone(finished));
          }
        state.recovery=undefined;
        state.run = candidate ?? make(scope);
        if (!candidate && seed) {
          const currentDate = p08QuickDate(1, 'Asia/Ho_Chi_Minh');
          if (
            Array.from(seed.note).length > 1000 ||
            (seed.docDate !== undefined &&
              (!p08ValidDate(seed.docDate) ||
                seed.docDate < '2000-01-01' ||
                currentDate.date_mode !== 'DATE' ||
                seed.docDate > currentDate.date)) ||
            (seed.supplierId !== null &&
              !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(
                seed.supplierId,
              ))
          )
            throw new AppError({
              kind: 'config',
              message: 'Thông tin nhập kho từ Chứng từ chưa hợp lệ.',
            });
          state.run.ui = {
            ...state.run.ui,
            supplierId: seed.supplierId ?? undefined,
            supplierName: seed.supplierName,
            note: seed.note,
            ...(seed.docDate ? { docDate: seed.docDate } : {}),
          };
        }
        if (candidate?.pending?.outcome === 'IN_FLIGHT')
          candidate.pending.outcome = 'UNKNOWN';
        if (state.run.ownerChecks)
          state.run.ownerChecks = state.run.ownerChecks.map(c =>
            c.outcome === 'IN_FLIGHT' ? { ...c, outcome: 'UNKNOWN' } : c,
          );
        if (
          candidate?.server &&
          !candidate.pending &&
          !candidate.result &&
          !hydratedFromServer
        ) {
          stage = 'restore-draft';
          const current = await service.detail(scope, candidate.identity);
          if (
            current.version !== candidate.server.version ||
            current.status !== 'DRAFT'
          ) {
            emit({
              phase: 'error',
              message:
                'Nháp trên Web đã thay đổi. Giữ dữ liệu để đối chiếu, chưa ghi đè.',
            });
            return;
          }
          candidate.server = current;
          assignDocumentName(candidate);
        }
        if (candidate?.result) {
          stage = 'document-status';
          const observed = await service.document(
            scope,
            candidate.result.data.document_id,
          );
          candidate.result.postedOnWeb = observed.posted as boolean;
        }
        if (
          state.run.nameMode === 'BE_DOCUMENT_NO' &&
          !state.run.ui.name &&
          !state.run.pending &&
          !state.run.result &&
          context.document_number_assignment !== 'WITH_DRAFT_SAVE'
        )
          throw new AppError({
            kind: 'config',
            code: 'P04_NUMBERING_CONTRACT_REQUIRED',
            message:
              'Máy chủ chưa công bố cấp mã phiếu khi lưu nháp theo P04. Phiếu được giữ nguyên; cần đồng bộ contract trước khi tiếp tục.',
          });
        if (
          !candidate &&
          !state.run.pending &&
          !state.run.result &&
          context.document_number_assignment === 'WITH_DRAFT_SAVE' &&
          !state.run.server?.document_no
        ) {
          // Only a new run may allocate its number on entry. Merely opening an
          // older checkpoint must not write/upgrade it; explicit owner intent
          // after its resume/UNKNOWN checks still uses the original identity.
          // SAVE performs GET/admission preflights before it creates an intent.
          // failure() distinguishes those reads from an existing pending intent;
          // a dispatched SAVE still keeps its original UNKNOWN/reconcile path.
          stage = 'prepare-draft';
          await save();
        }
        emit({
          phase: 'ready',
          resume:
            !!candidate &&
            !candidate.pending &&
            !candidate.result &&
            !!(candidate.server || candidate.ui.name || candidate.items.length),
          message:
            candidate?.pending?.outcome === 'FAILED'
              ? candidate.pending.message ??
                'Yêu cầu lần trước đã bị từ chối. Kiểm tra trạng thái phiếu trước khi sửa hoặc bắt đầu lượt mới.'
              : undefined,
        });
      }, () => stage);
      if (!ok) emit({ phase: 'error' });
      return ok;
    },
    recoverBlocking() {
      return operation(async()=>{
        const recovery=state.recovery;
        if(!recovery||recovery.status==='RESOLVED')return;
        const observer=p03Scope(getSession());
        const key='p04.runs.v1/'+recovery.runId;
        const value=storage.getObject<unknown>(key);
        assertReadableP04Run(value,recovery.runId);
        const retained=clone(value as P04Run);
        if(retained.scope.actorId!==observer.actorId||retained.scope.warehouseId!==observer.warehouseId)
          throw new AppError({kind:'blocked_by_gate',code:'P04_RECOVERY_SCOPE_MISMATCH',message:'Tài khoản hoặc kho đã thay đổi. Yêu cầu cũ được giữ nguyên.'});
        if(typeof service.recovery!=='function')throw new AppError({kind:'config',code:'P04_RECOVERY_UNAVAILABLE',message:'Máy chủ chưa hỗ trợ đối soát an toàn. Không xóa dữ liệu hoặc gửi lại phiếu.'});
        const before=JSON.stringify(value);
        const originalPending=retained.pending;
        const check=retained.ownerChecks?.find(c=>c.outcome==='UNKNOWN'||c.outcome==='IN_FLIGHT');
        const intent:P04RecoveryIntent|undefined=originalPending?{key:originalPending.key,version:originalPending.version,command:originalPending.command}
          :check?{key:check.requestId,version:check.version,command:check.command}:undefined;
        if(!intent||!P03_UUID.test(intent.key))throw new AppError({kind:'blocked_by_gate',code:'P04_RECOVERY_IDENTITY_REQUIRED',message:'Yêu cầu cũ thiếu định danh để đối soát. Phiếu được giữ nguyên; cần kiểm tra nhật ký gốc.'});
        const proof=await service.recovery(observer,retained.scope,retained.identity,intent);
        if(disposed||!sameP03Scope(observer,p03Scope(getSession()))||state.recovery?.runId!==retained.id)
          throw new AppError({kind:'cancelled',code:'P04_SESSION_CHANGED',message:'Phiên đã thay đổi trong lúc đối soát. Dữ liệu được giữ nguyên.'});
        if(JSON.stringify(storage.getObject(key))!==before)
          throw new AppError({kind:'blocked_by_gate',code:'P04_RECOVERY_JOURNAL_CHANGED',message:'Phiếu trên máy vừa thay đổi. Đọc lại để đối soát đúng yêu cầu, chưa ghi đè.'});
        if(!proof.resolved) {
          emit({recovery:{...recovery,status:'UNRESOLVED',message:'Chưa có biên nhận xác nhận yêu cầu gốc. Giữ nguyên phiếu; không gửi lại và chưa tạo phiếu mới.'},message:undefined});
          return;
        }
        retained.recoveryHistory=[...(retained.recoveryHistory??[]),{intent:clone(originalPending??check),proof:clone(proof)}];
        if(originalPending&&proof.receipt) {
          retained.completed=[...(retained.completed??[]),{request:clone(originalPending),receipt:clone(proof.receipt)}];
          retained.pending=undefined;
          if(sameP03Scope(retained.scope,observer)&&proof.document.status==='DRAFT') {
            const current=await service.detail(observer,retained.identity);
            if(disposed||!sameP03Scope(observer,p03Scope(getSession()))||JSON.stringify(storage.getObject(key))!==before)
              throw new AppError({kind:'cancelled',code:'P04_RECOVERY_JOURNAL_CHANGED',message:'Phiên hoặc phiếu đã thay đổi. Dữ liệu gốc được giữ nguyên.'});
            retained.server=current;
            if(originalPending.command==='SAVE')retained.savedBody=clone(originalPending.body as P04Body);
          }
          if(proof.document.status==='CANCELLED')retained.closed=true;
        } else if(check&&proof.outcome==='READ_ONLY_NOT_RECORDED') {
          // No successful inspection is fabricated. UNKNOWN is preserved above;
          // FAILED here means its result cannot be reused for a new write.
          retained.ownerChecks=retained.ownerChecks!.map(c=>c.requestId===check.requestId?{...c,outcome:'FAILED'}:c);
        }
        if(proof.record_result) {
          retained.result={data:clone(proof.record_result.data),receipt:clone(proof.record_result.receipt),
            sentAt:proof.record_result.receipt.committed_at,postedOnWeb:proof.record_result.posted_on_web};
        }
        retained.updatedAt=serverNow();
        repository.put(retained);
        const unresolved=!!retained.pending||retained.ownerChecks?.some(c=>c.outcome==='UNKNOWN'||c.outcome==='IN_FLIGHT');
        emit({run:undefined,message:undefined,recovery:{runId:retained.id,documentNo:proof.document.document_no??recovery.documentNo,
          status:unresolved?'REQUIRED':'RESOLVED',businessDocumentId:proof.record_result?.data.document_id,
          message:unresolved?'Đã xác minh một yêu cầu. Còn lượt kiểm tra cũ cần đối soát.':proof.record_result
            ?(proof.record_result.posted_on_web?'Đã xác nhận biên nhận gốc và phiếu đã ghi sổ trên Web. Không gửi lại phiếu.':'Đã xác nhận Web nhận phiếu. Không gửi lại phiếu.')
            :proof.outcome==='READ_ONLY_NOT_RECORDED'?'Lượt kiểm tra cũ không ghi dữ liệu kho. Kết quả cũ không được dùng để gửi phiếu; cần kiểm tra lại khi tiếp tục.'
            :'Đã xác nhận biên nhận gốc. Dữ liệu phiếu cũ vẫn được giữ trên máy và Web.'}});
      });
    },
    metadata(ui: InboundDraft) {
      const r = run();
      if (locked || r.pending || r.result) return false;
      const currentNoteLen = Array.from(r.ui.note ?? '').length;
      const nextNoteLen = Array.from(ui.note ?? '').length;
      if (
        ui.warehouseId !== r.scope.warehouseId ||
        ui.name.length > 200 ||
        (nextNoteLen > 200 && nextNoteLen >= currentNoteLen) ||
        ((r.items.length || r.ui.scanAttempts?.length) &&
          ui.inboundCategory !== r.ui.inboundCategory)
      )
        return false;
      r.ui = {
        ...ui,
        ...(r.nameMode === 'BE_DOCUMENT_NO' ? { name: r.ui.name } : {}),
        codes: r.ui.codes,
        scanAttempts: r.ui.scanAttempts,
      };
      emit({ review: undefined });
      return true;
    },
    resume() {
      try {
        const r = run();
        if (r.ui.step === 2 && !state.review && !r.pending && !r.result)
          r.ui = { ...r.ui, step: 1 };
        emit({ resume: false });
        return true;
      } catch (error) {
        // Resume is called synchronously by the panel and Android Back.
        // Reject stale ownership without closing the panel or changing intents.
        emit({ message: toAppError(error).message });
        return false;
      }
    },
    requestDocumentNumber() {
      return operation(async () => {
        const r = run();
        if (
          state.resume ||
          r.pending ||
          r.result ||
          r.closed ||
          r.ui.step !== 0 ||
          r.nameMode !== 'BE_DOCUMENT_NO'
        )
          throw new AppError({
            kind: 'blocked_by_gate',
            message:
              'Phiếu đang khóa hoặc cần đối chiếu. Không gửi thêm yêu cầu cấp số.',
          });
        await permission('save');
        if (state.context?.document_number_assignment !== 'WITH_DRAFT_SAVE')
          throw new AppError({
            kind: 'config',
            code: 'P04_NUMBERING_CONTRACT_REQUIRED',
            message:
              'Máy chủ chưa hỗ trợ cấp mã khi SAVE. Dữ liệu vẫn được giữ.',
          });
        if (!r.server?.document_no) await save();
        assignDocumentName(r);
        if (!r.server?.document_no || !r.ui.name)
          throw new AppError({
            kind: 'parse',
            code: 'P04_DOCUMENT_NUMBER_REQUIRED',
            message:
              'SAVE đã được đối chiếu nhưng chưa có mã phiếu hợp lệ từ máy chủ. Chưa thể tiếp tục quét.',
          });
        emit({ message: 'Mã phiếu nhập đã được máy chủ xác nhận.' });
      });
    },
    next() {
      return operation(async () => {
        const r = run();
        if (state.resume || r.pending || r.result) return;
        assignDocumentName(r);
        if (r.nameMode === 'BE_DOCUMENT_NO' && !r.ui.name)
          throw new AppError({
            kind: 'config',
            code: 'P04_DOCUMENT_NUMBER_REQUIRED',
            message: 'Chưa có mã phiếu do máy chủ cấp. Chưa thể tiếp tục quét.',
          });
        if (Array.from(r.ui.note??'').length>200)
          throw new AppError({kind:'config',code:'P04_NOTE_TOO_LONG',message:'Ghi chú tối đa 200 ký tự. Nội dung cũ được giữ nguyên; vui lòng chỉnh trước khi tiếp tục.'});
        if (!r.ui.name.trim() || r.ui.name.length>200)
          throw new AppError({
            kind: 'config',
            message: 'Nhập Tên phiếu hợp lệ trước khi tiếp tục.',
          });
        if (!state.types.some(t => t.allowed && t.id === 'receipt'))
          throw new AppError({
            kind: 'config',
            message: 'Chưa xác minh loại nhập được phép.',
          });
        await save();
        if (r.ui.step === 0) {
          await service.scanSession(r.scope, r.identity, r.server!.version);
          r.ui = { ...r.ui, step: 1 };
          emit();
        } else if (r.ui.step === 1) {
          await permission('save');
          const review = await ownerCheck(
            'REVIEW',
            {
              warehouse_id: r.scope.warehouseId,
              scan_session_id: r.identity.scanSessionId,
            },
            binding =>
              service.review(r.scope, r.identity, r.server!.version, binding),
          );
          enrichUiCodesFromReview(r, review);
          r.ui = { ...r.ui, step: 2 };
          emit({ review, message: undefined });
        }
      });
    },
    back() {
      try {
        const r = run();
        if (locked || r.pending || r.result) return false;
        epoch++;
        r.ui = { ...r.ui, step: r.ui.step === 2 ? 1 : 0 };
        emit();
        return true;
      } catch (error) {
        // Back is a synchronous UI callback. A changed session/warehouse must
        // keep the draft and surface the guarded error, never throw into the
        // React Native RedBox.
        const e = toAppError(error);
        if (state.run?.pending?.outcome === 'IN_FLIGHT') failure(e);
        else emit({ message: e.message });
        return false;
      }
    },
    removeNewestSku(sku: string | undefined) {
      return operation(async () => {
        const r = run();
        if (state.resume || r.pending || r.result) return;
        const nextUi = removeNewestSkuCode(r.ui, sku);
        if (nextUi.codes.length === r.ui.codes.length) return;
        const removed = r.ui.codes.find(
          (code, idx) => nextUi.codes[idx] !== code,
        );
        if (removed) {
          let rmIdx = -1;
          for (let i = r.items.length - 1; i >= 0; i--) {
            if (r.items[i]?.raw_code === removed.raw) {
              rmIdx = i;
              break;
            }
          }
          if (rmIdx >= 0) {
            r.items.splice(rmIdx, 1);
            if (rmIdx < r.rows.length) r.rows.splice(rmIdx, 1);
          }
        }
        r.ui = nextUi;
        emit({ review: undefined });
        await save();
        if (r.items.length === 0) {
          r.ui = { ...r.ui, step: 1 };
          emit({ review: undefined });
          return;
        }
        await permission('save');
        const review = await ownerCheck(
          'REVIEW',
          {
            warehouse_id: r.scope.warehouseId,
            scan_session_id: r.identity.scanSessionId,
          },
          binding =>
            service.review(r.scope, r.identity, r.server!.version, binding),
        );
        enrichUiCodesFromReview(r, review);
        emit({ review, message: undefined });
      });
    },
    async scan(
      raw: string,
      source: P04Item['scan_source'],
      options: Partial<P04Item> = {},
      event = createP03RequestId(),
    ): Promise<{ row: P04Row; eventId: string; requiresInput: boolean }> {
      if (
        locked ||
        disposed ||
        state.resume ||
        run().pending ||
        run().ui.step !== 1
      )
        throw new AppError({
          kind: 'config',
          message: 'Phiên quét đang bận hoặc cần đối chiếu.',
        });
      if (!raw.trim() || raw.length > 512)
        throw new AppError({
          kind: 'config',
          message: 'Mã quét phải có 1–512 ký tự; dữ liệu gốc được giữ nguyên.',
        });
      const generation = epoch;
      let output:
        | { row: P04Row; eventId: string; requiresInput: boolean }
        | undefined;
      await operation(async () => {
        const row = await validate(raw, source, options, event);
        if (generation !== epoch || disposed)
          throw new AppError({
            kind: 'cancelled',
            message: 'Đã rời phiên quét.',
          });
        const resolved = row.resolved,
          requiresInput =
            !!resolved &&
            ((resolved.requires_quantity && options.quantity === undefined) ||
              (resolved.requires_new_sku_type && !options.new_sku_type));
        output = { row, eventId: event, requiresInput };
        if (!requiresInput) await applyRow(raw, source, row, options);
      });
      if (!output)
        throw new AppError({
          kind: 'unknown',
          message:
            state.message ?? 'Chưa xác minh được mã; giữ nguyên dữ liệu.',
        });
      return output;
    },
    record() {
      return operation(async () => {
        const r = run();
        if (r.result || r.pending) return;
        await permission('record');
        await save();
        const review = await ownerCheck(
          'REVIEW',
          {
            warehouse_id: r.scope.warehouseId,
            scan_session_id: r.identity.scanSessionId,
          },
          binding =>
            service.review(r.scope, r.identity, r.server!.version, binding),
        );
        emit({ review });
        if (
          !review.can_record ||
          review.items.some(row => row.outcome !== 'ACCEPTED')
        )
          throw new AppError({
            kind: 'http',
            code: 'P04_REVALIDATION_FAILED',
            message: 'Kiểm tra lại mã và số lượng trước khi gửi.',
          });
        await mutation(
          await setPending('RECORD', {
            warehouse_id: r.scope.warehouseId,
            scan_session_id: r.identity.scanSessionId,
          }),
        );
      });
    },
    reconcileOwnerCheck() {
      return operation(async () => {
        const r = run(),
          ticket = epoch,
          pending = (r.ownerChecks ?? []).filter(c =>
            ['UNKNOWN', 'IN_FLIGHT'].includes(c.outcome),
          );
        if (pending.length !== 1)
          throw new AppError({
            kind: 'blocked_by_gate',
            code: 'P04_CHECK_RECONCILE_REQUIRED',
            message: 'Cần đúng một lượt kiểm tra chưa rõ kết quả.',
          });
        const intent = pending[0];
        if (r.server?.version !== intent.version)
          throw new AppError({
            kind: 'blocked_by_gate',
            code: 'P04_CHECK_VERSION_CHANGED',
            message:
              'Version nháp không còn khớp lượt kiểm tra gốc. Giữ dữ liệu để đối chiếu.',
          });
        // The read-only POST has no separate receipt endpoint. A lost response
        // may only be checked by replaying the exact original intent: same
        // command/body/version/shift/trace. Do not narrow it to a freshly
        // constructed header pair or expose the local UNKNOWN transition as a
        // different request identity.
        const binding = {
          ...clone(intent),
          outcome: 'IN_FLIGHT' as const,
        };
        const body = intent.body as {
          warehouse_id?: string;
          scan_session_id?: string;
          client_event_id?: string;
          item?: P04Item;
        };
        if (
          body.warehouse_id !== r.scope.warehouseId ||
          body.scan_session_id !== r.identity.scanSessionId
        )
          throw new AppError({
            kind: 'parse',
            code: 'P04_CHECK_BODY_INVALID',
            message: 'Định danh lượt kiểm tra cũ không khớp phiếu.',
          });
        await permission('read');
        if (intent.command === 'VALIDATE') {
          if (!body.client_event_id || !body.item)
            throw new AppError({
              kind: 'parse',
              code: 'P04_CHECK_BODY_INVALID',
              message: 'Không đọc được body kiểm mã gốc.',
            });
          await service.validate(
            r.scope,
            r.identity,
            intent.version,
            body.client_event_id,
            body.item,
            binding,
          );
        } else
          await service.review(r.scope, r.identity, intent.version, binding);
        if (ticket !== epoch || run() !== r) return;
        r.ownerChecks = r.ownerChecks!.map(c =>
          c.requestId === intent.requestId ? { ...c, outcome: 'SUCCEEDED' } : c,
        );
        emit({
          message:
            'Đã đối chiếu lượt kiểm tra cũ. Thực hiện lại bước quét/kiểm tra để tiếp tục.',
        });
      });
    },
    check() {
      return operation(async () => {
        const r = run(),
          p = r.pending;
        if (!p) return;
        await permission('read');
        const response = await service.reconcile(
          r.scope,
          r.identity,
          p.key,
          p.command,
        );
        run();
        if (response.outcome === 'UNKNOWN') {
          r.pending = {
            ...p,
            outcome: 'UNKNOWN',
            retryAllowed: response.retry === 'SAME_REQUEST_ONLY',
          };
          emit({
            message: 'Chưa xác định kết quả. Giữ nguyên phiếu và yêu cầu.',
          });
          return;
        }
        if (p.command === 'RECORD') {
          const verified = parseP04Record(
            { status: 200, data: response.response },
            r.scope,
            r.identity,
            p.key,
            p.version,
          );
          r.result = {
            data: verified.data,
            receipt: verified.receipt,
            sentAt: verified.sentAt,
            postedOnWeb: response.state === 'POSTED',
          };
          r.pending = undefined;
          emit({ message: undefined });
          return;
        }
        const current = await service.detail(r.scope, r.identity);
        r.server = current;
        if (
          p.command === 'SAVE' &&
          current.status === 'DRAFT' &&
          current.version === p.version + 1
        ) {
          r.savedBody = clone(p.body as P04Body);
          r.saveReceipt = response.receipt as unknown as P03Receipt;
          r.pending = undefined;
          assignDocumentName(r);
          emit({
            phase: 'ready',
            messageCode: undefined,
            message: 'Đã xác nhận lưu nháp trên Web.',
          });
          return;
        }
        if (p.command === 'CANCEL' && current.status === 'CANCELLED') {
          r.pending = undefined;
          r.closed = true;
          emit({ message: 'Đã xác nhận hủy nháp.' });
          return;
        }
        r.pending = { ...p, outcome: 'CONFLICT', retryAllowed: false };
        emit({
          message:
            'Trạng thái hiện tại đã thay đổi. Giữ dữ liệu; chưa gửi lại.',
        });
      });
    },
    retry() {
      return operation(async () => {
        const r = run(),
          p = r.pending;
        if (!p || p.outcome !== 'UNKNOWN' || p.retryAllowed !== true) return;
        await permission(
          p.command === 'CANCEL'
            ? 'cancel'
            : p.command === 'RECORD'
            ? 'record'
            : 'save',
        );
        await mutation(p);
      });
    },
    recoverRejected(startFresh = false) {
      return operation(async () => {
        const r = run(),
          p = r.pending;
        if (!p || p.outcome !== 'FAILED') return;
        await permission('read');
        const current = await service.detail(r.scope, r.identity);
        if (
          current.status !== 'DRAFT' ||
          current.business_document_id ||
          current.version !== p.version
        )
          throw new AppError({
            kind: 'parse',
            message:
              'Chưa xác nhận phiếu có thể sửa. Giữ nguyên yêu cầu để đối chiếu.',
          });
        r.server = current;
        r.pending = undefined;
        emit({
          review: undefined,
          message: 'Đã xác nhận phiếu chưa ghi nhận. Dữ liệu được giữ để sửa.',
        });
        if (startFresh) {
          r.closed = true;
          repository.put(clone(r));
          epoch++;
          state.run = make(r.scope);
          emit({ message: undefined, resume: false });
          if (state.context?.document_number_assignment === 'WITH_DRAFT_SAVE')
            await save();
        }
      });
    },
    saveAndLeave() {
      return operation(async () => {
        await save();
        emit({ resume: false });
      });
    },
    cancel(reason: string) {
      return operation(async () => {
        const r = run();
        if (
          r.pending ||
          r.result ||
          r.ownerChecks?.some(
            c => c.outcome === 'IN_FLIGHT' || c.outcome === 'UNKNOWN',
          )
        )
          throw new AppError({
            kind: 'config',
            message:
              'Cần đối chiếu yêu cầu trước khi bỏ phiếu. Dữ liệu được giữ nguyên.',
          });

        // Never-saved work is a local discard and needs no server permission.
        if (!r.server && !r.saveReceipt) {
          r.closed = true;
        } else {
          const document = r.server;
          if (
            !document ||
            document.status !== 'DRAFT' ||
            document.business_document_id ||
            document.version < 1 ||
            !document.last_request_id ||
            !P03_UUID.test(document.last_request_id)
          )
            throw new AppError({
              kind: 'config',
              code: 'DRAFT_STATE_CONFLICT',
              message:
                'Chưa xác nhận nháp và lần lưu hiện tại để hủy. Dữ liệu được giữ nguyên.',
            });
          const receipt = parseP03Receipt(
            r.saveReceipt,
            document,
            document.last_request_id,
            'SAVE',
          );
          await permission('cancel');
          // Only the verified CANCEL response closes a server-backed run.
          // Failures retain the original pending intent for reconciliation.
          await mutation(
            await setPending(
              'CANCEL',
              {
                warehouse_id: r.scope.warehouseId,
                scan_session_id: r.identity.scanSessionId,
                confirmed_request_id: receipt.request_id,
                reason: reason.trim(),
              },
              createP03RequestId(),
              document.version,
            ),
          );
        }
        emit({ resume: false });
      });
    },
    newRun() {
      const r = run();
      if (locked || r.pending || (!r.result && !r.closed)) return false;
      r.closed = true;
      repository.put(clone(r));
      epoch++;
      state.run = make(r.scope);
      emit({ review: undefined, resume: false, message: undefined });
      if (state.context?.document_number_assignment === 'WITH_DRAFT_SAVE')
        void operation(save);
      return true;
    },
    finish() {
      const r = run();
      if (locked || r.pending || !r.result) return false;
      r.closed = true;
      emit();
      return true;
    },
    document() {
      const r = run();
      if (!r.result)
        throw new AppError({
          kind: 'config',
          message: 'Chưa có ID chứng từ đã xác nhận.',
        });
      return service.document(r.scope, r.result.data.document_id);
    },
    dismiss() {
      emit({ message: undefined });
    },
    dispose() {
      disposed = true;
      epoch++;
      if (state.run?.pending?.outcome === 'IN_FLIGHT') {
        state.run.pending.outcome = 'UNKNOWN';
        repository.put(clone(state.run));
      }
    },
  };
}
export type P04Flow = ReturnType<typeof createP04Flow>;
