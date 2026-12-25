/**
 * Luồng nhận hàng theo phiếu Web: chọn phiếu → quét theo dòng → kiểm đủ/thiếu.
 * → ghi nhận nhập kho (tăng tồn).
 *
 * Chống ghi trùng: mỗi lệnh được lưu nguyên vẹn trước khi gửi. Khi mất kết quả,
 * lệnh quét chỉ được gửi lại y hệt; lệnh gỡ mã và lệnh ghi nhận chỉ được đối
 * chiếu bằng GET.
 * Trong lúc còn lệnh chưa rõ kết quả, phiếu đó không nhận lệnh mới.
 */
import { getActiveSession, type Session } from '../../auth/session';
import { AppError, toAppError } from '../../errors/AppError';
import {
  createP03RequestId,
  p03Scope,
  sameP03Scope,
  uncertainP03,
  type P03Scope,
} from '../../services/wms/p03Drafts';
import {
  createPlannedReceiptService,
  type PlannedEntryPage,
  type PlannedPostBody,
  type PlannedReceipt,
  type PlannedReceiptPage,
  type PlannedReceiptService,
  type PlannedReceiptStatus,
  type PlannedScanBody,
  type PlannedScanEntry,
  type PlannedScanSource,
  type PlannedUnscanBody,
  type PlannedWriteResult,
} from '../../services/wms/plannedReceipt';
import { requireTierForWrite } from '../../services/wms/tierCheck';
import {
  verifyP04Admission,
  type P04Admission,
} from '../../shift/p04Admission';
import { createRepository } from '../../storage/repository';
import { getAppStorage, type KeyValueStorage } from '../../storage/storage';
import { parseComponentBoxCode } from './inboundDraft';

/**
 * BE chưa có bộ lọc phiếu lập sẵn, nên một trang có thể toàn phiếu nhập tự do.
 * Mỗi lần tải đọc tiếp tới khi đủ phiếu để xem, tối đa từng này trang.
 */
const LIST_ENOUGH = 10;
const LIST_MAX_PAGES = 5;
export const PLANNED_RECEIPT_JOURNAL = 'planned-receipt.pending.v1';

interface PendingBase {
  readonly requestId: string;
  readonly shiftId: string;
  readonly version: number;
  readonly outcome: 'IN_FLIGHT' | 'UNKNOWN';
}
export type PlannedPending =
  | (PendingBase & {
      readonly command: 'SCAN';
      readonly key: string;
      readonly body: PlannedScanBody;
    })
  | (PendingBase & {
      readonly command: 'UNSCAN';
      readonly body: PlannedUnscanBody;
      readonly label: string;
    })
  | (PendingBase & {
      readonly command: 'POST';
      readonly key: string;
      readonly body: PlannedPostBody;
      readonly label: string;
    });
export interface PlannedJournal {
  readonly id: string;
  readonly documentId: string;
  readonly documentNo: string | null;
  readonly scope: P03Scope;
  readonly pending: PlannedPending;
}
export interface PlannedAttempt {
  readonly raw: string;
  readonly at: number;
  readonly kind: 'valid' | 'duplicate' | 'invalid';
  readonly reason?: string;
  readonly quantity: number;
  readonly sku?: string;
}
export type PlannedStep =
  | 'list'
  | 'detail'
  | 'scan'
  | 'check'
  | 'entries'
  | 'done';
export interface PlannedReceiptState {
  readonly step: PlannedStep;
  readonly status: PlannedReceiptStatus;
  readonly keyword: string;
  readonly list?: PlannedReceiptPage;
  readonly document?: PlannedReceipt;
  readonly entries?: PlannedEntryPage;
  readonly reading: boolean;
  readonly writing: boolean;
  readonly readError?: string;
  /** Thông báo phải đọc trước khi quét tiếp. */
  readonly notice?: string;
  readonly journal?: PlannedJournal;
  /** Lệnh cũ thuộc phiên/ca khác: không được gửi lại, chỉ được xem rồi đóng. */
  readonly journalForeign: boolean;
  /** Phiếu khác của cùng người dùng và kho còn lệnh chưa rõ kết quả. */
  readonly unresolved: readonly PlannedJournal[];
  readonly attempts: readonly PlannedAttempt[];
}
export interface PlannedScanOutcome {
  readonly accepted: boolean;
  readonly requiresInput?: boolean;
  readonly message?: string;
}

