import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "zmp-ui";

import {
  getPublicProducts,
  getVisibleCategories,
  getVisibleHomeSections,
  PRODUCT_PAGE_LIMIT,
  serializeProductQuery,
} from "@/catalogue/catalogue-utils";
import { HomeCatalogueDomain, needsHomeDomainCandidates, selectHomeCatalogue } from "@/catalogue/home-catalogue";
import { DOMAIN_PRESENTATION, HOME_CATEGORY_SHORTCUTS } from "@/catalogue/category-presentation";
import { CatalogueSkeleton, EmptyCatalogue } from "@/components/catalogue/catalogue-feedback";
import { AvailabilityFilter, AvailabilityFilterValue } from "@/components/catalogue/availability-filter";
import { ProductGrid } from "@/components/catalogue/product-grid";
import { AppShell } from "@/components/app-shell";
import { useOrderCart } from "@/state/order-context";
import { PromotionStrip } from "@/components/promotion-strip";
import { HomeHeroCarousel } from "@/components/home-hero-carousel";
import { SystemStatePanel } from "@/components/system-state-panel";
import { UiIcon } from "@/components/ui-icon";
import { useLibraryProducts } from "@/hooks/use-library-products";
import { usePullToRefresh } from "@/hooks/use-pull-to-refresh";
import { ProductResultsState, useProductResults } from "@/hooks/use-product-results";
import { getFoundationRoute } from "@/routes";
import { useAppContext } from "@/state/app-context";
import { useProductLibrary } from "@/state/product-library-context";
import { CategoryDto, ProductCardDto, isApiSuccess } from "@/types/public-api";

const homeRoute = getFoundationRoute("home");

const HOME_CATEGORY_PREVIEW_LIMIT = 4;
const HOME_RECENT_PREVIEW_LIMIT = 4;
const HERO_PRODUCT_LIMIT = 3;
const HOME_SUGGESTION_LIMIT = 6;
// Two first pages plus at most four further pages per domain. Continue only
// with an explicit customer action if real stock candidates are still absent.
const HOME_CATALOGUE_SCAN_PAGE_BUDGET = 4;
// Bundled with the app: the hero must not depend on a third-party host.
// Resolved like the header logo so it also loads in Zalo Device mode.
const HERO_REFERENCE_DRILL_IMAGE = import.meta.env.DEV
  ? new URL("/hero-drill-720.webp", import.meta.url).href
  : `${import.meta.env.BASE_URL}hero-drill-720.webp`;

const isProductSectionItem = (
  item: CategoryDto | ProductCardDto,
): item is ProductCardDto => "product_id" in item;

