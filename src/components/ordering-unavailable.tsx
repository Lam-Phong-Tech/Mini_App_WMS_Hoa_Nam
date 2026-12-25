import { AppShell } from "@/components/app-shell";
import { RowSkeleton } from "@/components/catalogue/catalogue-feedback";
import { SystemStatePanel } from "@/components/system-state-panel";
import { UiIcon, UiIconName } from "@/components/ui-icon";
import { useBack, useNavigate } from "@/motion/nav";
import { FoundationRoute } from "@/routes";
import { useAppContext } from "@/state/app-context";
import { createConfigMissingState } from "@/state/system-state";

/**
 * Giỏ hàng và Đơn hàng khi app chưa có phần đặt hàng. Ba chuyện khác nhau, không nói lẫn: đang mở app thì chờ,
 * chưa hỏi được máy chủ thì mời thử lại, cửa hàng thật sự chưa bật thì mời gửi yêu cầu tư vấn.
 */
export const OrderingUnavailable = ({ route, title, icon }: { route: FoundationRoute; title: string; icon: UiIconName }) => {
  const navigate = useNavigate();
  const goBack = useBack("/home");
  const { phase, config, systemState, refresh } = useAppContext();
  return <AppShell route={route} title={title} onBack={goBack}>
    {phase === "loading" ? <RowSkeleton rows={3} label="Đang mở" />
      : systemState || !config ? <SystemStatePanel state={systemState ?? createConfigMissingState()} onRetry={refresh} />
        : <section className="hn-empty" aria-labelledby="ordering-unavailable-title">
          <span className="hn-empty__icon"><UiIcon name={icon} size={34} /></span>
          <h2 id="ordering-unavailable-title">Đặt&nbsp;hàng trực&nbsp;tuyến chưa&nbsp;mở</h2>
          <p>Bạn vẫn có thể gửi yêu cầu tư vấn để Hoa&nbsp;Nam liên hệ báo giá và hỗ trợ đặt hàng.</p>
          <button type="button" className="order-button" onClick={() => navigate("/quote?source=contact", { animate: false })}>Gửi yêu cầu tư vấn</button>
          <button type="button" className="hn-empty__link" onClick={() => navigate("/products", { animate: false })}>Xem sản phẩm</button>
        </section>}
  </AppShell>;
};
