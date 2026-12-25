/**
 * Soạn hàng theo phiếu xuất Web: chọn phiếu → quét → kiểm đủ/thiếu.
 * → xác nhận xuất kho (trừ tồn). In nhãn đóng gói vẫn làm trên Web.
 *
 * Chống ghi trùng, giống luồng nhận hàng theo phiếu: mỗi lệnh được lưu nguyên
 * vẹn trước khi gửi. Mất kết quả thì lệnh quét mã chỉ được gửi lại y hệt; lệnh
 * gỡ mã, lệnh theo thùng và lệnh xác nhận xuất chỉ được đối chiếu bằng GET.
 */
import { getActiveSession, type Session } from '../../auth/session';
import { AppError, toAppError } from '../../errors/AppError';
import {
  createPickingService,
  type PickingCarton,
  type PickingCartonBody,
  type PickingDocument,
  type PickingEntry,
  type PickingEntryPage,
  type PickingPage,
  type PickingPostBody,
  type PickingScanBody,
  type PickingService,
  type PickingSource,
  type PickingStatus,
  type PickingUnmatchBody,
  type PickingWriteResult,
} from '../../services/wms/outboundPicking';
import {
  createP03RequestId,
  p03Scope,
  sameP03Scope,
  uncertainP03,
  type P03Scope,
} from '../../services/wms/p03Drafts';
import { requireTierForWrite } from '../../services/wms/tierCheck';
import {
  verifyP04Admission,
  type P04Admission,
} from '../../shift/p04Admission';
import { createRepository } from '../../storage/repository';
import { getAppStorage, type KeyValueStorage } from '../../storage/storage';

export const PICKING_JOURNAL = 'outbound-picking.pending.v1';

interface PendingBase {
  readonly requestId: string;
  readonly shiftId: string;
  readonly version: number;
  readonly outcome: 'IN_FLIGHT' | 'UNKNOWN';
}
export type PickingPending =
  | (PendingBase & {
      readonly command: 'SCAN';
      readonly key: string;
      readonly body: PickingScanBody;
    })
  | (PendingBase & {
      readonly command: 'UNMATCH';
      readonly body: PickingUnmatchBody;
      readonly label: string;
    })
  | (PendingBase & {
      readonly command: 'CARTON';
      readonly body: PickingCartonBody;
    })
  | (PendingBase & {
      readonly command: 'POST';
      readonly key: string;
      readonly body: PickingPostBody;
      readonly label: string;
    });
export interface PickingJournal {
  readonly id: string;
  readonly documentId: string;
  readonly documentNo: string | null;
  readonly scope: P03Scope;
  readonly pending: PickingPending;
}
export interface PickingAttempt {
  readonly raw: string;
  readonly at: number;
  readonly kind: 'valid' | 'duplicate' | 'invalid';
  readonly reason?: string;
  readonly quantity: number;
  readonly sku?: string;
}
export type PickingStep =
  | 'list'
  | 'detail'
  | 'scan'
  | 'check'
  | 'entries'
  | 'done';
export interface PickingState {
  readonly step: PickingStep;
  readonly status: PickingStatus;
  readonly keyword: string;
  readonly list?: PickingPage;
  readonly document?: PickingDocument;
  readonly entries?: PickingEntryPage;
  /** Thùng vừa quét, đang chờ người dùng xác nhận đưa cả thùng vào phiếu. */
  readonly carton?: PickingCarton & { readonly source: PickingSource };
  readonly reading: boolean;
  readonly writing: boolean;
  readonly readError?: string;
  /** Thông báo phải đọc trước khi quét tiếp. */
  readonly notice?: string;
  readonly journal?: PickingJournal;
  /** Lệnh cũ thuộc phiên/ca khác: không được gửi lại, chỉ được xem rồi đóng. */
  readonly journalForeign: boolean;
  /** Phiếu khác của cùng người dùng và kho còn lệnh chưa rõ kết quả. */
  readonly unresolved: readonly PickingJournal[];
  readonly attempts: readonly PickingAttempt[];
}
export interface PickingOutcome {
  readonly accepted: boolean;
  readonly requiresInput?: boolean;
  readonly message?: string;
}