const MESSAGES: Record<string, string> = {
  WRONG_SKU: 'Mã này không thuộc phiếu đang nhận.',
  SKU_NOT_FOUND: 'Mã hàng này không có trong danh mục.',
  SKU_INACTIVE: 'Mã hàng này đang ngừng sử dụng.',
  SCAN_EXCEEDS_REQUIRED: 'Đã đủ số lượng trên phiếu. Mã này chưa được cộng.',
  DUPLICATE_ITEM_IN_DOCUMENT: 'Mã này đã được quét trong phiếu.',
  ITEM_ALREADY_RECEIVING: 'Hàng này đang được nhận ở một phiếu khác.',
  INBOUND_MISA_NOT_SENT:
    'Phiếu chưa được gửi sang MISA nên chưa quét được. Nhờ người lập phiếu gửi MISA trên Web.',
  LOT_NO_MISMATCH: 'Số lô không khớp với phiếu.',
  DRAFT_EXPIRED:
    'Phiếu nháp đã quá hạn. Nhờ người lập phiếu kiểm tra trên Web.',
  STATE_CONFLICT: 'Phiếu không còn nhận quét. Tải lại phiếu để xem trạng thái.',
  ITEM_REQUIRED:
    'Hàng này cần quét mã riêng của từng sản phẩm, không dùng mã chung.',
  SERIAL_QUANTITY_MUST_BE_ONE: 'Mã riêng của sản phẩm chỉ được tính là 1.',
  SKU_NOT_ACTIVE: 'Mã hàng này đang ngừng sử dụng.',
  DATA_SCOPE_DENIED: 'Tài khoản không có quyền với kho của phiếu này.',
  SCAN_ENTRY_NOT_ACTIVE: 'Mã này đã được gỡ trước đó.',
  INBOUND_SCAN_ENTRY_NOT_FOUND: 'Không còn thấy mã này trong phiếu.',
};
const DUPLICATES = ['DUPLICATE_ITEM_IN_DOCUMENT', 'ITEM_ALREADY_RECEIVING'];
/**
 * Khi gửi lại y hệt, các mã này chỉ xuất hiện sau hàng rào ca của BE, tức BE đã
 * xác nhận lệnh gốc chưa từng thành công. Lỗi khác (401, 403, 429…) có thể trả
 * về trước hàng rào nên không chứng minh được gì về lệnh gốc.
 */
const PROVES_NOT_APPLIED = [...Object.keys(MESSAGES), 'STALE_VERSION'].filter(
  code => code !== 'DATA_SCOPE_DENIED',
);
const STALE =
  'Phiếu vừa thay đổi ở nơi khác. Đã tải lại số lượng mới; mã vừa quét chưa được cộng, hãy quét lại.';
const UNKNOWN =
  'Chưa rõ kết quả của lần gửi vừa rồi. Kiểm tra lại trước khi quét tiếp.';

export function plannedErrorMessage(error: AppError): string {
  const known = MESSAGES[error.code ?? ''];
  if (known) return known;
  if (error.status === 403) return 'Tài khoản chưa có quyền quét nhập kho.';
  return error.message;
}
const POST_MESSAGES: Record<string, string> = {
  SHORTAGE_REASON_REQUIRED: 'Phiếu nhận thiếu. Nhập lý do nhận thiếu.',
  NOTHING_SCANNED: 'Phiếu chưa có mã nào nên chưa ghi nhận được.',
  INBOUND_SKU_INFO_INCOMPLETE:
    'Có mã hàng mới chưa đủ tên hoặc đơn vị tính. Bổ sung trên Web rồi ghi nhận lại.',
  STATE_CONFLICT:
    'Phiếu không còn ở trạng thái đang quét nên chưa ghi nhận được.',
};
function postErrorMessage(error: AppError): string {
  const known = POST_MESSAGES[error.code ?? ''];
  if (known) return known;
  if (error.status === 403 && error.code !== 'DATA_SCOPE_DENIED')
    return 'Tài khoản chưa có quyền ghi nhận nhập kho. Mã đã quét vẫn được giữ; nhờ người phụ trách ghi nhận.';
  return plannedErrorMessage(error);
}
const isUncertain = (error: AppError) =>
  uncertainP03(error) || error.code === 'CONCURRENCY_CONFLICT';

