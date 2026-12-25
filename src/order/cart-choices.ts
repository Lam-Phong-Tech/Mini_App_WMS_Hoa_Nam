import type { FulfillmentMethodCode } from "@/types/public-api";
import { typeVoucher } from "@/validation/text-input";

/**
 * Lựa chọn đi kèm giỏ hàng (mã giảm giá, cách nhận, điểm nhận). Hàng trong giỏ còn sau khi đóng app thì những lựa
 * chọn này cũng phải còn, nếu không khách đặt đơn mà không biết đã mất phần giảm giá. Không có gì về người mua ở đây:
 * họ tên, số điện thoại, địa chỉ chỉ lưu khi khách chọn "Lưu thông tin nhận hàng".
 */
export interface CartChoices {
  voucher_code: string;
  fulfillment_method: FulfillmentMethodCode;
  pickup_point_id: string;
}

export const CART_CHOICES_STORAGE_KEY = "hn-order-choices-v1";
/** Mã để lâu hơn thế thường đã hết hạn: bỏ đi, không để giỏ mở ra là báo mã không dùng được. */
const KEEP_MS = 7 * 86_400_000;

export const serializeCartChoices = (choices: CartChoices, now = Date.now()): string =>
  JSON.stringify({ version: 1, saved_at: now, ...choices });

export const parseCartChoices = (raw: string | null, now = Date.now()): Partial<CartChoices> => {
  if (!raw) return {};
  try {
    const value = JSON.parse(raw) as Partial<Record<keyof CartChoices | "version" | "saved_at", unknown>> | null;
    if (value?.version !== 1 || typeof value.saved_at !== "number" || !(now - value.saved_at < KEEP_MS)) return {};
    const voucher = typeof value.voucher_code === "string" ? typeVoucher(value.voucher_code) : "";
    const point = typeof value.pickup_point_id === "string" && value.pickup_point_id.length <= 100 ? value.pickup_point_id : "";
    return {
      ...(voucher ? { voucher_code: voucher } : {}),
      ...(value.fulfillment_method === "PICKUP" || value.fulfillment_method === "DELIVERY" ? { fulfillment_method: value.fulfillment_method } : {}),
      ...(point ? { pickup_point_id: point } : {}),
    };
  } catch { return {}; }
};