/** Lỗi của chính mã vừa quét: tính vào ô Trùng hoặc Lỗi. */
const CODE_ERRORS: Record<string, string> = {
  WRONG_SKU: 'Mã này không thuộc phiếu đang soạn.',
  SKU_NOT_FOUND: 'Mã hàng này không có trong danh mục.',
  SKU_INACTIVE: 'Mã hàng này đang ngừng sử dụng.',
  SKU_NOT_ACTIVE: 'Mã hàng này đang ngừng sử dụng.',
  PRODUCT_SKU_REQUIRED: 'Đây là mã linh kiện, không xuất ở phiếu này.',
  PHYSICAL_CODE_NOT_FOUND: 'Không tìm thấy mã này trong kho.',
  PHYSICAL_CODE_UNASSIGNED: 'Mã này chưa được gắn với sản phẩm nào.',
  UNKNOWN_CODE: 'Sản phẩm này chưa được nhập kho.',
  INVALID_PAYLOAD: 'Mã không đúng định dạng của Hoa Nam.',
  UNSUPPORTED_PAYLOAD_VERSION: 'Mã thuộc phiên bản tem chưa được hỗ trợ.',
  LEGACY_CODE_DISABLED: 'Tem mẫu cũ không còn được dùng cho sản phẩm.',
  ITEM_SKU_MISMATCH: 'Mã này không khớp với hàng trên phiếu.',
  ITEM_REQUIRED:
    'Hàng này cần quét mã riêng của từng sản phẩm, không dùng mã chung.',
  ITEM_NOT_AVAILABLE: 'Sản phẩm này không còn trong kho để xuất.',
  ITEM_ALREADY_MATCHED: 'Sản phẩm này đang được giữ cho một phiếu xuất khác.',
  ITEM_WAREHOUSE_MISMATCH: 'Sản phẩm này đang thuộc kho khác.',
  DUPLICATE_ITEM_IN_DOCUMENT: 'Mã này đã có trong phiếu.',
  DUPLICATE_ITEM_MATCH: 'Mã này đã có trong phiếu.',
  SCAN_EXCEEDS_REQUIRED: 'Đã đủ số lượng trên phiếu. Mã này chưa được cộng.',
  INSUFFICIENT_STOCK: 'Tồn kho không đủ để xuất mã này.',
  CARTON_NOT_FOUND: 'Không tìm thấy mã thùng này.',
  CARTON_EMPTY: 'Thùng này không còn sản phẩm nào trong kho.',
  CARTON_ALREADY_MATCHED: 'Mọi sản phẩm của thùng này đã có trong phiếu.',
  CARTON_ITEM_RESERVED:
    'Thùng này có sản phẩm đang được giữ cho phiếu khác. Hãy quét từng sản phẩm.',
  CARTON_MIXED_SKU: 'Thùng này có nhiều mã hàng. Hãy quét từng sản phẩm.',
  CARTON_EXCEEDS_REQUIRED:
    'Thùng này nhiều hơn số còn thiếu trên phiếu. Hãy quét từng sản phẩm.',
  CONTAINER_WAREHOUSE_MISMATCH: 'Thùng này đang thuộc kho khác.',
};
/** Lỗi của phiếu hoặc quyền: phải đọc thông báo, không tính là mã lỗi. */
const DOCUMENT_ERRORS: Record<string, string> = {
  STATE_CONFLICT: 'Phiếu không còn nhận quét. Kiểm tra trạng thái trên Web.',
  DRAFT_EXPIRED:
    'Phiếu đã quá 7 ngày mà chưa được quét nên không soạn được nữa. Nhờ người lập phiếu tạo lại trên Web.',
  OUTBOUND_REQUEST_REQUIRED:
    'Phiếu chưa gắn với yêu cầu xuất nên chưa quét được. Nhờ người lập phiếu kiểm tra trên Web.',
  PACKING_LABEL_ALREADY_CREATED:
    'Nhãn đóng gói của phiếu đã được chốt nên không gỡ được mã.',
  OUTBOUND_MATCH_NOT_FOUND: 'Không còn thấy mã này trong phiếu.',
  MATCH_NOT_ACTIVE: 'Mã này đã được gỡ trước đó.',
  DATA_SCOPE_DENIED: 'Tài khoản không có quyền với kho của phiếu này.',
};
const DUPLICATES = [
  'DUPLICATE_ITEM_IN_DOCUMENT',
  'DUPLICATE_ITEM_MATCH',
  'CARTON_ALREADY_MATCHED',
];
/** Mã không phải của một sản phẩm: có thể là mã thùng. */
const MAYBE_CARTON = [
  'PHYSICAL_CODE_NOT_FOUND',
  'PHYSICAL_CODE_UNASSIGNED',
  'INVALID_PAYLOAD',
];
/**
 * Khi gửi lại y hệt, các mã này chỉ xuất hiện sau hàng rào ca của BE, tức BE đã
 * xác nhận lệnh gốc chưa từng thành công. Lỗi khác (401, 403, 429…) có thể trả
 * về trước hàng rào nên không chứng minh được gì về lệnh gốc.
 */
