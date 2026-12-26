import { useState } from "react";
import { useAppSnackbar } from "@/hooks/use-app-snackbar";

import { UiIcon } from "@/components/ui-icon";
import { useAppContext } from "@/state/app-context";
import { useOrderCart } from "@/state/order-context";
import { canUseZaloFeatures, createZaloShortcut, followZaloOa } from "@/services/zalo-features";

const OA_FOLLOWED_KEY = "hn-oa-followed-v1";
const readFollowed = () => { try { return window.localStorage.getItem(OA_FOLLOWED_KEY) === "1"; } catch { return false; } };
const writeFollowed = () => { try { window.localStorage.setItem(OA_FOLLOWED_KEY, "1"); } catch { /* shown again next time */ } };

/**
 * After an order: invite the customer to follow the Hoa Nam OA, the channel
 * order updates (ZNS/OA messages, see P9) reach them on. Hidden once followed,
 * and outside Zalo unless the DEV preview is on.
 */
export const FollowOaCard = () => {
  const { config, usingDevMock } = useAppContext();
  const cart = useOrderCart();
  const { openSnackbar } = useAppSnackbar();
  const [followed, setFollowed] = useState(readFollowed);
  const [pending, setPending] = useState(false);
  const oaId = config?.zalo_oa?.id ?? null;
  const native = canUseZaloFeatures() && Boolean(oaId);
  // Trong Zalo mà chưa khai báo OA thì không mời: bấm vào không có gì để mở.
  if (!cart || followed || (!native && (!usingDevMock || canUseZaloFeatures()))) return null;
  const follow = async () => {
    if (!native || !oaId) {
      openSnackbar({ text: "Chỉ quan tâm được khi mở app trong Zalo.", type: "default", icon: false, duration: 3500 });
      return;
    }
    setPending(true);
    const ok = await followZaloOa(oaId);
    setPending(false);
    if (ok) { writeFollowed(); setFollowed(true); }
    openSnackbar({ text: ok ? `Đã quan tâm Hoa\u00a0Nam. Bạn sẽ nhận cập nhật đơn qua Zalo.` : "Chưa quan tâm được. Vui lòng thử lại.", type: "default", icon: false, duration: 3500 });
  };
  return <section className="order-card zalo-engage" aria-labelledby="zalo-engage-title">
    <span className="zalo-engage__logo" aria-hidden="true">Zalo</span>
    <div>
      <h2 id="zalo-engage-title">Nhận cập nhật đơn hàng qua Zalo</h2>
      <p>Quan tâm Zalo OA Hoa&nbsp;Nam để được báo khi đơn được xác nhận, giao hàng và nhận ưu đãi dành cho khách quen.</p>
    </div>
    <button type="button" className="order-button" disabled={pending} aria-busy={pending} onClick={() => void follow()}>{pending ? "Đang xử lý…" : "Quan tâm trên Zalo"}</button>
  </section>;
};

/** Menu row: "Thêm Hoa Nam ra màn hình chính" (Android in Zalo). */
export const ShortcutMenuButton = ({ onDone }: { onDone: () => void }) => {
  const { usingDevMock } = useAppContext();
  const { openSnackbar } = useAppSnackbar();
  if (!canUseZaloFeatures() && !usingDevMock) return null;
  const add = async () => {
    const ok = canUseZaloFeatures() ? await createZaloShortcut() : false;
    onDone();
    openSnackbar({
      text: ok ? "Đã gửi yêu cầu tạo lối tắt. Làm theo hướng dẫn của Zalo để hoàn tất."
        : canUseZaloFeatures() ? "Thiết bị này chưa hỗ trợ tạo lối tắt." : "Chỉ tạo được lối tắt khi mở app trong Zalo.",
      type: "default", icon: false, duration: 3500,
    });
  };
  return <button type="button" onClick={() => void add()}>
    <UiIcon name="plus" size={22} /><span>Thêm ra màn hình chính</span><UiIcon name="chevronRight" size={20} />
  </button>;
};
