/**
 * Soạn hàng theo phiếu xuất lập từ Web: mỗi mã hợp lệ được ghi thẳng vào phiếu.
 *
 * Chỉ `post` (`post-issue`) làm giảm tồn; các lệnh quét và gỡ thì không.
 */
import {
  apiClient,
  type ApiResponse,
  type RequestOptions,
} from '../../api/client';
import { getActiveSession, type Session } from '../../auth/session';
import { AppError, toAppError } from '../../errors/AppError';
import {
  p03Scope,
  requireP03Uuid,
  sameP03Scope,
  type P03Client,
  type P03Scope,
} from './p03Drafts';
import { entryTimestamp } from './plannedReceipt';
import { assertReadOnlyPath } from './readOnlyClient';

export const PICKING_BASE = '/api/v1/mini-app/outbound-documents';
/** Chỉ nhóm này có tên hàng, lệnh theo mã thùng và tìm theo số chứng từ bán hàng. */
export const PICKING_WEB_BASE = '/api/v1/outbound-documents';
export type PickingStatus = 'DRAFT' | 'SCANNING';
export type PickingSource = 'CAMERA' | 'SCANNER' | 'HARDWARE' | 'MANUAL';

export interface PickingLine {
  readonly id: string;
  readonly skuCode: string | null;
  readonly skuName: string | null;
  readonly planned: number;
  readonly scanned: number;
  /** Ghi chú của dòng trên chứng từ, ví dụ "Có 1 hàng tặng". */
  readonly note: string | null;
}
/** Nguồn lập phiếu. `salesInvoiceNo` là null khi phiếu không từ chứng từ bán hàng. */
export interface PickingOrigin {
  readonly salesInvoiceNo: string | null;
}
export interface PickingDocument {
  readonly id: string;
  readonly documentNo: string | null;
  readonly status: string;
  readonly version: number;
  readonly warehouseId: string;
  readonly warehouseName: string | null;
  readonly recipient: string | null;
  readonly phone: string | null;
  readonly address: string | null;
  readonly note: string | null;
  readonly createdAt: string | null;
  readonly expired: boolean;
  readonly canContinue: boolean;
  /** Bỏ trống khi chưa đọc được nguồn: không được đoán phiếu thuộc loại nào. */
  readonly origin?: PickingOrigin;
  /** Lý do xuất thiếu, có sau khi phiếu được ghi sổ thiếu. */
  readonly shortageReason: string | null;
  readonly lines: readonly PickingLine[];
}
interface Paged<T> {
  readonly items: readonly T[];
  readonly page: number;
  readonly lastPage: number;
  readonly total: number;
}
export type PickingPage = Paged<PickingDocument>;
export interface PickingEntry {
  readonly id: string;
  readonly lineId: string;
  readonly skuCode: string | null;
  readonly skuName: string | null;
  readonly unit: string | null;
  readonly code: string | null;
  readonly quantity: number;
  readonly createdAt: string | null;
}
export type PickingEntryPage = Paged<PickingEntry>;
export interface PickingCarton {
  readonly code: string;
  readonly skuCode: string | null;
  readonly skuName: string | null;
  readonly itemCount: number;
}
export interface PickingScanBody {
  readonly code_value: string;
  readonly quantity: 1;
  readonly scan_source: PickingSource;
}
export interface PickingUnmatchBody {
  readonly outbound_item_match_id: string;
}
export interface PickingCartonBody {
  readonly code: string;
  readonly scan_source: Exclude<PickingSource, 'SCANNER'>;
}
export interface PickingPostBody {
  /** Bắt buộc khi xuất thiếu; BE chỉ cho phiếu từ chứng từ bán hàng. */
  readonly shortage_reason?: string;
}
export interface PickingWriteResult {
  readonly version: number;
  readonly skuCode: string | null;
  /** Lệnh theo thùng có thể trải nhiều dòng nên không có số của từng dòng. */
  readonly line?: { readonly id: string; readonly scanned: number };
  readonly itemCount: number;
}
type Options = Pick<RequestOptions, 'signal' | 'timeoutMs'>;
type Row = Record<string, unknown>;
type Names = Pick<PickingLine, 'skuCode' | 'skuName'>;

