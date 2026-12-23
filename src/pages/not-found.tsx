import { useNavigate } from "@/motion/nav";

import { AppShell } from "@/components/app-shell";
import { UiIcon } from "@/components/ui-icon";
import { getFoundationRoute } from "@/routes";

/** Unknown links (old shares, typos) get a clear way back instead of a
 * misleading "no products" state. */
export const NotFoundPage = () => {
  const navigate = useNavigate();
  return <AppShell route={getFoundationRoute("system-states")} title="Không tìm thấy trang" titleId="not-found-title" onBack={() => navigate("/home", { animate: false })}>
    <section className="order-screen" aria-labelledby="not-found-title">
      <section className="order-empty hn-empty">
        <span className="hn-empty__icon"><UiIcon name="searchX" size={34} /></span>
        <p>Liên kết có thể đã cũ hoặc bị nhập sai. Bạn có thể quay về trang chủ hoặc tìm sản phẩm.</p>
        <button type="button" className="order-button" onClick={() => navigate("/home", { animate: false })}>Về trang chủ <UiIcon name="arrowRight" size={20} /></button>
        <button type="button" className="order-empty__link" onClick={() => navigate("/search", { animate: false })}>Tìm sản phẩm</button>
      </section>
    </section>
  </AppShell>;
};
