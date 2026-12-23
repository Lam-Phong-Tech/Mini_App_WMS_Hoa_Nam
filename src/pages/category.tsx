import { useMemo } from "react";
import { useLocation } from "zmp-ui";
import { useNavigate } from "@/motion/nav";
import { smoothScrollTo } from "@/motion/smooth-scroll";

import {
  getCanonicalDomains,
  parseProductQuery,
  serializeProductQuery,
  visibleText,
} from "@/catalogue/catalogue-utils";
import { DOMAIN_PRESENTATION } from "@/catalogue/category-presentation";
import { getCategoryIcon } from "@/catalogue/category-icons";
import { getCategoryImage } from "@/catalogue/home-stage";
import { CatalogueFailure, CatalogueSkeleton } from "@/components/catalogue/catalogue-feedback";
import { AppShell } from "@/components/app-shell";
import { SystemStatePanel } from "@/components/system-state-panel";
import { UiIcon } from "@/components/ui-icon";
import { useCatalogueCategories } from "@/hooks/use-catalogue-categories";
import { getFoundationRoute } from "@/routes";
import { useAppContext } from "@/state/app-context";
import { createLoadingState } from "@/state/system-state";

const categoryRoute = getFoundationRoute("categories");

const CategoryPage = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { api, home, phase, systemState, refresh } = useAppContext();
  const requestedDomain = useMemo(() => parseProductQuery(location.search).domain, [location.search]);
  const canonicalDomains = useMemo(() => getCanonicalDomains(home?.domains), [home?.domains]);
  const selectedDomain = canonicalDomains.some((domain) => domain.code === requestedDomain)
    ? requestedDomain
    : canonicalDomains[0]?.code;
  const categoryState = useCatalogueCategories(api, selectedDomain, Boolean(selectedDomain));

  const stage = {
    route: categoryRoute,
    title: "Danh mục",
    titleId: "category-browser-title",
    headExtra: <button className="stage-search" type="button" onClick={() => navigate("/search", { animate: false })}>
      <UiIcon name="search" size={20} /><span>Tìm tên máy hoặc model</span>
    </button>,
  };
  if (phase === "loading") {
    return <AppShell {...stage}><SystemStatePanel state={createLoadingState()} /></AppShell>;
  }
  if (systemState) {
    return <AppShell {...stage}><SystemStatePanel state={systemState} onRetry={() => void refresh()} /></AppShell>;
  }

  const otherDomains = canonicalDomains.filter((domain) => domain.code !== selectedDomain);
  const advice = selectedDomain === "ACCESSORIES" ? "phụ kiện phù hợp với dụng cụ" : "sản phẩm phù hợp với công việc";

  return (
    <AppShell {...stage}>
      <section className="stage-block" aria-labelledby="category-domain-title">
        <div className="stage-block__head">
          <h2 id="category-domain-title">{selectedDomain ? DOMAIN_PRESENTATION[selectedDomain].tabLabel : "Danh mục"}</h2>
          {selectedDomain ? <button type="button" className="stage-link" onClick={() => navigate(`/products${serializeProductQuery({ domain: selectedDomain })}`, { animate: false })}>Tất cả sản phẩm</button> : null}
        </div>
        {categoryState.kind === "loading" ? <CatalogueSkeleton /> : null}
        {categoryState.failure ? <CatalogueFailure failure={categoryState.failure} onRetry={categoryState.reload} /> : null}
        {categoryState.kind === "success-data" ? <ul className="category-tiles">
          {categoryState.categories.map((category) => {
            const image = getCategoryImage(category.code);
            return <li key={category.code}>
              <button type="button" onClick={() => navigate(`/products${serializeProductQuery({ domain: category.domain, category: category.code })}`, { animate: false })}>
                <span>{visibleText(category.display_name)}</span>
                {image ? <img src={image} alt="" loading="lazy" decoding="async" /> : <UiIcon name={getCategoryIcon(category.code)} size={44} strokeWidth={1.4} />}
              </button>
            </li>;
          })}
        </ul> : null}
        {categoryState.kind === "success-empty" ? <section className="hn-empty" aria-live="polite">
          <span className="hn-empty__icon"><UiIcon name="packageOpen" size={26} /></span>
          <h3>Chưa có danh mục để hiển thị</h3>
          <p>Liên hệ để được tư vấn {advice} của bạn.</p>
          <button type="button" onClick={() => navigate("/contact", { animate: false })}>Liên hệ tư vấn</button>
        </section> : null}
      </section>

      {otherDomains.length ? <section className="stage-block" aria-labelledby="category-other-title">
        <h2 id="category-other-title">Nhóm khác</h2>
        <ul className="stage-rows">
          {otherDomains.map((domain) => <li key={domain.code}>
            <button type="button" onClick={() => { navigate(`/categories?domain=${domain.code}`, { animate: false }); smoothScrollTo(0); }}>
              <span className="stage-rows__icon"><UiIcon name={DOMAIN_PRESENTATION[domain.code].icon} size={22} /></span>
              <span className="stage-rows__copy"><b>{DOMAIN_PRESENTATION[domain.code].tabLabel}</b><small>{DOMAIN_PRESENTATION[domain.code].description}</small></span>
              <UiIcon name="chevronRight" size={20} />
            </button>
          </li>)}
        </ul>
      </section> : null}
    </AppShell>
  );
};

export default CategoryPage;
