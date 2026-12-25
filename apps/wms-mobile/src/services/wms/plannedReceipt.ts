/**
 * Nhận hàng theo phiếu nhập lập sẵn từ Web (`line_mode = PLANNED`).
 *
 * Đọc phiếu, quét, gỡ mã và ghi nhận nhập kho (`post-receipt`, tăng tồn thật).
 *
 * BE trả nguyên cột của dòng phiếu, gồm cả đơn giá và tài khoản hạch toán. Bộ
 * đọc bên dưới chỉ lấy các trường kho cần dùng, nên giá không đi vào state,
 * nhật ký hay màn hình.
 */
import {
  apiClient,
  type ApiResponse,
  type RequestOptions,
} from '../../api/client';
import { getActiveSession, type Session } from '../../auth/session';
import { AppError } from '../../errors/AppError';
import {
  p03Scope,
  requireP03Uuid,
  sameP03Scope,
  type P03Client,
  type P03Scope,
} from './p03Drafts';
import { assertReadOnlyPath } from './readOnlyClient';

export const PLANNED_RECEIPT_BASE = '/api/v1/mini-app/inbound-documents';
export type PlannedReceiptStatus = 'DRAFT' | 'SCANNING';
export type PlannedScanSource = 'CAMERA' | 'SCANNER' | 'HARDWARE' | 'MANUAL';

export interface PlannedReceiptLine {
  readonly id: string;
  readonly lineNo: number | null;
  readonly skuId: string | null;
  readonly skuCode: string | null;
  readonly skuName: string | null;
  readonly unit: string | null;
  readonly documentQty: number;
  readonly scannedQty: number;
}
export interface PlannedReceipt {
  readonly id: string;
  readonly documentNo: string | null;
  readonly sourceReference: string | null;
  readonly status: string;
  readonly version: number;
  readonly planned: boolean;
  readonly warehouseId: string;
  readonly warehouseName: string | null;
  readonly note: string | null;
  readonly createdAt: string | null;
  readonly expired: boolean;
  readonly canContinue: boolean;
  readonly lines: readonly PlannedReceiptLine[];
}
export interface PlannedReceiptPage {
  readonly items: readonly PlannedReceipt[];
  /** Số phiếu nhập tự do đã bỏ qua, không thuộc luồng nhận theo phiếu. */
  readonly hidden: number;
  readonly page: number;
  readonly lastPage: number;
}
export interface PlannedScanEntry {
  readonly id: string;
  readonly lineId: string;
  readonly skuCode: string | null;
  readonly skuName: string | null;
  readonly unit: string | null;
  readonly code: string | null;
  readonly quantity: number;
  readonly status: 'ACTIVE' | 'REMOVED';
  readonly createdAt: string | null;
}
export interface PlannedEntryPage {
  readonly items: readonly PlannedScanEntry[];
  readonly page: number;
  readonly lastPage: number;
  readonly total: number;
}
export interface PlannedScanBody {
  readonly code_value: string;
  readonly quantity: number;
  readonly scan_source: PlannedScanSource;
}
export interface PlannedUnscanBody {
  readonly inbound_scan_entry_id: string;
}
export interface PlannedPostBody {
  /** Bắt buộc khi nhận thiếu so với chứng từ. */
  readonly shortage_reason?: string;
}
export interface PlannedWriteResult {
  readonly lineId: string;
  readonly lineScannedQty: number;
  readonly version: number;
  readonly skuCode: string | null;
}
type Options = Pick<RequestOptions, 'signal' | 'timeoutMs'>;
type Row = Record<string, unknown>;

const row = (value: unknown): Row | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Row)
    : undefined;
const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null;
/** Cột số lượng có thể về dạng `5`, `"5"` hoặc `"5.0000"`. */
const amount = (value: unknown): number | undefined => {
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim()
      ? Number(value)
      : NaN;
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};
const integer = (value: unknown, min: number): number | undefined => {
  const n = amount(value);
  return n !== undefined && Number.isSafeInteger(n) && n >= min ? n : undefined;
};
function invalid(path: string): never {
  throw new AppError({
    kind: 'parse',
    code: 'INVALID_PLANNED_RECEIPT_RESPONSE',
    route: path,
    message: 'Phản hồi phiếu nhập không đúng định dạng đã xác minh.',
  });
}

