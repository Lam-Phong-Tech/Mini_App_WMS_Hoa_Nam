import { useBack, useNavigate, useOpenSearch } from "@/motion/nav";

import { AppShell } from "@/components/app-shell";
import { UiIcon } from "@/components/ui-icon";
import { getFoundationRoute } from "@/routes";

/** Unknown links (old shares, typos) get a clear way back instead of a
 * misleading "no products" state. */
export const NotFoundPage = () => {
  const navigate = useNavigate();
  const goBack = useBack("/home");
  const openSearch = useOpenSearch();
  return <AppShell route={getFoundationRoute("system-states")} title="Không tìm thấy trang" titleId="not-found-title" onBack={goBack} worksOffline>
    <section className="hn-empty">
      <span className="hn-empty__icon"><UiIcon name="searchX" size={34} /></span>
      <p>Liên kết có thể đã cũ hoặc bị nhập sai. Bạn có thể quay về trang chủ hoặc tìm sản phẩm.</p>
      <button type="button" className="order-button" onClick={() => navigate("/home", { animate: false })}>Về trang chủ</button>
      <button type="button" className="hn-empty__link" onClick={openSearch}>Tìm sản phẩm</button>
    </section>
  </AppShell>;
};
