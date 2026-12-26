import { useEffect, useRef } from "react";

import { isOrderOpen } from "@/order/order-history";
import { useAppContext } from "@/state/app-context";
import { useOrderCart } from "@/state/order-context";

const MAX_REFRESH = 3;

/**
 * Đọc lại trạng thái các đơn đang xử lý khi mở danh sách đơn, để danh sách không nói khác trang chi tiết.
 * Chỉ tra được khi máy còn nhớ số điện thoại đặt hàng. Số đã lưu không phải của đơn nào thì bỏ qua đơn đó
 * và không thử lại; gặp lỗi khác thì dừng luôn: máy chủ đếm số lần tra sai.
 */
export const useFreshOrders = (): void => {
  const { api } = useAppContext();
  const cart = useOrderCart();
  const started = useRef(false);
  useEffect(() => {
    if (!cart || started.current) return;
    started.current = true;
    const { history, phoneFor, guessPhone, rejectGuess, rememberLookup } = cart;
    void (async () => {
      for (const { code } of history.filter((entry) => isOrderOpen(entry.last_status)).slice(0, MAX_REFRESH)) {
        const known = phoneFor(code);
        const phone = known ?? guessPhone(code);
        if (!phone) continue;
        const response = await api.lookupOrder({ code, phone }).catch(() => null);
        if (!known && response && !response.success && response.error_code === "ORDER_NOT_FOUND") { rejectGuess(code); continue; }
        if (!response?.success) return;
        rememberLookup(response.data, phone);
      }
    })();
  }, [api, cart]);
};
