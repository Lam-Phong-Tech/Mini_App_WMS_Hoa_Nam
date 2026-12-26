import { ORDER_IDEMPOTENCY_KEY } from "@/services/order-service";

/**
 * Đơn đã gửi đi mà chưa có câu trả lời chắc chắn (mất mạng, tắt app giữa chừng). Giữ khóa chống trùng qua lần mở
 * app sau: đặt lại đúng đơn đó thì dùng lại khóa cũ, máy chủ trả về đơn đã có thay vì tạo thêm.
 * Chỉ lưu khóa, mã băm và mã hàng, không lưu tên, số điện thoại hay địa chỉ.
 */
export interface OpenOrder {
  key: string;
  hash: string;
  /** Thứ tự hàng đã gửi: cùng khóa thì nội dung gửi lại phải giống hệt. */
  items: string[];
  sent_at: number;
}

export const OPEN_ORDER_STORAGE_KEY = "hn-order-open-v1";
const KEEP_MS = 24 * 3_600_000;

/** Mã băm 53 bit (cyrb53): đủ để nhận ra đúng đơn cũ, không đọc ngược ra nội dung. */
export const hashOrder = (text: string): string => {
  let first = 0xdeadbeef;
  let second = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    first = Math.imul(first ^ code, 2654435761);
    second = Math.imul(second ^ code, 1597334677);
  }
  first = Math.imul(first ^ (first >>> 16), 2246822507) ^ Math.imul(second ^ (second >>> 13), 3266489909);
  second = Math.imul(second ^ (second >>> 16), 2246822507) ^ Math.imul(first ^ (first >>> 13), 3266489909);
  return (4294967296 * (2097151 & second) + (first >>> 0)).toString(36);
};

export const parseOpenOrder = (raw: string | null, now = Date.now()): OpenOrder | null => {
  if (!raw) return null;
  try {
    const { key, hash, items, sent_at } = (JSON.parse(raw) ?? {}) as Partial<Record<keyof OpenOrder, unknown>>;
    if (typeof key !== "string" || !ORDER_IDEMPOTENCY_KEY.test(key) || typeof hash !== "string" || !hash) return null;
    if (!Array.isArray(items) || !items.length || !items.every((item) => typeof item === "string")) return null;
    if (typeof sent_at !== "number" || sent_at > now || now - sent_at > KEEP_MS) return null;
    return { key, hash, items: items as string[], sent_at };
  } catch {
    return null;
  }
};

export const readOpenOrder = (): OpenOrder | null => {
  try { return typeof window === "undefined" ? null : parseOpenOrder(window.localStorage.getItem(OPEN_ORDER_STORAGE_KEY)); }
  catch { return null; }
};
export const writeOpenOrder = (order: OpenOrder | null): void => {
  try {
    if (typeof window === "undefined") return;
    if (order) window.localStorage.setItem(OPEN_ORDER_STORAGE_KEY, JSON.stringify(order));
    else window.localStorage.removeItem(OPEN_ORDER_STORAGE_KEY);
  } catch { /* bộ nhớ bị chặn: khóa vẫn còn trong lần mở app này */ }
};