export function parsePlannedReceipt(
  value: unknown,
  path: string,
): PlannedReceipt {
  const doc = row(value),
    id = text(doc?.id),
    status = text(doc?.status),
    warehouseId = text(doc?.dst_warehouse_id),
    version = integer(doc?.version, 0);
  if (!doc || !id || !status || !warehouseId || version === undefined)
    invalid(path);
  const planned = doc.line_mode === 'PLANNED';
  if (planned && !Array.isArray(doc.lines)) invalid(path);
  // Phiếu nhập tự do bị lọc khỏi luồng này, nên không đọc dòng của nó.
  const lines = (planned ? (doc.lines as unknown[]) : []).map(
    (raw: unknown): PlannedReceiptLine => {
      const line = row(raw),
        lineId = text(line?.id),
        documentQty = amount(line?.qty_document ?? line?.qty_planned),
        scannedQty = amount(line?.scanned_qty ?? 0);
      if (
        !line ||
        !lineId ||
        scannedQty === undefined ||
        documentQty === undefined
      )
        invalid(path);
      return {
        id: lineId,
        lineNo: integer(line.line_no, 0) ?? null,
        skuId: text(line.product_id),
        skuCode: text(line.product_code),
        skuName: text(line.product_name),
        unit: text(line.product_unit),
        documentQty,
        scannedQty,
      };
    },
  );
  const draft = row(doc.draft);
  return {
    id,
    documentNo: text(doc.doc_no),
    sourceReference: text(doc.source_reference),
    status,
    version,
    planned,
    warehouseId,
    warehouseName:
      text(row(doc.warehouse)?.name) ??
      text(row(doc.warehouse)?.warehouse_name),
    note: text(doc.note),
    createdAt: text(doc.created_at),
    expired: draft?.is_expired === true,
    canContinue:
      ['DRAFT', 'SCANNING'].includes(status) &&
      doc.can_continue !== false &&
      draft?.is_expired !== true,
    lines,
  };
}
/**
 * BE trả thẳng cột giờ của cơ sở dữ liệu, ví dụ `2026-12-23 23:44:04+07`, còn
 * bộ đọc chung chỉ nhận ISO. Giờ không kèm múi là giờ Việt Nam, đúng múi giờ
 * phiên cơ sở dữ liệu của BE. Dạng lạ giữ nguyên để hiện "chưa có thời điểm".
 */
export function entryTimestamp(value: unknown): string | null {
  const raw = text(value),
    m =
      raw &&
      /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?)(Z|([+-]\d{2})(?::?(\d{2}))?)?$/.exec(
        raw,
      );
  if (!m) return raw;
  const zone = m[4] ? `${m[4]}:${m[5] ?? '00'}` : m[3] ?? '+07:00';
  return `${m[1]}T${m[2]}${zone}`;
}
function parseEntry(value: unknown, path: string): PlannedScanEntry {
  const entry = row(value),
    id = text(entry?.id),
    lineId = text(entry?.line_id) ?? text(entry?.inbound_line_id),
    quantity = amount(entry?.quantity);
  if (!entry || !id || !lineId || quantity === undefined) invalid(path);
  return {
    id,
    lineId,
    skuCode: text(entry.sku_code),
    skuName: text(entry.sku_name),
    unit: text(entry.unit),
    code:
      text(entry.raw_code) ??
      text(entry.serial_number) ??
      text(entry.item_code) ??
      text(entry.candidate_serial_number) ??
      text(entry.candidate_item_unique),
    quantity,
    status: entry.status === 'REMOVED' ? 'REMOVED' : 'ACTIVE',
    createdAt: entryTimestamp(entry.created_at),
  };
}

