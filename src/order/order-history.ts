import { FulfillmentMethodCode, OrderCancelReason, PublicOrderStatus } from "@/types/public-api";

/**
 * Orders placed or looked up on this device. Stored without personal data:
 * the phone needed to look an order up is kept in RAM for the session only.
 */
export interface OrderHistoryEntry {
  code: string;
  created_at: string;
  total: number;
  /** Tiền hàng chưa gồm phí giao; bằng 0 khi cả đơn chờ báo giá. Bản lưu cũ không có. */
  subtotal?: number;
  has_unpriced_items: boolean;
  item_count: number;
  /** Tên hiển thị của món đầu (không kèm mã), và mã của nó. */
  first_item: string;
  first_code?: string;
  fulfillment_method: FulfillmentMethodCode;
  /** Last status the app saw, for the list; the lookup is authoritative. */
  last_status: PublicOrderStatus;
  /** When the shop last confirmed `last_status` to this device. */
  seen_at?: string;
  /** What was bought, for "Mua lại". Product references only, no personal data. */
  lines?: OrderHistoryLine[];
}

export interface OrderHistoryLine {
  slug: string;
  sku_id: string;
  variant_id: string | null;
  quantity: number;
  /** Mã hoặc tên ngắn, để "Mua lại" nói được món nào không còn. */
  label?: string;
}

const MAX_HISTORY_LINES = 50;
/** Bản cũ ghi nguyên tên trong kho, có mã ở cuối: "Máy cưa – DCMY125 (BM)". */
const NAME_WITH_CODE = /^(.+?)\s*[-–—]\s*([A-Z]{1,6}\d[A-Z0-9-]*)(?:\s*\([^)]*\))?$/;
const splitStoredName = (name: string): { first_item: string; first_code?: string } => {
  const match = NAME_WITH_CODE.exec(name);
  return match ? { first_item: match[1], first_code: match[2] } : { first_item: name };
};

const parseLines = (value: unknown): OrderHistoryLine[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const lines = value.reduce<OrderHistoryLine[]>((result, candidate) => {
    if (!isRecord(candidate)) return result;
    const { slug, sku_id, variant_id, quantity, label } = candidate;
    if (typeof slug !== "string" || !slug || slug.length > 200) return result;
    if (typeof sku_id !== "string" || !sku_id || sku_id.length > 100) return result;
    if (variant_id !== null && typeof variant_id !== "string") return result;
    if (typeof quantity !== "number" || !Number.isSafeInteger(quantity) || quantity < 1) return result;
    result.push({ slug, sku_id, variant_id, quantity, ...(typeof label === "string" && label ? { label: label.slice(0, 120) } : {}) });
    return result;
  }, []).slice(0, MAX_HISTORY_LINES);
  return lines.length ? lines : undefined;
};

export const ORDER_HISTORY_STORAGE_KEY = "hn-order-history-v1";
export const MAX_ORDER_HISTORY = 30;

const STATUSES: PublicOrderStatus[] = ["NEW", "CONFIRMED", "PREPARING", "SHIPPING", "READY", "DONE", "CANCELLED"];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const upsertOrderHistory = (entries: OrderHistoryEntry[], entry: OrderHistoryEntry): OrderHistoryEntry[] =>
  // A lookup refresh carries no product references: keep the ones saved at checkout.
  [{ ...entry, lines: entry.lines ?? entries.find((item) => item.code === entry.code)?.lines },
    ...entries.filter((item) => item.code !== entry.code)]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, MAX_ORDER_HISTORY);

export const serializeOrderHistory = (entries: OrderHistoryEntry[]): string =>
  JSON.stringify({ version: 1, entries });

export const parseOrderHistory = (raw: string | null): OrderHistoryEntry[] => {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.version !== 1 || !Array.isArray(parsed.entries)) return [];
    const seen = new Set<string>();
    return parsed.entries.reduce<OrderHistoryEntry[]>((entries, candidate) => {
      if (!isRecord(candidate)) return entries;
      const { code, created_at, total, subtotal, has_unpriced_items, item_count, first_item, first_code, fulfillment_method, last_status, seen_at, lines } = candidate;
      if (typeof code !== "string" || !/^[A-Za-z0-9-]{4,32}$/.test(code) || seen.has(code)) return entries;
      if (typeof created_at !== "string" || Number.isNaN(Date.parse(created_at))) return entries;
      if (typeof total !== "number" || !Number.isSafeInteger(total) || total < 0) return entries;
      if (typeof item_count !== "number" || !Number.isSafeInteger(item_count) || item_count < 1) return entries;
      if (fulfillment_method !== "DELIVERY" && fulfillment_method !== "PICKUP") return entries;
      seen.add(code);
      entries.push({
        code,
        created_at,
        total,
        ...(typeof subtotal === "number" && Number.isSafeInteger(subtotal) && subtotal >= 0 ? { subtotal } : {}),
        has_unpriced_items: has_unpriced_items === true,
        item_count,
        ...(typeof first_code === "string" && first_code
          ? { first_item: typeof first_item === "string" ? first_item.slice(0, 120) : "", first_code: first_code.slice(0, 60) }
          : splitStoredName(typeof first_item === "string" ? first_item.slice(0, 120) : "")),
        fulfillment_method,
        last_status: STATUSES.includes(last_status as PublicOrderStatus) ? last_status as PublicOrderStatus : "NEW",
        ...(typeof seen_at === "string" && !Number.isNaN(Date.parse(seen_at)) ? { seen_at } : {}),
        ...(parseLines(lines) ? { lines: parseLines(lines) } : {}),
      });
      return entries;
    }, []).slice(0, MAX_ORDER_HISTORY);
  } catch {
    return [];
  }
};

