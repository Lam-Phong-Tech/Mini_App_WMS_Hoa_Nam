import { useNavigate } from "@/motion/nav";

import { AppShell } from "@/components/app-shell";
import { expectsOrdering } from "@/config/ordering";
import { RowSkeleton } from "@/components/catalogue/catalogue-feedback";
import { SupportBody, SupportHead } from "@/components/support-hub";
import { SystemStatePanel } from "@/components/system-state-panel";
import { FoundationRouteKey, getFoundationRoute } from "@/routes";
import { useAppContext } from "@/state/app-context";
import { UiIcon } from "@/components/ui-icon";
import { useOrderCart } from "@/state/order-context";

interface FoundationScreenProps {
  routeKey: Extract<FoundationRouteKey, "contact" | "system-states">;
}

export const FoundationScreen = ({ routeKey }: FoundationScreenProps) => {
  const navigate = useNavigate();
  const route = getFoundationRoute(routeKey);
  const { phase, config, systemState, refresh } = useAppContext();
  // Cấu hình chưa về: lấy theo lần mở trước, để tiêu đề không đổi từ "Liên hệ" sang "Hỗ trợ" trước mắt khách.
  const ordering = useOrderCart() !== null || (!config && expectsOrdering());
  const contact = routeKey === "contact";

  const stageTitle = !contact ? "Trạng thái hệ thống" : ordering ? "Hỗ trợ" : "Liên hệ";
  if (phase === "loading") {
    return (
      <AppShell route={route} title={stageTitle}>
        <RowSkeleton rows={4} />
      </AppShell>
    );
  }

  // Tab "Hỗ trợ" (bật đặt hàng) và tab "Liên hệ" (chưa bật) là cùng một trang: ba kênh, hỏi đáp, giờ làm việc.
  // Mất mạng, máy chủ lỗi hay bảo trì là lúc khách cần gọi nhất: trang này luôn hiện đủ, thiếu cấu hình thì dùng số dự phòng.
  if (contact) {
    return (
      <AppShell route={route} head={<SupportHead config={config} />} worksOffline>
        <SupportBody config={config} />
      </AppShell>
    );
  }

  if (systemState) {
    return (
      <AppShell route={route} title={stageTitle}>
        <SystemStatePanel state={systemState} onRetry={refresh} />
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
