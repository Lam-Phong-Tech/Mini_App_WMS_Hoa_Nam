import { useEffect, useRef } from "react";

import { isOrderOpen } from "@/order/order-history";
import { useAppContext } from "@/state/app-context";
import { useOrderCart } from "@/state/order-context";

const MAX_REFRESH = 3;

/**
 * Đọc lại trạng thái các đơn đang xử lý khi mở danh sách đơn, để danh sách không nói khác trang chi tiết.
 * Chỉ tra được khi máy còn nhớ số điện thoại đặt hàng. Gặp lỗi thì dừng luôn: máy chủ đếm số lần tra sai.
 */
export const useFreshOrders = (): void => {
  const { api } = useAppContext();
  const cart = useOrderCart();
  const started = useRef(false);
  useEffect(() => {
    if (!cart || started.current) return;
    started.current = true;
    const { history, phoneFor, rememberLookup, savedRecipient } = cart;
    void (async () => {
      for (const { code } of history.filter((entry) => isOrderOpen(entry.last_status)).slice(0, MAX_REFRESH)) {
        const phone = phoneFor(code) ?? savedRecipient?.phone;
        if (!phone) continue;
        const response = await api.lookupOrder({ code, phone }).catch(() => null);
        if (!response?.success) return;
        rememberLookup(response.data, phone);
      }
    })();
  }, [api, cart]);
};