const row = (value: unknown): Row | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Row)
    : undefined;
const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null;
const count = (value: unknown, min = 0): number | undefined => {
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim()
      ? Number(value)
      : NaN;
  return Number.isSafeInteger(n) && n >= min ? n : undefined;
};
/** Web lưu địa chỉ là câu thường hoặc JSON gồm số nhà, phường/xã, tỉnh. */
function addressText(value: unknown): string | null {
  const raw = text(value);
  if (!raw?.startsWith('{')) return raw;
  try {
    const parts = row(JSON.parse(raw));
    return (
      ['detail', 'ward', 'district', 'province']
        .map(key => text(parts?.[key]))
        .filter(Boolean)
        .join(', ') || null
    );
  } catch {
    return raw;
  }
}
function invalid(path: string): never {
  throw new AppError({
    kind: 'parse',
    code: 'INVALID_PICKING_RESPONSE',
    route: path,
    message: 'Phản hồi phiếu xuất không đúng định dạng đã xác minh.',
  });
}

/** BE cũ không trả trường này; khi đó nguồn của phiếu là chưa biết. */
function originOf(doc: Row | undefined): PickingOrigin | undefined {
  const salesInvoiceNo = text(row(doc?.sales_invoice)?.invoice_no);
  return doc?.sales_invoice === null || salesInvoiceNo
    ? { salesInvoiceNo }
    : undefined;
}
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
/** Danh sách của Web không kèm hạn, nên tính theo đúng luật của máy chủ. */
function overdue(doc: Row, origin: PickingOrigin | undefined): boolean {
  return (
    doc.status === 'DRAFT' &&
    origin?.salesInvoiceNo === null &&
    Date.now() >= Date.parse(text(doc.created_at) ?? '') + WEEK_MS
  );
}

export function parsePickingDocument(
  value: unknown,
  path: string,
  names?: ReadonlyMap<string, Names>,
  origin?: PickingOrigin,
): PickingDocument {
  const doc = row(value),
    id = text(doc?.id),
    status = text(doc?.status),
    warehouseId = text(doc?.src_warehouse_id),
    version = count(doc?.version);
  if (
    !doc ||
    !id ||
    !status ||
    !warehouseId ||
    version === undefined ||
    !Array.isArray(doc.lines)
  )
    invalid(path);
  const lines = (doc.lines as unknown[]).map((raw): PickingLine => {
    const line = row(raw),
      lineId = text(line?.id),
      planned = count(line?.qty_planned),
      scanned = count(line?.scanned_qty ?? 0);
    if (!line || !lineId || planned === undefined || scanned === undefined)
      invalid(path);
    const name = names?.get(lineId);
    return {
      id: lineId,
      skuCode: name?.skuCode ?? null,
      skuName: name?.skuName ?? null,
      planned,
      scanned,
      note: text(line.note),
    };
  });
  const draft = row(doc.draft),
    expired = draft ? draft.is_expired === true : overdue(doc, origin);
  return {
    id,
    documentNo: text(doc.doc_no),
    status,
    version,
    warehouseId,
    warehouseName: text(row(doc.warehouse)?.name) ?? text(doc.warehouse_name),
    recipient: text(doc.recipient_name),
    phone: text(doc.recipient_contact_phone),
    address: addressText(doc.recipient_address),
    note: text(doc.note),
    createdAt: text(doc.created_at),
    expired,
    canContinue:
      ['DRAFT', 'SCANNING'].includes(status) &&
      doc.can_continue !== false &&
      !expired,
    origin,
    shortageReason: text(doc.shortage_reason),
    lines,
  };
}
function parseEntry(value: unknown, path: string): PickingEntry {
  const entry = row(value),
    id = text(entry?.id),
    lineId = text(entry?.line_id),
    quantity = count(entry?.quantity);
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
      text(entry.item_code),
    quantity,
    createdAt: entryTimestamp(entry.matched_at ?? entry.created_at),
  };
}