export function plannedTotals(document: PlannedReceipt) {
  let required = 0,
    scanned = 0,
    remaining = 0;
  for (const line of document.lines) {
    required += line.documentQty;
    scanned += line.scannedQty;
    remaining += Math.max(0, line.documentQty - line.scannedQty);
  }
  return {
    required,
    scanned,
    remaining,
    complete:
      document.lines.length > 0 &&
      document.lines.every(line => line.scannedQty === line.documentQty),
  };
}

/** Vì sao chưa ghi nhận được; `undefined` là được phép gửi. */
function postBlocked(
  document: PlannedReceipt,
  reason: string,
): string | undefined {
  const totals = plannedTotals(document);
  if (!totals.scanned) return POST_MESSAGES.NOTHING_SCANNED;
  if (totals.complete) return undefined;
  if (!reason) return POST_MESSAGES.SHORTAGE_REASON_REQUIRED;
  return reason.length > 1000 ? 'Lý do dài quá 1000 ký tự.' : undefined;
}

export function createPlannedReceiptFlow({
  onChange,
  service = createPlannedReceiptService(),
  storage = getAppStorage(),
  getSession = getActiveSession,
  admission = verifyP04Admission,
  ensureTier = requireTierForWrite,
  createId = createP03RequestId,
  now = Date.now,
}: {
  onChange: (state: PlannedReceiptState) => void;
  service?: PlannedReceiptService;
  storage?: KeyValueStorage;
  getSession?: () => Session | undefined;
  admission?: P04Admission;
  ensureTier?: () => Promise<unknown>;
  createId?: () => string;
  now?: () => number;
}) {
  const journals = createRepository<PlannedJournal>(
    storage,
    PLANNED_RECEIPT_JOURNAL,
  );
  let disposed = false,
    readTicket = 0,
    writing = false;
  let state: PlannedReceiptState = {
    step: 'list',
    status: 'DRAFT',
    keyword: '',
    reading: false,
    writing: false,
    journalForeign: false,
    unresolved: [],
    attempts: [],
  };
  const set = (patch: Partial<PlannedReceiptState>) => {
    if (disposed) return;
    state = { ...state, ...patch };
    onChange(state);
  };
  const scopeNow = () => p03Scope(getSession());
  const journalId = (scope: P03Scope, documentId: string) =>
    `${scope.actorId}:${scope.warehouseId}:${documentId}`;
  const owned = (scope: P03Scope) =>
    journals
      .list()
      .filter(
        item =>
          item.scope.actorId === scope.actorId &&
          item.scope.warehouseId === scope.warehouseId,
      );
  /** Nạp lại lệnh đang chờ của phiếu; lệnh dở khi app tắt được coi là chưa rõ. */
  function journalPatch(
    scope: P03Scope,
    documentId?: string,
  ): Pick<PlannedReceiptState, 'journal' | 'journalForeign' | 'unresolved'> {
    const all = owned(scope),
      current = all.find(item => item.documentId === documentId);
    return {
      journal: current,
      journalForeign: !!current && !sameP03Scope(current.scope, scope),
      unresolved: all.filter(item => item !== current),
    };
  }
  async function read(
    work: (
      scope: P03Scope,
      live: () => boolean,
    ) => Promise<Partial<PlannedReceiptState>>,
  ): Promise<boolean> {
    const ticket = ++readTicket;
    set({ reading: true, readError: undefined });
    try {
      const patch = await work(
        scopeNow(),
        () => !disposed && ticket === readTicket,
      );
      if (disposed || ticket !== readTicket) return false;
      set({ ...patch, reading: false });
      return true;
    } catch (error) {
      if (!disposed && ticket === readTicket)
        set({
          reading: false,
          readError: plannedErrorMessage(toAppError(error)),
        });
      return false;
    }
  }
  async function collect(
    scope: P03Scope,
    live: () => boolean,
    from?: PlannedReceiptPage,
  ): Promise<PlannedReceiptPage> {
    const { status, keyword } = state,
      items = [...(from?.items ?? [])],
      target = items.length + LIST_ENOUGH;
    let hidden = from?.hidden ?? 0,
      page = from?.page ?? 0,
      lastPage = from?.lastPage ?? 1;
    for (
      let turn = 0;
      turn < LIST_MAX_PAGES &&
      page < lastPage &&
      items.length < target &&
      live();
      turn += 1
    ) {
      const next = await service.list(scope, status, page + 1, keyword);
      // Phiếu mới lập có thể đẩy phiếu cũ sang trang sau; không hiện hai lần.
      const seen = new Set(items.map(item => item.id));
      items.push(...next.items.filter(item => !seen.has(item.id)));
      hidden += next.hidden;
      page += 1;
      lastPage = next.lastPage;
    }
    return { items, hidden, page, lastPage };
  }
  const openList = (
    patch: Partial<Pick<PlannedReceiptState, 'status' | 'keyword'>> = {},
  ) => {
    if (writing) return Promise.resolve(false);
    set({
      ...patch,
      step: 'list',
      list: undefined,
      document: undefined,
      entries: undefined,
      attempts: [],
      notice: undefined,
    });
    return read(async (scope, live) => ({
      list: await collect(scope, live),
      ...journalPatch(scope),
    }));
  };
  const loadMore = () => {
    const { list } = state;
    if (!list || list.page >= list.lastPage || writing || state.reading)
      return Promise.resolve(false);
    return read(async (scope, live) => ({
      list: await collect(scope, live, list),
      ...journalPatch(scope),
    }));
  };
  const inspect = (id: string) => {
    if (writing) return Promise.resolve(false);
    set({
      step: 'detail',
      document: undefined,
      entries: undefined,
      attempts: [],
      notice: undefined,
    });
    return read(async scope => {
      const document = await service.detail(scope, id);
      if (!document.planned)
        throw new AppError({
          kind: 'config',
          code: 'NOT_PLANNED_RECEIPT',
          message: 'Phiếu này không phải phiếu lập sẵn từ Web.',
        });
      return { document, ...journalPatch(scope, id) };
    });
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
  function applied(result: PlannedWriteResult) {
    const document = state.document;
    if (!document) return;
    set({
      document: {
        ...document,
        status: document.status === 'DRAFT' ? 'SCANNING' : document.status,
        version: result.version,
        lines: document.lines.map(line =>
          line.id === result.lineId
            ? { ...line, scannedQty: result.lineScannedQty }
            : line,
        ),
      },
    });
  }
  const attempt = (value: Omit<PlannedAttempt, 'at'>) =>
    set({ attempts: [...state.attempts, { ...value, at: now() }] });
  const store = (journal: PlannedJournal) => {
    journals.put(journal);
    // Không gửi nếu nhật ký chưa thật sự nằm trên máy.
    if (
      journals.get(journal.id)?.pending.requestId !== journal.pending.requestId
    )
      throw new AppError({
        kind: 'config',
        code: 'PLANNED_RECEIPT_JOURNAL_UNAVAILABLE',
        message: 'Máy chưa lưu được yêu cầu nên chưa gửi. Thử lại.',
      });
    set({ journal, journalForeign: false });
  };
  const clear = (journal: PlannedJournal) => {
    journals.remove(journal.id);
    set({ journal: undefined, journalForeign: false });
  };
  const dispatch = (journal: PlannedJournal) => {
    if (journal.pending.command === 'POST')
      throw new AppError({
        kind: 'config',
        code: 'POST_NOT_REPLAYABLE',
        message: 'Lệnh ghi nhận chỉ được đối chiếu, không gửi lại.',
      });
    return journal.pending.command === 'SCAN'
      ? service.scan(
          journal.scope,
          journal.documentId,
          journal.pending.body,
          journal.pending.key,
          journal.pending.requestId,
          journal.pending.version,
        )
      : service.unscan(
          journal.scope,
          journal.documentId,
          journal.pending.body,
          journal.pending.requestId,
          journal.pending.version,
        );
  };
  const deliverLine = async (journal: PlannedJournal) => {
    const result = await dispatch(journal);
    applied(result);
    return result;
  };
  const deliverPost = async ({
    scope,
    documentId,
    pending,
  }: PlannedJournal) => {
    if (pending.command !== 'POST') return;
    const { version } = await service.post(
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
  };
  /** Gửi lần đầu. Trả lỗi đã chắc chắn, hoặc giữ nhật ký khi chưa rõ kết quả. */
  async function send<T>(
    build: (binding: {
      requestId: string;
      shiftId: string;
      version: number;
      outcome: 'IN_FLIGHT';
    }) => PlannedPending,
    deliver: (journal: PlannedJournal) => Promise<T>,
  ): Promise<
    | { kind: 'ok'; result: T }
    | { kind: 'rejected'; error: AppError }
    | { kind: 'unknown' }
  > {
    const document = state.document!;
    let journal: PlannedJournal;
    try {
      const scope = scopeNow(),
        { shiftId } = await admission(scope, 'RECORD', document.version);
      journal = {
        id: journalId(scope, document.id),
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
      store(journal);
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
      const unknown: PlannedJournal = {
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
      ? 'Phiếu không còn nhận quét.'
      : undefined;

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
      const short = !plannedTotals(state.document!).complete;
      const outcome = await send(
        binding => ({
          ...binding,
          command: 'POST',
          key: createId(),
          label: 'ghi nhận nhập kho',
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
            notice: 'Phiếu đã được ghi nhận nhập kho trước đó.',
          });
          return true;
        }
        set({
          notice:
            code === 'STALE_VERSION'
              ? 'Phiếu vừa thay đổi ở nơi khác nên chưa được ghi nhận. Xem lại số lượng rồi thử lại.'
              : postErrorMessage(outcome.error),
        });
        return false;
      }
      set({ step: 'done' });
      await reload();
      return true;
    }, false);
  }
  async function resolvePost(journal: PlannedJournal): Promise<boolean> {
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
            : 'Phiếu chưa được ghi nhận nhập kho. Số liệu đã tải lại; có thể ghi nhận lại.',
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
      if (!writing) set({ step: 'check', notice: undefined });
    },
    backToDetail() {
      if (!writing) set({ step: 'detail', entries: undefined });
    },
    dismissNotice() {
      set({ notice: undefined });
    },
    scan(
      raw: string,
      source: PlannedScanSource,
      quantity?: number,
    ): Promise<PlannedScanOutcome> {
      const code = raw.trim();
      return exclusive<PlannedScanOutcome>(
        async () => {
          const reason = blocked();
          if (reason) return { accepted: false, message: reason };
          if (!code || code.length > 512)
            return { accepted: false, message: 'Mã không hợp lệ.' };
          if (quantity === undefined && parseComponentBoxCode(code))
            return { accepted: false, requiresInput: true };
          const count = quantity ?? 1;
          if (!Number.isSafeInteger(count) || count < 1 || count > 100000)
            return {
              accepted: false,
              message: 'Số lượng phải là số nguyên từ 1 đến 100000.',
            };
          const outcome = await send(
            binding => ({
              ...binding,
              command: 'SCAN',
              key: createId(),
              body: { code_value: code, quantity: count, scan_source: source },
            }),
            deliverLine,
          );
          if (outcome.kind === 'ok') {
            const sku = outcome.result.skuCode ?? undefined;
            attempt({ raw: code, kind: 'valid', quantity: count, sku });
            return {
              accepted: true,
              message: `Đã nhận ${sku ?? code} · +${count}`,
            };
          }
          // Máy quét khóa riêng một tem bị từ chối tới hết phiên camera. Hai
          // nhánh dưới không phải lỗi của tem, nên dùng thông báo của luồng.
          if (outcome.kind === 'unknown')
            return { accepted: false, requiresInput: true };
          const { error } = outcome;
          if (error.code === 'STALE_VERSION') {
            const loaded = await reload();
            set({
              notice: loaded
                ? STALE
                : 'Phiếu vừa thay đổi nhưng chưa tải lại được. Quay lại phiếu và tải lại trước khi quét.',
            });
            return { accepted: false, requiresInput: true };
          }
          const message = plannedErrorMessage(error);
          if (!MESSAGES[error.code ?? '']) {
            set({ notice: message });
            return { accepted: false, requiresInput: true };
          }
          attempt({
            raw: code,
            kind: DUPLICATES.includes(error.code!) ? 'duplicate' : 'invalid',
            reason: message,
            quantity: count,
          });
          return { accepted: false, message };
        },
        { accepted: false, message: 'Đang xử lý mã trước đó.' },
      );
    },
    async unscan(entry: PlannedScanEntry): Promise<boolean> {
      const done = await exclusive(async () => {
        const reason = blocked();
        if (reason) {
          set({ notice: reason });
          return false;
        }
        const outcome = await send(
          binding => ({
            ...binding,
            command: 'UNSCAN',
            label: entry.code ?? entry.skuCode ?? 'mã đã quét',
            body: { inbound_scan_entry_id: entry.id },
          }),
          deliverLine,
        );
        if (outcome.kind === 'rejected')
          set({
            notice:
              outcome.error.code === 'STALE_VERSION'
                ? 'Phiếu vừa thay đổi ở nơi khác. Mã chưa được gỡ; xem lại danh sách rồi thử lại.'
                : plannedErrorMessage(outcome.error),
          });
        return outcome.kind !== 'unknown';
      }, false);
      if (done) await loadEntries();
      return done;
    },
    /** Quét: gửi lại y hệt. Gỡ mã, ghi nhận: chỉ đọc trạng thái trên phiếu. */
    async resolvePending(): Promise<boolean> {
      const journal = state.journal;
      if (journal?.pending.command === 'POST') return resolvePost(journal);
      if (!journal || state.journalForeign) return false;
      const resolved = await exclusive(async () => {
        const { pending } = journal;
        try {
          const scope = scopeNow();
          if (!sameP03Scope(scope, journal.scope)) {
            set({ journalForeign: true });
            return false;
          }
          if (pending.command === 'UNSCAN') {
            const id = pending.body.inbound_scan_entry_id;
            for (const status of ['REMOVED', 'ACTIVE'] as const) {
              for (let page = 1, last = 1; page <= last; page += 1) {
                const found = await service.entries(
                  scope,
                  journal.documentId,
                  status,
                  page,
                );
                last = found.lastPage;
                if (!found.items.some(item => item.id === id)) continue;
                clear(journal);
                set({
                  notice:
                    status === 'REMOVED'
                      ? `Đã gỡ ${pending.label}.`
                      : `${pending.label} chưa được gỡ. Bạn có thể gỡ lại.`,
                });
                return true;
              }
            }
            set({ notice: 'Chưa tìm thấy mã trên phiếu để đối chiếu.' });
            return false;
          }
          if (pending.command !== 'SCAN') return false;
          await admission(scope, 'RECORD', pending.version, pending.shiftId);
          await deliverLine(journal);
          clear(journal);
          set({ notice: `Mã ${pending.body.code_value} đã được ghi nhận.` });
          return true;
        } catch (caught) {
          const error = toAppError(caught),
            code = error.code ?? '';
          // BE đã có kết quả thành công cho đúng yêu cầu này trong ca hiện tại.
          if (
            pending.command === 'SCAN' &&
            error.status === 409 &&
            code === 'OWNER_RECONCILE_REQUIRED'
          ) {
            clear(journal);
            set({ notice: `Mã ${pending.body.code_value} đã được ghi nhận.` });
            return true;
          }
          if (
            pending.command === 'SCAN' &&
            error.status !== undefined &&
            PROVES_NOT_APPLIED.includes(code)
          ) {
            clear(journal);
            set({
              notice: `Mã ${pending.body.code_value} chưa được cộng. ${
                code === 'STALE_VERSION'
                  ? 'Phiếu đã thay đổi, hãy quét lại mã này.'
                  : plannedErrorMessage(error)
              }`,
            });
            return true;
          }
          if (
            code === 'P04_ORIGINAL_SHIFT_CHANGED' ||
            code === 'SHIFT_REQUEST_CONFLICT'
          )
            set({ journalForeign: true });
          set({
            notice: isUncertain(error)
              ? 'Vẫn chưa nhận được kết quả. Kiểm tra mạng rồi thử lại.'
              : plannedErrorMessage(error),
          });
          return false;
        }
      }, false);
      if (resolved) {
        if (state.step === 'entries') await loadEntries();
        else await reload();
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
      const label =
        journal.pending.command === 'SCAN'
          ? journal.pending.body.code_value
          : journal.pending.label;
      if (!(await loadEntries())) return false;
      clear(journal);
      set({
        notice: `Đã tải danh sách mã trên phiếu. Tìm ${label} trong danh sách để biết lần gửi trước có được ghi nhận không.`,
      });
      return true;
    },
    dispose() {
      disposed = true;
    },
  };
}
export type PlannedReceiptFlow = ReturnType<typeof createPlannedReceiptFlow>;