export function createPlannedReceiptService(
  client: P03Client = apiClient,
  readSession: () => Session | undefined = getActiveSession,
) {
  function guard(scope: P03Scope) {
    let current = false;
    try {
      current = sameP03Scope(scope, p03Scope(readSession()));
    } catch {
      current = false;
    }
    if (!current)
      throw new AppError({
        kind: 'cancelled',
        code: 'PLANNED_RECEIPT_SESSION_CHANGED',
        message: 'Phiên hoặc kho đã thay đổi. Mở lại phiếu để tiếp tục.',
      });
  }
  function body(response: ApiResponse<unknown>, path: string): Row {
    const envelope = row(response.data);
    if (
      response.status < 200 ||
      response.status >= 300 ||
      !envelope ||
      envelope.success === false ||
      !Object.hasOwn(envelope, 'data')
    )
      invalid(path);
    return envelope;
  }
  async function read(
    path: string,
    query: RequestOptions['query'],
    scope: P03Scope,
    options: Options,
  ) {
    guard(scope);
    assertReadOnlyPath(path);
    const response = await client.request<unknown>({
      path,
      method: 'GET',
      query,
      ...options,
    });
    guard(scope);
    return body(response, path);
  }
  function paging(envelope: Row, path: string) {
    const meta = row(envelope.meta),
      page = integer(meta?.current_page, 1),
      lastPage = integer(meta?.last_page, 1),
      total = integer(meta?.total, 0);
    if (
      !Array.isArray(envelope.data) ||
      page === undefined ||
      lastPage === undefined ||
      total === undefined
    )
      invalid(path);
    return { data: envelope.data as unknown[], page, lastPage, total };
  }
  async function write(
    path: string,
    payload: PlannedScanBody | PlannedUnscanBody,
    headers: Record<string, string>,
    version: number,
    scope: P03Scope,
    options: Options,
  ): Promise<PlannedWriteResult> {
    if (!Number.isSafeInteger(version) || version < 0)
      throw new AppError({
        kind: 'config',
        code: 'INVALID_VERSION',
        message: 'Thiếu phiên bản phiếu đã xác minh.',
      });
    guard(scope);
    const response = await client.request<unknown>({
      path,
      method: 'POST',
      body: payload,
      headers: { ...headers, 'If-Match': `"${version}"` },
      ...options,
    });
    guard(scope);
    const data = row(body(response, path).data),
      lineId = text(data?.line_id),
      lineScannedQty = amount(data?.scanned_quantity),
      next = integer(data?.version, 1);
    if (
      !data ||
      !lineId ||
      lineScannedQty === undefined ||
      next !== version + 1 ||
      !path.startsWith(`${PLANNED_RECEIPT_BASE}/${String(data.document_id)}/`)
    )
      invalid(path);
    return {
      lineId,
      lineScannedQty,
      version: next,
      skuCode: text(data.sku_code),
    };
  }
  return {
    /** Bước làm tăng tồn. BE khóa phiếu, chỉ nhận SCANNING đúng phiên bản. */
    async post(
      scope: P03Scope,
      id: string,
      payload: PlannedPostBody,
      key: string,
      requestId: string,
      version: number,
      options: Options = {},
    ): Promise<{ readonly version: number }> {
      [id, key, requestId].forEach(requireP03Uuid);
      if (!Number.isSafeInteger(version) || version < 1)
        throw new AppError({
          kind: 'config',
          code: 'INVALID_VERSION',
          message: 'Thiếu phiên bản phiếu đã xác minh.',
        });
      const path = `${PLANNED_RECEIPT_BASE}/${id}/post-receipt`;
      guard(scope);
      const response = await client.request<unknown>({
        path,
        method: 'POST',
        body: payload,
        headers: {
          'Idempotency-Key': key,
          'X-Request-ID': requestId,
          'If-Match': `"${version}"`,
        },
        timeoutMs: 30000,
        ...options,
      });
      guard(scope);
      const data = row(body(response, path).data),
        next = integer(data?.version, 1);
      if (
        data?.document_id !== id ||
        data.status !== 'POSTED' ||
        next !== version + 1
      )
        invalid(path);
      return { version: next };
    },
    async list(
      scope: P03Scope,
      status: PlannedReceiptStatus,
      page = 1,
      keyword = '',
      options: Options = {},
    ): Promise<PlannedReceiptPage> {
      const envelope = await read(
          PLANNED_RECEIPT_BASE,
          {
            warehouse_id: scope.warehouseId,
            status,
            keyword: keyword.trim() || undefined,
            page,
            per_page: 50,
          },
          scope,
          options,
        ),
        meta = paging(envelope, PLANNED_RECEIPT_BASE),
        all = meta.data.map(item =>
          parsePlannedReceipt(item, PLANNED_RECEIPT_BASE),
        );
      if (all.some(item => item.warehouseId !== scope.warehouseId))
        invalid(PLANNED_RECEIPT_BASE);
      const items = all.filter(item => item.planned);
      return {
        items,
        hidden: all.length - items.length,
        page: meta.page,
        lastPage: meta.lastPage,
      };
    },
    async detail(
      scope: P03Scope,
      id: string,
      options: Options = {},
    ): Promise<PlannedReceipt> {
      requireP03Uuid(id);
      const path = `${PLANNED_RECEIPT_BASE}/${id}`,
        document = parsePlannedReceipt(
          (await read(path, undefined, scope, options)).data,
          path,
        );
      if (document.id !== id || document.warehouseId !== scope.warehouseId)
        invalid(path);
      return document;
    },
    async entries(
      scope: P03Scope,
      id: string,
      status: 'ACTIVE' | 'REMOVED' = 'ACTIVE',
      page = 1,
      options: Options = {},
    ): Promise<PlannedEntryPage> {
      requireP03Uuid(id);
      const path = `${PLANNED_RECEIPT_BASE}/${id}/scan-entries`,
        meta = paging(
          await read(path, { status, page, per_page: 50 }, scope, options),
          path,
        );
      return {
        items: meta.data.map(item => parseEntry(item, path)),
        page: meta.page,
        lastPage: meta.lastPage,
        total: meta.total,
      };
    },
    scan(
      scope: P03Scope,
      id: string,
      payload: PlannedScanBody,
      key: string,
      requestId: string,
      version: number,
      options: Options = {},
    ) {
      [id, key, requestId].forEach(requireP03Uuid);
      if (key === requestId)
        throw new AppError({
          kind: 'config',
          code: 'PLANNED_RECEIPT_TRACE_KEY_CONFLICT',
          message: 'Mã theo dõi và khóa chống trùng phải khác nhau.',
        });
      return write(
        `${PLANNED_RECEIPT_BASE}/${id}/scan`,
        payload,
        { 'Idempotency-Key': key, 'X-Request-ID': requestId },
        version,
        scope,
        options,
      );
    },
    unscan(
      scope: P03Scope,
      id: string,
      payload: PlannedUnscanBody,
      requestId: string,
      version: number,
      options: Options = {},
    ) {
      [id, requestId, payload.inbound_scan_entry_id].forEach(requireP03Uuid);
      return write(
        `${PLANNED_RECEIPT_BASE}/${id}/unscan`,
        payload,
        { 'X-Request-ID': requestId },
        version,
        scope,
        options,
      );
    },
  };
}
export type PlannedReceiptService = ReturnType<
  typeof createPlannedReceiptService
>;
