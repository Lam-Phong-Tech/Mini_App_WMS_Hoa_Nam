import { useNavigate } from "@/motion/nav";

import { AppShell } from "@/components/app-shell";
import { SupportBody, SupportHead } from "@/components/support-hub";
import { SystemStatePanel } from "@/components/system-state-panel";
import { FoundationRouteKey, getFoundationRoute } from "@/routes";
import { useAppContext } from "@/state/app-context";
import { createLoadingState } from "@/state/system-state";
import { UiIcon } from "@/components/ui-icon";
import { useOrderCart } from "@/state/order-context";

interface FoundationScreenProps {
  routeKey: Extract<FoundationRouteKey, "contact" | "system-states">;
}

export const FoundationScreen = ({ routeKey }: FoundationScreenProps) => {
  const navigate = useNavigate();
  const ordering = useOrderCart() !== null;
  const route = getFoundationRoute(routeKey);
  const { phase, config, systemState, refresh } = useAppContext();

  const stageTitle = routeKey !== "contact" ? "Trạng thái hệ thống" : ordering ? "Hỗ trợ" : "Liên hệ";
  if (phase === "loading") {
    return (
      <AppShell route={route} title={stageTitle}>
        <SystemStatePanel state={createLoadingState()} />
      </AppShell>
    );
  }

  if (systemState) {
    return (
      <AppShell route={route} title={stageTitle}>
        <SystemStatePanel state={systemState} onRetry={() => void refresh()} />
      </AppShell>
    );
  }

  // Tab "Hỗ trợ" (bật đặt hàng) và tab "Liên hệ" (chưa bật) là cùng một trang: ba kênh, hỏi đáp, giờ làm việc.
  if (routeKey === "contact") {
    return (
      <AppShell route={route} head={<SupportHead config={config} />}>
        <SupportBody config={config} />
      </AppShell>
    );
  }

  // "/system": chỉ mở khi có người gửi đường dẫn này. Đang có sự cố thì phần trên đã báo; tới đây là mọi thứ vẫn chạy.
  return (
    <AppShell route={route} title={stageTitle} onBack={() => navigate("/home", { animate: false })}>
      <section className="hn-empty">
        <span className="hn-empty__icon"><UiIcon name="checkCircle" size={28} /></span>
        <h2>App đang hoạt&nbsp;động bình&nbsp;thường</h2>
        <p>Bạn có thể xem sản phẩm và gửi yêu cầu như mọi khi.</p>
        <button type="button" className="order-button" onClick={() => navigate("/home", { animate: false })}>Về trang chủ</button>
        <button type="button" className="hn-empty__link" onClick={() => void refresh()}>Kiểm tra lại</button>
      </section>
    </AppShell>
  );
};