export function createPickingService(
  client: P03Client = apiClient,
  readSession: () => Session | undefined = getActiveSession,
) {
  // Tên hàng của một dòng phiếu không đổi, nên chỉ đọc lại khi gặp dòng mới.
  const names = new Map<string, Names>();
  /** Phiếu gắn với chứng từ bán hàng từ lúc lập và không đổi nguồn. */
  const origins = new Map<string, PickingOrigin | undefined>();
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
        code: 'PICKING_SESSION_CHANGED',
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
  function paged<T>(
    envelope: Row,
    path: string,
    parse: (value: unknown) => T,
  ): Paged<T> {
    const meta = row(envelope.meta),
      page = count(meta?.current_page, 1),
      lastPage = count(meta?.last_page, 1),
      total = count(meta?.total);
    if (
      !Array.isArray(envelope.data) ||
      page === undefined ||
      lastPage === undefined ||
      total === undefined
    )
      invalid(path);
    return {
      items: (envelope.data as unknown[]).map(parse),
      page,
      lastPage,
      total,
    };
  }
  async function write(
    documentId: string,
    path: string,
    payload:
      | PickingScanBody
      | PickingUnmatchBody
      | PickingCartonBody
      | PickingPostBody,
    headers: Record<string, string>,
    version: number,
    scope: P03Scope,
    options: Options,
  ): Promise<Row> {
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
    const data = row(body(response, path).data);
    if (
      !data ||
      data.document_id !== documentId ||
      count(data.version, 1) !== version + 1
    )
      invalid(path);
    return data;
  }
  function lineResult(data: Row, path: string): PickingWriteResult {
    const id = text(data.line_id),
      scanned = count(data.scanned_quantity);
    if (!id || scanned === undefined) invalid(path);
    return {
      version: count(data.version, 1)!,
      skuCode: text(data.sku_code),
      line: { id, scanned },
      itemCount: 1,
    };
  }
  return {
    /** Bước làm giảm tồn. BE khóa phiếu, chỉ nhận SCANNING đúng phiên bản. */
    async post(
      scope: P03Scope,
      id: string,
      payload: PickingPostBody,
      key: string,
      requestId: string,
      version: number,
      options: Options = {},
    ): Promise<{ readonly version: number; readonly labelFailed: boolean }> {
      [id, key, requestId].forEach(requireP03Uuid);
      const path = `${PICKING_BASE}/${id}/post-issue`,
        data = await write(
          id,
          path,
          payload,
          { 'Idempotency-Key': key, 'X-Request-ID': requestId },
          version,
          scope,
          { timeoutMs: 30000, ...options },
        );
      if (data.status !== 'POSTED') invalid(path);
      return {
        version: count(data.version, 1)!,
        labelFailed: !!text(data.packing_label_warning),
      };
    },
    async list(
      scope: P03Scope,
      status: PickingStatus,
      page = 1,
      keyword = '',
      options: Options = {},
    ): Promise<PickingPage> {
      const result = paged(
        await read(
          PICKING_WEB_BASE,
          {
            warehouse_id: scope.warehouseId,
            status,
            keyword: keyword.trim() || undefined,
            page,
            per_page: 20,
          },
          scope,
          options,
        ),
        PICKING_WEB_BASE,
        item =>
          parsePickingDocument(
            item,
            PICKING_WEB_BASE,
            undefined,
            originOf(row(item)),
          ),
      );
      if (result.items.some(item => item.warehouseId !== scope.warehouseId))
        invalid(PICKING_WEB_BASE);
      return result;
    },
    async detail(
      scope: P03Scope,
      id: string,
      options: Options = {},
    ): Promise<PickingDocument> {
      requireP03Uuid(id);
      const path = `${PICKING_BASE}/${id}`,
        { data } = await read(path, undefined, scope, options),
        document = parsePickingDocument(data, path, names, origins.get(id));
      if (document.id !== id || document.warehouseId !== scope.warehouseId)
        invalid(path);
      if (origins.has(id) && document.lines.every(line => names.has(line.id)))
        return document;
      try {
        const named = row(
          (await read(`${PICKING_WEB_BASE}/${id}`, undefined, scope, options))
            .data,
        );
        origins.set(id, originOf(named));
        for (const raw of Array.isArray(named?.lines) ? named.lines : []) {
          const line = row(raw),
            lineId = text(line?.id);
          if (line && lineId)
            names.set(lineId, {
              skuCode: text(line.sku_code),
              skuName: text(line.sku_name),
            });
        }
      } catch (error) {
        // Thiếu tên hàng không làm sai số lượng: màn hình ghi rõ "Chưa có tên
        // hàng". Đổi phiên hoặc hết phiên thì vẫn phải dừng.
        guard(scope);
        if (toAppError(error).status === 401) throw error;
      }
      return parsePickingDocument(data, path, names, origins.get(id));
    },
    async entries(
      scope: P03Scope,
      id: string,
      status: 'ACTIVE' | 'REMOVED' = 'ACTIVE',
      page = 1,
      options: Options = {},
    ): Promise<PickingEntryPage> {
      requireP03Uuid(id);
      const path = `${PICKING_BASE}/${id}/scan-entries`;
      return paged(
        await read(path, { status, page, per_page: 50 }, scope, options),
        path,
        item => parseEntry(item, path),
      );
    },
    /** Chỉ đọc: thùng này có đưa vào phiếu được không, gồm bao nhiêu máy. */
    async carton(
      scope: P03Scope,
      id: string,
      code: string,
      options: Options = {},
    ): Promise<PickingCarton> {
      requireP03Uuid(id);
      const path = `${PICKING_WEB_BASE}/${id}/cartons`,
        data = row((await read(path, { code }, scope, options)).data),
        cartonCode = text(data?.carton_code),
        itemCount = count(data?.item_count, 1);
      if (!data || !cartonCode || itemCount === undefined) invalid(path);
      return {
        code: cartonCode,
        skuCode: text(data.sku_code),
        skuName: text(data.sku_name),
        itemCount,
      };
    },
    async scan(
      scope: P03Scope,
      id: string,
      payload: PickingScanBody,
      key: string,
      requestId: string,
      version: number,
      options: Options = {},
    ): Promise<PickingWriteResult> {
      [id, key, requestId].forEach(requireP03Uuid);
      const path = `${PICKING_BASE}/${id}/scan`;
      return lineResult(
        await write(
          id,
          path,
          payload,
          { 'Idempotency-Key': key, 'X-Request-ID': requestId },
          version,
          scope,
          options,
        ),
        path,
      );
    },
    async unmatch(
      scope: P03Scope,
      id: string,
      payload: PickingUnmatchBody,
      requestId: string,
      version: number,
      options: Options = {},
    ): Promise<PickingWriteResult> {
      [id, requestId, payload.outbound_item_match_id].forEach(requireP03Uuid);
      const path = `${PICKING_BASE}/${id}/unmatch`;
      return lineResult(
        await write(
          id,
          path,
          payload,
          { 'X-Request-ID': requestId },
          version,
          scope,
          options,
        ),
        path,
      );
    },
    async scanCarton(
      scope: P03Scope,
      id: string,
      payload: PickingCartonBody,
      requestId: string,
      version: number,
      options: Options = {},
    ): Promise<PickingWriteResult> {
      [id, requestId].forEach(requireP03Uuid);
      const path = `${PICKING_WEB_BASE}/${id}/cartons`,
        data = await write(
          id,
          path,
          payload,
          { 'X-Request-ID': requestId },
          version,
          scope,
          { timeoutMs: 30000, ...options },
        ),
        itemCount = count(data.item_count, 1);
      if (itemCount === undefined) invalid(path);
      return {
        version: count(data.version, 1)!,
        skuCode: text(data.sku_code),
        itemCount,
      };
    },
  };
}
export type PickingService = ReturnType<typeof createPickingService>;