const PROVES_NOT_APPLIED = [
  ...Object.keys(CODE_ERRORS),
  'STATE_CONFLICT',
  'DRAFT_EXPIRED',
  'OUTBOUND_REQUEST_REQUIRED',
  'STALE_VERSION',
];
const UNKNOWN =
  'Chưa rõ kết quả của lần gửi vừa rồi. Kiểm tra lại trước khi quét tiếp.';

export function pickingErrorMessage(error: AppError): string {
  const code = error.code ?? '',
    known = CODE_ERRORS[code] ?? DOCUMENT_ERRORS[code];
  if (known) return known;
  if (error.status === 403)
    return 'Tài khoản chưa có quyền soạn hàng xuất kho.';
  return error.message;
}
const isUncertain = (error: AppError) =>
  uncertainP03(error) || error.code === 'CONCURRENCY_CONFLICT';

export function pendingCode({ pending }: PickingJournal): string {
  if (pending.command === 'SCAN') return pending.body.code_value;
  return pending.command === 'CARTON' ? pending.body.code : pending.label;
}
export function pickingTotals(document: PickingDocument) {
  let required = 0,
    scanned = 0,
    remaining = 0;
  for (const line of document.lines) {
    required += line.planned;
    scanned += line.scanned;
    remaining += Math.max(0, line.planned - line.scanned);
  }
  return {
    required,
    scanned,
    remaining,
    complete:
      document.lines.length > 0 &&
      document.lines.every(line => line.scanned === line.planned),
  };
}

/** Vì sao phiếu không nhận thêm mã. Web có thể ghi sổ hoặc hủy khi kho đang soạn. */
export function closedReason(document: PickingDocument): string {
  if (document.status === 'POSTED')
    return document.shortageReason
      ? `Phiếu đã được ghi sổ xuất thiếu. Lý do: ${document.shortageReason}`
      : 'Phiếu đã được ghi sổ xuất kho nên không nhận thêm mã.';
  if (document.status === 'CANCELLED')
    return 'Phiếu đã bị hủy. Mã đã quét không còn được giữ cho phiếu này.';
  return document.expired
    ? DOCUMENT_ERRORS.DRAFT_EXPIRED!
    : 'Phiếu không còn nhận quét. Kiểm tra trạng thái phiếu và kho trên Web.';
}

const POST_MESSAGES: Record<string, string> = {
  SHORTAGE_REASON_REQUIRED: 'Phiếu còn thiếu hàng. Nhập lý do xuất thiếu.',
  NOTHING_SCANNED: 'Phiếu chưa có mã nào nên chưa xác nhận được.',
  FULL_POST_REQUIRED:
    'Phiếu này phải soạn đủ mọi dòng hàng mới xác nhận xuất được.',
  INSUFFICIENT_STOCK:
    'Tồn kho không đủ để xuất phiếu này. Kiểm tra tồn trên Web.',
  STATE_CONFLICT:
    'Phiếu không còn ở trạng thái đang soạn nên chưa xác nhận được.',
};
function postErrorMessage(error: AppError): string {
  const known = POST_MESSAGES[error.code ?? ''];
  if (known) return known;
  if (error.status === 403 && error.code !== 'DATA_SCOPE_DENIED')
    return 'Tài khoản chưa có quyền xác nhận xuất kho. Mã đã soạn vẫn được giữ; nhờ người phụ trách xác nhận.';
  return pickingErrorMessage(error);
}
/** Chỉ phiếu từ chứng từ bán hàng được xuất thiếu. */
export const canPostShort = ({ origin }: PickingDocument): boolean =>
  !!origin?.salesInvoiceNo;
/** Vì sao chưa xác nhận được; `undefined` là được phép gửi. */
function postBlocked(
  document: PickingDocument,
  reason: string,
): string | undefined {
  const totals = pickingTotals(document);
  if (!totals.scanned) return POST_MESSAGES.NOTHING_SCANNED;
  if (totals.complete) return undefined;
  if (!canPostShort(document)) return POST_MESSAGES.FULL_POST_REQUIRED;
  if (!reason) return POST_MESSAGES.SHORTAGE_REASON_REQUIRED;
  return reason.length > 500 ? 'Lý do dài quá 500 ký tự.' : undefined;
}

