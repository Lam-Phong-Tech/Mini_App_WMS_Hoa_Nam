import { useMemo } from "react";
import { useLocation } from "zmp-ui";
import { useNavigate, useOpenSearch } from "@/motion/nav";

import {
  getCanonicalDomains,
  parseProductQuery,
} from "@/catalogue/catalogue-utils";
import { DOMAIN_PRESENTATION } from "@/catalogue/category-presentation";
import { CatalogueFailure } from "@/components/catalogue/catalogue-feedback";
import { CategoryBrowser } from "@/components/catalogue/category-browser";
import { AppShell } from "@/components/app-shell";
import { SegmentedTabs } from "@/components/segmented-tabs";
import { SystemStatePanel } from "@/components/system-state-panel";
import { UiIcon } from "@/components/ui-icon";
import { useCatalogueCategories } from "@/hooks/use-catalogue-categories";
import { getFoundationRoute } from "@/routes";
import { useAppContext } from "@/state/app-context";
import { SEARCH_PLACEHOLDER } from "@/validation/text-input";

const categoryRoute = getFoundationRoute("categories");

const CategoryPage = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const openSearch = useOpenSearch();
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
    headExtra: <button className="stage-search" type="button" onClick={openSearch}>
      <UiIcon name="search" size={20} /><span>{SEARCH_PLACEHOLDER}</span>
    </button>,
  };
  if (phase === "loading") {
    return <AppShell {...stage}><div className="category-stage-skeleton" aria-busy="true" aria-label="Đang tải danh mục" /></AppShell>;
  }
  if (systemState) {
    return <AppShell {...stage}><SystemStatePanel state={systemState} onRetry={refresh} /></AppShell>;
  }

  const advice = selectedDomain === "ACCESSORIES" ? "phụ kiện phù hợp với dụng cụ" : "sản phẩm phù hợp với công việc";

  return (
    <AppShell {...stage}>
      {canonicalDomains.length > 1 ? <SegmentedTabs label="Nhóm hàng" value={selectedDomain}
        items={canonicalDomains.map((domain) => ({ value: domain.code, label: DOMAIN_PRESENTATION[domain.code].tabLabel }))}
        onChange={(domain) => navigate(`/categories?domain=${domain}`, { animate: false, replace: true })} /> : null}
      {selectedDomain && categoryState.kind === "loading" ? <div className="category-stage-skeleton" aria-busy="true" aria-label="Đang tải danh mục" /> : null}
      {categoryState.failure ? <CatalogueFailure failure={categoryState.failure} onRetry={categoryState.reload} /> : null}
      {categoryState.kind === "success-data" && selectedDomain ? <CategoryBrowser key={selectedDomain} domain={selectedDomain} categories={categoryState.categories} /> : null}
      {!selectedDomain || categoryState.kind === "success-empty" ? <section className="hn-empty" aria-live="polite">
        <span className="hn-empty__icon"><UiIcon name="packageOpen" size={28} /></span>
        <h2>Chưa có danh mục để hiển thị</h2>
        <p>Liên hệ để được tư vấn {advice} của bạn.</p>
        <button type="button" className="order-button" onClick={() => navigate("/contact", { animate: false })}>Liên hệ tư vấn</button>
      </section> : null}
    </AppShell>
  );
};

export default CategoryPage;