const HomePage = () => {
  const navigate = useNavigate();
  const ordering = useOrderCart() !== null;
  const { api, phase, home, systemState, refresh, catalogueGeneration } = useAppContext();
  const { recentIds, reconcileMissing } = useProductLibrary();
  const pullToRefresh = usePullToRefresh(refresh);
  const [apiCategories, setApiCategories] = useState<CategoryDto[]>([]);
  const [catalogueAvailability, setCatalogueAvailability] = useState<AvailabilityFilterValue>("ALL");
  const [catalogueScanBudget, setCatalogueScanBudget] = useState(HOME_CATALOGUE_SCAN_PAGE_BUDGET);
  const catalogueScannedCursors = useRef<Record<HomeCatalogueDomain, Set<string>>>({
    POWER_TOOLS: new Set(),
    HAND_TOOLS: new Set(),
  });

  const sections = getVisibleHomeSections(home?.sections);
  const recentLibrary = useLibraryProducts(api, recentIds, reconcileMissing, catalogueGeneration);
  const catalogueEnabled = phase === "ready" && !systemState;
  const powerToolResults = useProductResults(
    api,
    { sort: "featured", domain: "POWER_TOOLS", limit: PRODUCT_PAGE_LIMIT },
    catalogueEnabled,
    PRODUCT_PAGE_LIMIT,
    PRODUCT_PAGE_LIMIT,
    "home",
    catalogueGeneration,
  );
  const handToolResults = useProductResults(
    api,
    { sort: "featured", domain: "HAND_TOOLS", limit: PRODUCT_PAGE_LIMIT },
    catalogueEnabled,
    PRODUCT_PAGE_LIMIT,
    PRODUCT_PAGE_LIMIT,
    "home",
    catalogueGeneration,
  );
  const homeCategoryHighlights = useMemo(() => sections.reduce<CategoryDto[]>((categories, section) => {
    if (section.kind !== "CATEGORY_HIGHLIGHTS") return categories;
    return categories.concat(getVisibleCategories(section.items.filter((item): item is CategoryDto => !isProductSectionItem(item))));
  }, []), [sections]);

  useEffect(() => {
    let isActive = true;
    if (phase !== "ready" || systemState) {
      setApiCategories([]);
      return () => { isActive = false; };
    }

    void api.getCategories().then((response) => {
      if (isActive && isApiSuccess(response)) {
        setApiCategories(getVisibleCategories(response.data));
      }
    });

    return () => { isActive = false; };
  }, [api, catalogueGeneration, phase, systemState]);

  useEffect(() => {
    const scanSource = (results: typeof powerToolResults, domain: HomeCatalogueDomain) => {
      const scanned = catalogueScannedCursors.current[domain];
      if (!catalogueEnabled || results.kind === "loading") scanned.clear();
      if (!catalogueEnabled
        || (results.kind !== "success-data" && results.kind !== "success-empty")
        || !results.hasMore
        || !results.nextCursor
        || !needsHomeDomainCandidates(results.loadedProducts, domain)
        || scanned.size >= catalogueScanBudget
        || scanned.has(results.nextCursor)) return;

      // The shared hook may first reveal records cached by another screen.
      // Count only actual cursor requests, not in-memory reveal operations.
      if (results.renderedCount >= results.loadedCount) scanned.add(results.nextCursor);
      void results.loadMore();
    };
    scanSource(powerToolResults, "POWER_TOOLS");
    scanSource(handToolResults, "HAND_TOOLS");
  }, [
    catalogueEnabled,
    catalogueScanBudget,
    handToolResults.kind,
    handToolResults.hasMore,
    handToolResults.loadMore,
    handToolResults.loadedCount,
    handToolResults.loadedProducts,
    handToolResults.renderedCount,
    handToolResults.nextCursor,
    powerToolResults.kind,
    powerToolResults.hasMore,
    powerToolResults.loadMore,
    powerToolResults.loadedCount,
    powerToolResults.loadedProducts,
    powerToolResults.renderedCount,
    powerToolResults.nextCursor,
  ]);

  if (phase === "loading") {
    return (
      <AppShell route={homeRoute} onContentTouchStart={pullToRefresh.onTouchStart} onContentTouchEnd={pullToRefresh.onTouchEnd}>
        <section className="hero-carousel home-hero is-loading" aria-busy="true" aria-label="Đang tải banner">
          <div className="hero-carousel__skeleton" />
        </section>
        <CatalogueSkeleton />
      </AppShell>
    );
  }

  if (systemState) {
    return (
      <AppShell route={homeRoute}>
        <SystemStatePanel state={systemState} onRetry={() => void refresh()} />
      </AppShell>
    );
  }

  const categoriesByCode = new Map(
    [...apiCategories, ...homeCategoryHighlights].map((category) => [category.code, category]),
  );
  const categoryHighlights = HOME_CATEGORY_SHORTCUTS.flatMap((shortcut) => {
    const category = shortcut.categoryCodes
      .map((code) => categoriesByCode.get(code))
      .find((candidate): candidate is CategoryDto => Boolean(candidate));
    return category ? [{ ...shortcut, category }] : [];
  });
  const featuredProducts = selectHomeCatalogue(powerToolResults.loadedProducts, handToolResults.loadedProducts);
  const visibleFeaturedProducts = featuredProducts.filter((product) =>
    catalogueAvailability === "ALL" || product.availability === catalogueAvailability,
  );
  const sourcePending = (results: ProductResultsState, domain: HomeCatalogueDomain) =>
    results.hasMore && Boolean(results.nextCursor) && needsHomeDomainCandidates(results.loadedProducts, domain);
  const sourceLoading = (results: ProductResultsState, domain: HomeCatalogueDomain) => {
    if (results.kind === "idle" || results.kind === "loading" || results.kind === "loading-more") return true;
    const scanned = catalogueScannedCursors.current[domain];
    return !results.failure && sourcePending(results, domain)
      && scanned.size < catalogueScanBudget && !scanned.has(results.nextCursor!);
  };
  const catalogueLoading = sourceLoading(powerToolResults, "POWER_TOOLS") || sourceLoading(handToolResults, "HAND_TOOLS");
  const cataloguePending = sourcePending(powerToolResults, "POWER_TOOLS") || sourcePending(handToolResults, "HAND_TOOLS");
  const catalogueFailure = Boolean(powerToolResults.failure || handToolResults.failure);
  const continueCatalogueScan = () => {
    setCatalogueScanBudget((current) => current + HOME_CATALOGUE_SCAN_PAGE_BUDGET);
    const retrySource = (results: typeof powerToolResults, domain: HomeCatalogueDomain) => {
      if (results.kind === "load-more-error") {
        if (results.nextCursor) catalogueScannedCursors.current[domain].delete(results.nextCursor);
        void results.loadMore();
      } else if (results.failure || (sourcePending(results, domain) && results.nextCursor
        && catalogueScannedCursors.current[domain].has(results.nextCursor))) {
        // A repeated cursor must not spin forever; retry the source explicitly.
        void results.reload();
      }
    };
    retrySource(powerToolResults, "POWER_TOOLS");
    retrySource(handToolResults, "HAND_TOOLS");
  };
  const recentProducts = getPublicProducts(recentLibrary.products).slice(0, HOME_RECENT_PREVIEW_LIMIT);
  // Banner trượt: tối đa 3 sản phẩm nổi bật đang có hàng, ưu tiên sản phẩm đang giảm giá.
  const heroProducts = getPublicProducts(featuredProducts)
    .filter((product) => product.availability === "IN_STOCK")
    .sort((first, second) => Number(Boolean(second.list_price)) - Number(Boolean(first.list_price)))
    .slice(0, HERO_PRODUCT_LIMIT);
  // Lần đầu vào (chưa xem sản phẩm nào): gợi ý sản phẩm thay cho khối trống.
  const showSuggestions = !recentLibrary.failure && recentLibrary.phase === "ready" && !recentProducts.length;
  const suggestedProducts = showSuggestions
    ? getPublicProducts(featuredProducts).filter((product) => !heroProducts.includes(product)).slice(0, HOME_SUGGESTION_LIMIT)
    : [];

  return (
    <AppShell route={homeRoute} onContentTouchStart={pullToRefresh.onTouchStart} onContentTouchEnd={pullToRefresh.onTouchEnd}>
      <HomeHeroCarousel products={heroProducts} ordering={ordering} heroImage={HERO_REFERENCE_DRILL_IMAGE} />

      {pullToRefresh.pulling ? <p className="pull-refresh-hint" aria-live="polite">Đang tải lại thông tin công khai…</p> : null}

      <PromotionStrip />

      <section aria-labelledby="domain-title" className="content-section">
        <div className="section-heading">
          <h2 id="domain-title">Bạn đang tìm dụng cụ nào?</h2>
        </div>
        <div className="domain-grid">
          {(home?.domains ?? []).map((domain) => (
            <button
              key={domain.code}
              className="domain-card"
              type="button"
              onClick={() => navigate(`/categories?domain=${domain.code}`, { animate: false })}
            >
              <span className="domain-icon"><UiIcon name={DOMAIN_PRESENTATION[domain.code].icon} size={27} /></span>
              <strong>{DOMAIN_PRESENTATION[domain.code].tabLabel}</strong>
              <span>{DOMAIN_PRESENTATION[domain.code].description}</span>
            </button>
          ))}
        </div>
      </section>

      {categoryHighlights.length ? (
        <section className="content-section home-category-section" aria-labelledby="main-category-title">
          <div className="section-heading home-section-heading">
            <h2 id="main-category-title">Danh mục chính</h2>
            <button type="button" onClick={() => navigate("/categories", { animate: false })}>Xem tất cả <UiIcon name="chevronRight" size={20} /></button>
          </div>
          <div className="home-category-strip">
            {categoryHighlights.slice(0, HOME_CATEGORY_PREVIEW_LIMIT).map(({ category, icon, label, homeCategory }) => (
              <button
                className="home-category-item"
                key={category.code}
                type="button"
                onClick={() => navigate(`/products${serializeProductQuery({
                  domain: category.domain,
                  category: category.code,
                  ...(homeCategory ? { home_category: homeCategory } : {}),
                })}`, { animate: false })}
              >
                <UiIcon name={icon} size={24} strokeWidth={2} />
                <span>{label}</span>
                <UiIcon className="home-category-arrow" name="chevronRight" size={16} strokeWidth={2} />
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <section className="home-library-links" aria-label="Sản phẩm của bạn">
        <button type="button" onClick={() => navigate("/recent", { animate: false })}><UiIcon name="clock" size={19} strokeWidth={2} />Sản phẩm đã xem</button>
        <button type="button" onClick={() => navigate("/saved", { animate: false })}><UiIcon name="heart" size={19} strokeWidth={2} />Sản phẩm đã lưu</button>
        <button type="button" onClick={() => navigate("/help", { animate: false })}><UiIcon name="bookOpen" size={19} strokeWidth={2} />Hướng dẫn & câu hỏi</button>
      </section>

      <section className={`content-section home-product-section home-recent-section${showSuggestions ? " is-suggestion" : ""}`} aria-labelledby="recent-products-title">
        <div className="section-heading home-section-heading">
          <h2 id="recent-products-title">{showSuggestions ? "Gợi ý cho bạn" : "Sản phẩm vừa xem"}</h2>
          {showSuggestions
            ? <button type="button" onClick={() => navigate("/products", { animate: false })}>Xem thêm <UiIcon name="chevronRight" size={20} /></button>
            : <button type="button" onClick={() => navigate("/recent", { animate: false })}>Xem tất cả <UiIcon name="chevronRight" size={20} /></button>}
        </div>
        {showSuggestions ? <p className="home-section-note"><UiIcon name="clock" size={14} />Sản phẩm bạn xem sẽ được lưu tại đây để mở lại nhanh.</p> : null}
        {recentLibrary.phase === "loading" ? <CatalogueSkeleton cards={2} /> : null}
        {recentLibrary.failure ? <p className="home-product-status" role="status">Chưa thể tải sản phẩm đã xem. Vui lòng thử lại sau.</p> : null}
        {showSuggestions && !suggestedProducts.length && catalogueLoading ? <CatalogueSkeleton cards={2} /> : null}
        {showSuggestions && suggestedProducts.length ? <ProductGrid products={suggestedProducts} returnPath="/home" label="Gợi ý cho bạn" loadedCount={suggestedProducts.length} /> : null}
        {recentProducts.length ? <ProductGrid products={recentProducts} returnPath="/home" label="Sản phẩm vừa xem" loadedCount={recentProducts.length} /> : null}
      </section>

      <section className="content-section home-product-section home-catalogue-section" aria-labelledby="featured-products-title">
        <div className="section-heading home-section-heading">
          <h2 id="featured-products-title">Sản phẩm trong danh mục</h2>
        </div>
        <div className="home-catalogue-toolbar">
          <AvailabilityFilter value={catalogueAvailability} onChange={setCatalogueAvailability} />
          {visibleFeaturedProducts.length ? <p className="home-product-count" aria-live="polite">{visibleFeaturedProducts.length} sản phẩm</p> : null}
        </div>
        {catalogueLoading && !visibleFeaturedProducts.length ? <CatalogueSkeleton cards={4} /> : null}
        {catalogueLoading && visibleFeaturedProducts.length ? <p className="home-product-status" role="status">Đang tải thêm sản phẩm theo trạng thái hàng…</p> : null}
        {visibleFeaturedProducts.length ? <>
          <ProductGrid products={visibleFeaturedProducts} returnPath="/home" label="Sản phẩm trong danh mục" loadedCount={visibleFeaturedProducts.length} />
          <p className="home-product-progress">Đã hiển thị {visibleFeaturedProducts.length}/{visibleFeaturedProducts.length} sản phẩm</p>
        </> : null}
        {!catalogueLoading && (catalogueFailure || cataloguePending) ? <>
          <p className="home-product-status" role="status">{catalogueFailure ? "Chưa tải đầy đủ sản phẩm. Vui lòng thử lại." : "Còn sản phẩm chưa kiểm tra trạng thái hàng."}</p>
          <button className="home-catalogue-link" type="button" onClick={continueCatalogueScan}>{catalogueFailure ? "Thử lại" : "Tiếp tục tải sản phẩm"} <UiIcon name="chevronRight" size={20} /></button>
        </> : null}
        {!catalogueLoading && !catalogueFailure && !cataloguePending && !visibleFeaturedProducts.length ? <p className="catalogue-filter-empty">Chưa có sản phẩm phù hợp với trạng thái hàng đã chọn.</p> : null}
        <button className="home-catalogue-link" type="button" onClick={() => navigate("/products", { animate: false })}>Xem toàn bộ danh mục <UiIcon name="chevronRight" size={20} /></button>
      </section>

      {!categoryHighlights.length && !featuredProducts.length && !catalogueLoading && !catalogueFailure && !cataloguePending ? <EmptyCatalogue onRetry={() => void refresh()} /> : null}
    </AppShell>
  );
};

export default HomePage;