export function createPickingFlow({
  onChange,
  service = createPickingService(),
  storage = getAppStorage(),
  getSession = getActiveSession,
  admission = verifyP04Admission,
  ensureTier = requireTierForWrite,
  createId = createP03RequestId,
  now = Date.now,
}: {
  onChange: (state: PickingState) => void;
  service?: PickingService;
  storage?: KeyValueStorage;
  getSession?: () => Session | undefined;
  admission?: P04Admission;
  ensureTier?: () => Promise<unknown>;
  createId?: () => string;
  now?: () => number;
}) {
  const journals = createRepository<PickingJournal>(storage, PICKING_JOURNAL);
  let disposed = false,
    readTicket = 0,
    writing = false;
  let state: PickingState = {
    step: 'list',
    status: 'DRAFT',
    keyword: '',
    reading: false,
    writing: false,
    journalForeign: false,
    unresolved: [],
    attempts: [],
  };
  const set = (patch: Partial<PickingState>) => {
    if (disposed) return;
    state = { ...state, ...patch };
    onChange(state);
  };
  const scopeNow = () => p03Scope(getSession());
  /** Nạp lại lệnh đang chờ của phiếu; lệnh dở khi app tắt được coi là chưa rõ. */
  function journalPatch(
    scope: P03Scope,
    documentId?: string,
  ): Pick<PickingState, 'journal' | 'journalForeign' | 'unresolved'> {
    const all = journals
        .list()
        .filter(
          item =>
            item.scope.actorId === scope.actorId &&
            item.scope.warehouseId === scope.warehouseId,
        ),
      current = all.find(item => item.documentId === documentId);
    return {
      journal: current,
      journalForeign: !!current && !sameP03Scope(current.scope, scope),
      unresolved: all.filter(item => item !== current),
    };
  }
  async function read(
    work: (scope: P03Scope) => Promise<Partial<PickingState>>,
  ): Promise<boolean> {
    const ticket = ++readTicket;
    set({ reading: true, readError: undefined });
    try {
      const patch = await work(scopeNow());
      if (disposed || ticket !== readTicket) return false;
      set({ ...patch, reading: false });
      return true;
    } catch (error) {
      if (!disposed && ticket === readTicket)
        set({
          reading: false,
          readError: pickingErrorMessage(toAppError(error)),
        });
      return false;
    }
  }
  const CLOSED = {
    document: undefined,
    entries: undefined,
    carton: undefined,
    attempts: [],
    notice: undefined,
  };
  const openList = (
    patch: Partial<Pick<PickingState, 'status' | 'keyword'>> = {},
  ) => {
    if (writing) return Promise.resolve(false);
    set({ ...patch, ...CLOSED, step: 'list', list: undefined });
    return read(async scope => ({
      list: await service.list(scope, state.status, 1, state.keyword),
      ...journalPatch(scope),
    }));
  };
  const loadMore = () => {
    const { list } = state;
    if (!list || list.page >= list.lastPage || writing || state.reading)
      return Promise.resolve(false);
    return read(async scope => {
      const next = await service.list(
          scope,
          state.status,
          list.page + 1,
          state.keyword,
        ),
        // Phiếu mới lập có thể đẩy phiếu cũ sang trang sau; không hiện hai lần.
        seen = new Set(list.items.map(item => item.id));
      return {
        list: {
          ...next,
          items: [
            ...list.items,
            ...next.items.filter(item => !seen.has(item.id)),
          ],
        },
        ...journalPatch(scope),
      };
    });
  };
  const inspect = (id: string) => {
    if (writing) return Promise.resolve(false);
    set({ ...CLOSED, step: 'detail' });
    return read(async scope => ({
      document: await service.detail(scope, id),
      ...journalPatch(scope, id),
    }));
  };
  const reload = () => {
    const id = state.document?.id;
    if (!id) return Promise.resolve(false);
    return read(async scope => ({
      document: await service.detail(scope, id),
      ...journalPatch(scope, id),
    }));
  };
  const loadEntries = (page = 1) => {
    const id = state.document?.id;
    if (!id || writing) return Promise.resolve(false);
    set({ step: 'entries', entries: undefined });
    return read(async scope => ({
      document: await service.detail(scope, id),
      entries: await service.entries(scope, id, 'ACTIVE', page),
      ...journalPatch(scope, id),
    }));
  };
  function applied({ version, line: changed }: PickingWriteResult) {
    const document = state.document;
    if (!document) return;
    set({
      document: {
        ...document,
        status: document.status === 'DRAFT' ? 'SCANNING' : document.status,
        version,
        lines: document.lines.map(line =>
          line.id === changed?.id
            ? { ...line, scanned: changed.scanned }
            : line,
        ),
      },
    });
  }
  const attempt = (value: Omit<PickingAttempt, 'at'>) =>
    set({ attempts: [...state.attempts, { ...value, at: now() }] });
  const clear = (journal: PickingJournal) => {
    journals.remove(journal.id);
    set({ journal: undefined, journalForeign: false });
  };
  const dispatch = ({ scope, documentId, pending }: PickingJournal) => {
    const { requestId, version } = pending;
    switch (pending.command) {
      case 'POST':
        throw new AppError({
          kind: 'config',
          code: 'POST_NOT_REPLAYABLE',
          message: 'Lệnh xác nhận xuất chỉ được đối chiếu, không gửi lại.',
        });
      case 'SCAN':
        return service.scan(
          scope,
          documentId,
          pending.body,
          pending.key,
          requestId,
          version,
        );
      case 'CARTON':
        return service.scanCarton(
          scope,
          documentId,
          pending.body,
          requestId,
          version,
        );
      default:
        return service.unmatch(
          scope,
          documentId,
          pending.body,
          requestId,
          version,
        );
    }
  };
  /** Gửi lần đầu. Trả lỗi đã chắc chắn, hoặc giữ nhật ký khi chưa rõ kết quả. */
  async function send<T>(
    build: (binding: PendingBase) => PickingPending,
    deliver: (journal: PickingJournal) => Promise<T>,
  ): Promise<
    | { kind: 'ok'; result: T }
    | { kind: 'rejected'; error: AppError }
    | { kind: 'unknown' }
  > {
    const document = state.document!;
    let journal: PickingJournal;
    try {
      const scope = scopeNow(),
        { shiftId } = await admission(scope, 'RECORD', document.version);
      journal = {
        id: `${scope.actorId}:${scope.warehouseId}:${document.id}`,
        documentId: document.id,
        documentNo: document.documentNo,
        scope,
        pending: build({
          requestId: createId(),
          shiftId,
          version: document.version,
          outcome: 'IN_FLIGHT',
        }),
      };
      journals.put(journal);
      // Không gửi nếu nhật ký chưa thật sự nằm trên máy.
      if (
        journals.get(journal.id)?.pending.requestId !==
        journal.pending.requestId
      )
        throw new AppError({
          kind: 'config',
          code: 'PICKING_JOURNAL_UNAVAILABLE',
          message: 'Máy chưa lưu được yêu cầu nên chưa gửi. Thử lại.',
        });
      set({ journal, journalForeign: false });
    } catch (error) {
      return { kind: 'rejected', error: toAppError(error) };
    }
    try {
      const result = await deliver(journal);
      clear(journal);
      return { kind: 'ok', result };
    } catch (caught) {
      const error = toAppError(caught);
      if (!isUncertain(error)) {
        clear(journal);
        return { kind: 'rejected', error };
      }
      const unknown: PickingJournal = {
        ...journal,
        pending: { ...journal.pending, outcome: 'UNKNOWN' },
      };
      journals.put(unknown);
      set({ journal: unknown });
      return { kind: 'unknown' };
    }
  }
  async function exclusive<T>(work: () => Promise<T>, busy: T): Promise<T> {
    if (writing || disposed) return busy;
    writing = true;
    set({ writing: true });
    try {
      return await work();
    } finally {
      writing = false;
      set({ writing: false });
    }
  }
  const blocked = (): string | undefined =>
    !state.document || state.reading
      ? 'Phiếu đang được tải. Thử lại sau giây lát.'
      : state.journal
      ? UNKNOWN
      : !state.document.canContinue
      ? closedReason(state.document)
      : undefined;
  /**
   * Máy quét khóa riêng một tem bị từ chối tới hết phiên camera, nên lỗi không
   * phải của tem được báo bằng thông báo của luồng (`requiresInput`).
   */
  async function reject(
    error: AppError,
    raw: string,
    quantity: number,
  ): Promise<PickingOutcome> {
    const code = error.code ?? '',
      message = pickingErrorMessage(error);
    if (CODE_ERRORS[code]) {
      attempt({
        raw,
        kind: DUPLICATES.includes(code) ? 'duplicate' : 'invalid',
        reason: message,
        quantity,
      });
      return { accepted: false, message };
    }
    const loaded =
      ['STALE_VERSION', 'STATE_CONFLICT', 'DRAFT_EXPIRED'].includes(code) &&
      (await reload());
    if (loaded && state.document && !state.document.canContinue) {
      // Phiếu đã đóng thì bảo quét lại là sai: mã này phải để riêng ra.
      set({
        step: 'detail',
        carton: undefined,
        notice: `${closedReason(state.document)} Mã ${raw} chưa được cộng.`,
      });
    } else if (code === 'STALE_VERSION') {
      set({
        notice: loaded
          ? 'Phiếu vừa thay đổi ở nơi khác. Đã tải lại số lượng mới; mã vừa quét chưa được cộng, hãy quét lại.'
          : 'Phiếu vừa thay đổi nhưng chưa tải lại được. Quay lại phiếu và tải lại trước khi quét.',
      });
    } else {
      set({ notice: message });
    }
    return { accepted: false, requiresInput: true };
  }

  const deliverLine = async (journal: PickingJournal) => {
    const result = await dispatch(journal);
    applied(result);
    return result;
  };
  /** Trả `true` khi đã trừ tồn nhưng BE chưa chuẩn bị được nhãn đóng gói. */
  const deliverPost = async ({
    scope,
    documentId,
    pending,
  }: PickingJournal) => {
    if (pending.command !== 'POST') return false;
    const { version, labelFailed } = await service.post(
      scope,
      documentId,
      pending.body,
      pending.key,
      pending.requestId,
      pending.version,
    );
    if (state.document)
      set({
        document: {
          ...state.document,
          status: 'POSTED',
          version,
          canContinue: false,
        },
      });
    return labelFailed;
  };
  /**
   * Ghi nhận phiếu: làm đổi tồn kho nên không bao giờ được gửi lại tự động.
   * Mất phản hồi thì giữ nhật ký và chỉ đọc trạng thái phiếu (`resolvePost`).
   */
  async function post(reason = ''): Promise<boolean> {
    return exclusive(async () => {
      const why = reason.trim(),
        stop = blocked() ?? postBlocked(state.document!, why);
      if (stop) {
        set({ notice: stop });
        return false;
      }
      try {
        await ensureTier();
      } catch (error) {
        set({ notice: toAppError(error).message });
        return false;
      }
      const short = !pickingTotals(state.document!).complete;
      const outcome = await send(
        binding => ({
          ...binding,
          command: 'POST',
          key: createId(),
          label: 'xác nhận xuất kho',
          body: short ? { shortage_reason: why } : {},
        }),
        deliverPost,
      );
      if (outcome.kind === 'unknown') return false;
      if (outcome.kind === 'rejected') {
        const code = outcome.error.code ?? '',
          loaded =
            ['STALE_VERSION', 'STATE_CONFLICT'].includes(code) &&
            (await reload());
        if (loaded && state.document?.status === 'POSTED') {
          set({
            step: 'done',
            notice: 'Phiếu đã được xác nhận xuất kho trước đó.',
          });
          return true;
        }
        set({
          notice:
            code === 'STALE_VERSION'
              ? 'Phiếu vừa thay đổi ở nơi khác nên chưa được xác nhận xuất. Xem lại số lượng rồi thử lại.'
              : postErrorMessage(outcome.error),
        });
        return false;
      }
      set({
        step: 'done',
        notice: outcome.result
          ? 'Hàng đã trừ tồn kho, nhưng máy chủ chưa chuẩn bị được nhãn đóng gói. In lại nhãn trên Web; không cần xác nhận lại.'
          : undefined,
      });
      await reload();
      return true;
    }, false);
  }
  async function resolvePost(journal: PickingJournal): Promise<boolean> {
    return exclusive(async () => {
      try {
        const document = await service.detail(scopeNow(), journal.documentId);
        clear(journal);
        const done = document.status === 'POSTED';
        // Lệnh gốc có tới muộn cũng không ghi hai lần: BE chỉ nhận phiếu còn
        // SCANNING và đúng phiên bản.
        set({
          document,
          entries: undefined,
          readError: undefined,
          step: done ? 'done' : document.canContinue ? 'check' : 'detail',
          notice: done
            ? undefined
            : 'Phiếu chưa được xác nhận xuất kho. Số liệu đã tải lại; có thể xác nhận lại.',
        });
        return true;
      } catch (error) {
        set({
          notice: `Chưa đọc được trạng thái phiếu. ${
            toAppError(error).message
          }`,
        });
        return false;
      }
    }, false);
  }

  return {
    snapshot: () => state,
    post,
    openList,
    loadMore,
    inspect,
    reload,
    loadEntries,
    startScan() {
      if (!blocked()) set({ step: 'scan', notice: undefined });
    },
    check() {
      if (!writing)
        set({ step: 'check', carton: undefined, notice: undefined });
    },
    backToDetail() {
      if (!writing)
        set({ step: 'detail', carton: undefined, entries: undefined });
    },
    dismissNotice() {
      set({ notice: undefined });
    },
    dismissCarton() {
      if (!writing) set({ carton: undefined });
    },
    scan(raw: string, source: PickingSource): Promise<PickingOutcome> {
      const code = raw.trim();
      return exclusive<PickingOutcome>(
        async () => {
          const reason = blocked();
          if (reason) return { accepted: false, message: reason };
          if (!code || code.length > 512)
            return { accepted: false, message: 'Mã không hợp lệ.' };
          const outcome = await send(
            binding => ({
              ...binding,
              command: 'SCAN',
              key: createId(),
              body: { code_value: code, quantity: 1, scan_source: source },
            }),
            deliverLine,
          );
          if (outcome.kind === 'unknown')
            return { accepted: false, requiresInput: true };
          if (outcome.kind === 'ok') {
            const sku = outcome.result.skuCode ?? undefined;
            attempt({ raw: code, kind: 'valid', quantity: 1, sku });
            return { accepted: true, message: `Đã soạn ${sku ?? code} · +1` };
          }
          let { error } = outcome;
          if (
            MAYBE_CARTON.includes(error.code ?? '') &&
            code.length <= 100 &&
            !/^HN\d+\|/i.test(code)
          ) {
            try {
              const carton = await service.carton(
                scopeNow(),
                state.document!.id,
                code,
              );
              set({ carton: { ...carton, source } });
              return { accepted: false, requiresInput: true };
            } catch (caught) {
              const failure = toAppError(caught);
              // Không phải thùng: giữ nguyên lý do của mã sản phẩm.
              if (failure.code !== 'CARTON_NOT_FOUND') error = failure;
            }
          }
          return reject(error, code, 1);
        },
        { accepted: false, message: 'Đang xử lý mã trước đó.' },
      );
    },
    confirmCarton(): Promise<boolean> {
      return exclusive(async () => {
        const { carton } = state;
        if (!carton) return false;
        const reason = blocked();
        if (reason) {
          set({ carton: undefined, notice: reason });
          return false;
        }
        const outcome = await send(
          binding => ({
            ...binding,
            command: 'CARTON',
            body: {
              code: carton.code,
              scan_source:
                carton.source === 'SCANNER' ? 'HARDWARE' : carton.source,
            },
          }),
          deliverLine,
        );
        set({ carton: undefined });
        if (outcome.kind === 'unknown') return false;
        if (outcome.kind === 'rejected') {
          const rejected = await reject(
            outcome.error,
            carton.code,
            carton.itemCount,
          );
          if (rejected.message) set({ notice: rejected.message });
          return false;
        }
        attempt({
          raw: carton.code,
          kind: 'valid',
          quantity: outcome.result.itemCount,
          sku: carton.skuCode ?? undefined,
        });
        // Lệnh theo thùng không trả số của từng dòng nên phải đọc lại phiếu.
        if (!(await reload()))
          set({
            notice: `Đã đưa thùng ${carton.code} vào phiếu nhưng chưa tải lại được số lượng. Quay lại phiếu để tải lại.`,
          });
        return true;
      }, false);
    },
    async unmatch(entry: PickingEntry): Promise<boolean> {
      const done = await exclusive(async () => {
        const reason = blocked();
        if (reason) {
          set({ notice: reason });
          return false;
        }
        const outcome = await send(
          binding => ({
            ...binding,
            command: 'UNMATCH',
            label: entry.code ?? entry.skuCode ?? 'mã đã quét',
            body: { outbound_item_match_id: entry.id },
          }),
          deliverLine,
        );
        if (outcome.kind === 'rejected')
          set({
            notice:
              outcome.error.code === 'STALE_VERSION'
                ? 'Phiếu vừa thay đổi ở nơi khác. Mã chưa được gỡ; xem lại danh sách rồi thử lại.'
                : pickingErrorMessage(outcome.error),
          });
        return outcome.kind !== 'unknown';
      }, false);
      if (done && (await loadEntries())) {
        const { document, notice } = state;
        if (notice && document && !document.canContinue)
          set({ notice: `Mã chưa được gỡ. ${closedReason(document)}` });
      }
      return done;
    },
    /** Quét mã: gửi lại y hệt. Gỡ mã và thùng: chỉ đọc trạng thái trên phiếu. */
    async resolvePending(): Promise<boolean> {
      const journal = state.journal;
      if (journal?.pending.command === 'POST') return resolvePost(journal);
      if (!journal || state.journalForeign) return false;
      const { pending, documentId } = journal,
        label = pendingCode(journal);
      let next = '';
      /** `hint` là việc làm tiếp, chỉ nói khi phiếu còn nhận mã. */
      const settle = (notice: string, hint = '') => {
        next = hint;
        clear(journal);
        set({ notice });
        return true;
      };
      const resolved = await exclusive(async () => {
        try {
          const scope = scopeNow();
          if (!sameP03Scope(scope, journal.scope)) {
            set({ journalForeign: true });
            return false;
          }
          if (pending.command === 'UNMATCH') {
            const id = pending.body.outbound_item_match_id;
            for (const status of ['REMOVED', 'ACTIVE'] as const)
              for (let page = 1, last = 1; page <= last; page += 1) {
                const found = await service.entries(
                  scope,
                  documentId,
                  status,
                  page,
                );
                last = found.lastPage;
                if (found.items.some(item => item.id === id))
                  return settle(
                    status === 'REMOVED'
                      ? `Đã gỡ ${label}.`
                      : `${label} chưa được gỡ.`,
                    status === 'REMOVED' ? '' : 'Bạn có thể gỡ lại.',
                  );
              }
            // Khi ghi sổ thiếu, BE bỏ dòng không có mã nào cùng các lượt đã gỡ
            // của dòng đó. Lượt còn hiệu lực không bao giờ bị bỏ.
            const { status } = await service.detail(scope, documentId);
            if (status === 'POSTED') return settle(`Đã gỡ ${label}.`);
            set({ notice: 'Chưa tìm thấy mã trên phiếu để đối chiếu.' });
            return false;
          }
          if (pending.command === 'CARTON') {
            // Thùng vào phiếu hết hoặc không vào gì. Nếu lệnh gốc tới muộn sau
            // lần đọc này, If-Match làm lần quét kế tiếp báo phiếu đã đổi.
            await service.carton(scope, documentId, label);
            return settle(
              `Thùng ${label} chưa được đưa vào phiếu.`,
              'Hãy quét lại mã thùng.',
            );
          }
          await admission(scope, 'RECORD', pending.version, pending.shiftId);
          await deliverLine(journal);
          return settle(`Mã ${label} đã được ghi nhận.`);
        } catch (caught) {
          const error = toAppError(caught),
            code = error.code ?? '';
          if (pending.command === 'CARTON' && error.status !== undefined) {
            if (code === 'CARTON_ALREADY_MATCHED')
              return settle(`Thùng ${label} đã được đưa vào phiếu.`);
            if (CODE_ERRORS[code])
              return settle(
                `${CODE_ERRORS[code]} Mở "Xem mã đã quét" để đối chiếu thùng ${label}.`,
              );
          }
          if (pending.command === 'SCAN' && error.status !== undefined) {
            // BE đã có kết quả thành công cho đúng yêu cầu này trong ca hiện tại.
            if (error.status === 409 && code === 'OWNER_RECONCILE_REQUIRED')
              return settle(`Mã ${label} đã được ghi nhận.`);
            if (PROVES_NOT_APPLIED.includes(code))
              return code === 'STALE_VERSION'
                ? settle(
                    `Mã ${label} chưa được cộng.`,
                    'Phiếu đã thay đổi, hãy quét lại mã này.',
                  )
                : settle(
                    `Mã ${label} chưa được cộng. ${pickingErrorMessage(error)}`,
                  );
          }
          if (
            code === 'P04_ORIGINAL_SHIFT_CHANGED' ||
            code === 'SHIFT_REQUEST_CONFLICT'
          )
            set({ journalForeign: true });
          set({
            notice: isUncertain(error)
              ? 'Vẫn chưa nhận được kết quả. Kiểm tra mạng rồi thử lại.'
              : pickingErrorMessage(error),
          });
          return false;
        }
      }, false);
      if (resolved) {
        if (state.step === 'entries') await loadEntries();
        else await reload();
        const { document, notice = '' } = state,
          closed = !!document && !document.canContinue && !state.readError;
        set({
          step: closed && state.step === 'scan' ? 'detail' : state.step,
          notice: `${notice} ${closed ? closedReason(document) : next}`.trim(),
        });
      }
      return resolved;
    },
    /**
     * Đóng lệnh của phiên/ca cũ sau khi đã đọc được danh sách mã thật trên phiếu.
     * Không gửi lại gì; người dùng tự đối chiếu bằng danh sách vừa tải.
     */
    async releaseForeign(): Promise<boolean> {
      const journal = state.journal;
      if (!journal || !state.journalForeign || writing) return false;
      if (!(await loadEntries())) return false;
      clear(journal);
      set({
        notice: `Đã tải danh sách mã trên phiếu. Tìm ${pendingCode(
          journal,
        )} trong danh sách để biết lần gửi trước có được ghi nhận không.`,
      });
      return true;
    },
    dispose() {
      disposed = true;
    },
  };
}
export type PickingFlow = ReturnType<typeof createPickingFlow>;
