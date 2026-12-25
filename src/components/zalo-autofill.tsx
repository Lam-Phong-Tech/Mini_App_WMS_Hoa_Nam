import { useEffect, useState } from "react";

import { UiIcon } from "@/components/ui-icon";
import { DEV_ZALO_PHONE_TOKEN_PREFIX, DEV_ZALO_PROFILE } from "@/services/dev-mock-commerce";
import { canUseZaloFeatures, getZaloDisplayName, getZaloPhoneToken } from "@/services/zalo-features";
import { useAppContext } from "@/state/app-context";
import { useOrderCart } from "@/state/order-context";
import { isApiSuccess } from "@/types/public-api";

interface Contact { full_name: string; phone: string }

// Tự hỏi quyền Zalo chỉ một lần mỗi lần mở app: khách từ chối thì không hỏi lại.
let zaloAutoTried = false;
// Đã lấy đủ ở màn này (đặt trước) thì màn khác (nhận hàng) điền luôn. Chỉ giữ trong bộ nhớ.
let lastContact: Contact | null = null;

/**
 * "Điền nhanh từ Zalo": name from the Zalo profile and phone from a one-time
 * token the backend resolves (P8). Each needs the customer's consent in Zalo.
 * The DEV preview has no Zalo bridge, so it uses a sample profile.
 */
export const ZaloAutofill = ({ onFill, needsFill, current }: {
  onFill: (values: Partial<Contact>, onlyEmpty: boolean) => void;
  needsFill: boolean;
  /** Giá trị đang có trong hai ô: dòng "Đã điền…" chỉ còn đúng khi khách chưa sửa lại. */
  current: Contact;
}) => {
  const cart = useOrderCart();
  const { api } = useAppContext();
  const [state, setState] = useState<"idle" | "pending" | "done" | "partial" | "failed">("idle");
  const [filled, setFilled] = useState<Contact | null>(null);
  const available = Boolean(cart && (cart.mockMode || canUseZaloFeatures()));
  /** `quiet`: app tự thử lúc mở form. Không lấy được thì để nguyên nút, khách chưa bấm gì thì không có gì để báo. */
  const fill = async (onlyEmpty: boolean, quiet = false) => {
    if (!cart) return;
    setState("pending");
    const name = cart.mockMode ? DEV_ZALO_PROFILE.name : await getZaloDisplayName();
    const token = cart.mockMode ? `${DEV_ZALO_PHONE_TOKEN_PREFIX}${Date.now()}` : await getZaloPhoneToken();
    const phoneResponse = token ? await api.resolveZaloPhone(token) : null;
    const phone = phoneResponse && isApiSuccess(phoneResponse) ? phoneResponse.data.phone : null;
    onFill({ ...(name ? { full_name: name } : {}), ...(phone ? { phone } : {}) }, onlyEmpty);
    const contact = name && phone ? { full_name: name, phone } : null;
    if (contact) lastContact = contact;
    setFilled(contact);
    setState(contact ? "done" : quiet ? "idle" : name || phone ? "partial" : "failed");
  };
  // Mặc định tự điền ngay khi mở form (Zalo tự hỏi quyền), khách không phải bấm.
  useEffect(() => {
    if (!available || !needsFill) return;
    if (lastContact) { onFill(lastContact, true); setFilled(lastContact); setState("done"); return; }
    if (zaloAutoTried) return;
    zaloAutoTried = true;
    void fill(true, true);
  }, [available]);
  if (!available) return null;
  if (state === "pending") return <div className="order-zalo-fill is-pending" role="status" aria-live="polite">
    <span className="order-zalo-fill__logo" aria-hidden="true">Zalo</span>
    <span><b>Đang lấy thông tin từ Zalo…</b><small>Họ tên và số điện thoại của bạn</small></span>
    <span className="hn-spinner" aria-hidden="true" />
  </div>;
  if (state === "done") {
    // Khách đã xóa/sửa hai ô thì không khẳng định "Đã điền" nữa.
    const untouched = filled !== null && current.full_name === filled.full_name && current.phone === filled.phone;
    return untouched
      ? <p className="order-zalo-fill__done" role="status"><UiIcon name="check" size={18} /><span>Đã điền sẵn từ Zalo</span></p>
      : <p className="order-zalo-fill__done order-zalo-fill__done--again"><button type="button" className="stage-link" onClick={() => void fill(false)}>Điền lại từ Zalo</button></p>;
  }
  // Khách đã có đủ tên và số (tự gõ hoặc còn nhớ từ trước) thì không mời điền nữa.
  if (state === "idle" && !needsFill) return null;
  return <div className="order-zalo-fill">
    <button type="button" onClick={() => void fill(false)}>
      <span className="order-zalo-fill__logo" aria-hidden="true">Zalo</span>
      <span><b>Điền nhanh từ Zalo</b><small>Họ tên và số điện thoại Zalo của bạn</small></span>
    </button>
    {state === "partial" ? <p role="status">Chỉ lấy được một phần thông tin. Vui lòng nhập phần còn thiếu.</p> : null}
    {state === "failed" ? <p role="status">Chưa lấy được thông tin từ Zalo. Vui lòng nhập tay.</p> : null}
  </div>;
};
