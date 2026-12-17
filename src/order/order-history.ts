import { FulfillmentMethodCode, OrderCancelReason, PublicOrderStatus } from "@/types/public-api";

/**
 * Orders placed or looked up on this device. Stored without personal data:
 * the phone needed to look an order up is kept in RAM for the session only.
 */
export interface OrderHistoryEntry {
  code: string;
  created_at: string;
  total: number;
  has_unpriced_items: boolean;
  item_count: number;
  first_item: string;
  fulfillment_method: FulfillmentMethodCode;
  /** Last status the app saw, for the list; the lookup is authoritative. */
  last_status: PublicOrderStatus;
}

export const ORDER_HISTORY_STORAGE_KEY = "hn-order-history-v1";
export const MAX_ORDER_HISTORY = 30;

const STATUSES: PublicOrderStatus[] = ["NEW", "CONFIRMED", "PREPARING", "SHIPPING", "READY", "DONE", "CANCELLED"];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const upsertOrderHistory = (entries: OrderHistoryEntry[], entry: OrderHistoryEntry): OrderHistoryEntry[] =>
  [entry, ...entries.filter((item) => item.code !== entry.code)]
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
      const { code, created_at, total, has_unpriced_items, item_count, first_item, fulfillment_method, last_status } = candidate;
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
        has_unpriced_items: has_unpriced_items === true,
        item_count,
        first_item: typeof first_item === "string" ? first_item.slice(0, 120) : "",
        fulfillment_method,
        last_status: STATUSES.includes(last_status as PublicOrderStatus) ? last_status as PublicOrderStatus : "NEW",
      });
      return entries;
    }, []).slice(0, MAX_ORDER_HISTORY);
  } catch {
    return [];
  }
};

/* Status presentation ------------------------------------------------------ */

export type OrderStatusTone = "info" | "progress" | "success" | "danger";

export const ORDER_STATUS_META: Record<PublicOrderStatus, { label: string; description: string; tone: OrderStatusTone }> = {
  NEW: { label: "Chờ xác nhận", description: "Hoa Nam đã nhận đơn và sẽ gọi xác nhận trong giờ làm việc.", tone: "info" },
  CONFIRMED: { label: "Đã xác nhận", description: "Đơn đã được xác nhận, kho sẽ soạn hàng theo ngày bạn chọn.", tone: "progress" },
  PREPARING: { label: "Đang soạn hàng", description: "Kho đang soạn hàng cho đơn của bạn.", tone: "progress" },
  SHIPPING: { label: "Đang giao hàng", description: "Đơn đang trên đường giao đến bạn. Vui lòng để ý điện thoại.", tone: "progress" },
  READY: { label: "Sẵn sàng nhận", description: "Hàng đã sẵn sàng tại điểm nhận. Mang mã đơn khi đến nhận.", tone: "progress" },
  DONE: { label: "Hoàn tất", description: "Đơn hàng đã hoàn tất. Cảm ơn bạn đã mua hàng tại Hoa Nam.", tone: "success" },
  CANCELLED: { label: "Đã hủy", description: "Đơn hàng đã được hủy.", tone: "danger" },
};

/** The happy-path steps shown in the timeline for each fulfilment method. */
export const getOrderSteps = (method: FulfillmentMethodCode): PublicOrderStatus[] =>
  ["NEW", "CONFIRMED", "PREPARING", method === "PICKUP" ? "READY" : "SHIPPING", "DONE"];

export const formatOrderDateTime = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" }).format(date);
};

export const CANCEL_REASON_LABELS: Record<OrderCancelReason, string> = {
  CHANGED_MIND: "Không còn nhu cầu",
  WRONG_ITEMS: "Đặt nhầm sản phẩm hoặc số lượng",
  WRONG_ADDRESS: "Sai thông tin nhận hàng",
  DELIVERY_TIME: "Thời gian nhận không phù hợp",
  OTHER: "Lý do khác",
};