/* Status presentation ------------------------------------------------------ */

/** "Đang xử lý" tab vs "Đã xong" tab on the orders list. */
export const isOrderOpen = (status: PublicOrderStatus): boolean => status !== "DONE" && status !== "CANCELLED";

export type OrderStatusTone = "info" | "progress" | "success" | "danger";

/** `passed`: tên của bước khi đơn đã đi qua nó, để đơn hoàn tất không còn đọc thấy "Đang soạn hàng". */
export const ORDER_STATUS_META: Record<PublicOrderStatus, { label: string; passed?: string; description: string; tone: OrderStatusTone }> = {
  NEW: { label: "Chờ xác nhận", passed: "Đã đặt hàng", description: "Hoa\u00a0Nam đã nhận đơn và sẽ gọi xác nhận trong giờ làm việc.", tone: "info" },
  CONFIRMED: { label: "Đã xác nhận", description: "Đơn đã được xác nhận, kho sẽ soạn hàng theo ngày bạn chọn.", tone: "progress" },
  PREPARING: { label: "Đang soạn hàng", passed: "Đã soạn hàng", description: "Kho đang soạn hàng cho đơn của bạn.", tone: "progress" },
  SHIPPING: { label: "Đang giao hàng", passed: "Đã giao hàng", description: "Đơn đang trên đường giao đến bạn. Vui lòng để ý điện thoại.", tone: "progress" },
  READY: { label: "Sẵn sàng nhận", passed: "Đã sẵn sàng", description: "Hàng đã sẵn sàng tại điểm nhận. Mang mã đơn khi đến nhận.", tone: "progress" },
  DONE: { label: "Hoàn tất", description: "Đơn hàng đã hoàn tất. Cảm ơn bạn đã mua hàng tại Hoa\u00a0Nam.", tone: "success" },
  CANCELLED: { label: "Đã hủy", description: "Đơn hàng đã được hủy.", tone: "danger" },
};

/** The happy-path steps shown in the timeline for each fulfilment method. */
export const getOrderSteps = (method: FulfillmentMethodCode): PublicOrderStatus[] =>
  ["NEW", "CONFIRMED", "PREPARING", method === "PICKUP" ? "READY" : "SHIPPING", "DONE"];

export const formatOrderDateTime = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  // Giờ Việt Nam cố định: khách và cửa hàng đọc cùng một mốc dù máy đặt múi giờ khác. Ngày trước, giờ sau, như lịch nhận hàng.
  const local = new Date(date.getTime() + 7 * 3_600_000).toISOString();
  return `${formatIsoDay(local)}/${local.slice(0, 4)}, ${local.slice(11, 16)}`;
};

/** Mốc vừa xảy ra trong hôm nay thì chỉ cần giờ. */
export const formatRecentTime = (iso: string, now = Date.now()): string => {
  const full = formatOrderDateTime(iso);
  return full.slice(0, 10) === formatOrderDateTime(new Date(now).toISOString()).slice(0, 10) ? full.slice(-5) : full;
};

const WEEKDAYS = ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
const formatIsoDay = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Ngày nhận hàng, một kiểu cho mọi màn: "Thứ Bảy 26/12". Dấu cách không ngắt để thứ và ngày không bị tách dòng. */
export const formatReceiveDate = (isoDate: string): string =>
  `${WEEKDAYS[new Date(`${isoDate}T00:00:00Z`).getUTCDay()]} ${formatIsoDay(isoDate)}`.replace(/ /g, "\u00a0");

/** Khung giờ viết một kiểu "08:00–12:00" dù nguồn trả "08:00 - 12:00" hay "08:00-12:00". */
export const formatTimeRange = (label: string | null | undefined): string =>
  (label ?? "").replace(/(\d{1,2}[:h]\d{2})\s*[-–—]\s*(\d{1,2}[:h]\d{2})/g, "$1–$2");

export const CANCEL_REASON_LABELS: Record<OrderCancelReason, string> = {
  CHANGED_MIND: "Không còn nhu cầu",
  WRONG_ITEMS: "Đặt nhầm sản phẩm hoặc số lượng",
  WRONG_ADDRESS: "Sai thông tin nhận hàng",
  DELIVERY_TIME: "Thời gian nhận không phù hợp",
  OTHER: "Lý do khác",
};
