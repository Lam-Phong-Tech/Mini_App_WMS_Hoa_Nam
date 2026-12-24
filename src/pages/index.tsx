import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@/motion/nav";

import {
  getPublicProducts,
  getVisibleCategories,
  getVisibleHomeSections,
  PRODUCT_PAGE_LIMIT,
  serializeProductQuery,
} from "@/catalogue/catalogue-utils";
import { HomeCatalogueDomain, needsHomeDomainCandidates, selectHomeCatalogue } from "@/catalogue/home-catalogue";
import { getVisibleHomeJobs } from "@/catalogue/home-stage";
import { MACHINE_IMAGES } from "@/catalogue/machine-images";
import { CatalogueSkeleton, EmptyCatalogue } from "@/components/catalogue/catalogue-feedback";
import { AvailabilityFilter, AvailabilityFilterValue } from "@/components/catalogue/availability-filter";
import { ProductGrid } from "@/components/catalogue/product-grid";
import { ProductCarousel } from "@/components/catalogue/product-slide";
import { AppShell } from "@/components/app-shell";
import { BrandLogo, BrandMark } from "@/components/brand-logo";
import { useOrderCart } from "@/state/order-context";
import { PromotionStrip } from "@/components/promotion-strip";
import { HomeHeroCarousel } from "@/components/home-hero-carousel";
import { SystemStatePanel } from "@/components/system-state-panel";
import { UiIcon, UiIconName } from "@/components/ui-icon";
import { HomeResume } from "@/components/home-resume";
import { HomeSearch } from "@/components/home-search";
import { usePullToRefresh } from "@/hooks/use-pull-to-refresh";
import { ProductResultsState, useProductResults } from "@/hooks/use-product-results";
import { getFoundationRoute } from "@/routes";
import { useAppContext } from "@/state/app-context";
import { CategoryDto, ProductCardDto, isApiSuccess } from "@/types/public-api";

const homeRoute = getFoundationRoute("home");

const HOME_BEST_SELLER_LIMIT = 6;
const HERO_PRODUCT_LIMIT = 4;
// Two first pages plus at most four further pages per domain. Continue only
// with an explicit customer action if real stock candidates are still absent.
const HOME_CATALOGUE_SCAN_PAGE_BUDGET = 4;
/**
 * Nút menu nhường chỗ cho ô tìm ở trang chủ, nên các mục trong menu có lối vào ngay đây.
 * Đơn hàng chỉ có khi đã bật đặt hàng.
 */
const HOME_LIBRARY_LINKS: ReadonlyArray<{ label: string; path: string; icon: UiIconName; ordering?: boolean }> = [
  { label: "Đơn hàng", path: "/orders", icon: "package", ordering: true },
  { label: "Đã xem", path: "/recent", icon: "clock" },
  { label: "Đã lưu", path: "/saved", icon: "heart" },
  { label: "So sánh", path: "/compare", icon: "gitCompare" },
  { label: "Yêu cầu nhiều sản phẩm", path: "/selection", icon: "listPlus" },
  { label: "Yêu cầu đã gửi", path: "/requests", icon: "send" },
  { label: "Hướng dẫn", path: "/help", icon: "bookOpen" },
];

const isProductSectionItem = (
  item: CategoryDto | ProductCardDto,
): item is ProductCardDto => "product_id" in item;

const HomePage = () => {
  const navigate = useNavigate();
  const ordering = useOrderCart() !== null;
  const { api, phase, home, systemState, refresh, catalogueGeneration } = useAppContext();
  const pullToRefresh = usePullToRefresh(refresh);
  const [apiCategories, setApiCategories] = useState<CategoryDto[]>([]);
  const [catalogueAvailability, setCatalogueAvailability] = useState<AvailabilityFilterValue>("ALL");
  const [catalogueScanBudget, setCatalogueScanBudget] = useState(HOME_CATALOGUE_SCAN_PAGE_BUDGET);
  const catalogueScannedCursors = useRef<Record<HomeCatalogueDomain, Set<string>>>({
    POWER_TOOLS: new Set(),
    HAND_TOOLS: new Set(),
  });

  const sections = getVisibleHomeSections(home?.sections);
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
  // Sản phẩm bán chạy (P12 `sort=best_selling`). Lỗi hoặc rỗng thì ẩn khối.
  const bestSellerResults = useProductResults(
    api,
    { sort: "best_selling", limit: HOME_BEST_SELLER_LIMIT },
    catalogueEnabled,
    HOME_BEST_SELLER_LIMIT,
    HOME_BEST_SELLER_LIMIT,
    "home-best",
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
        <div className="stage-sheet"><CatalogueSkeleton /></div>
      </AppShell>
    );
  }

  if (systemState) {
    return (
      <AppShell route={homeRoute}>
        <div className="stage-sheet"><SystemStatePanel state={systemState} onRetry={() => void refresh()} /></div>
      </AppShell>
    );
  }

  const homeJobs = getVisibleHomeJobs([...apiCategories, ...homeCategoryHighlights]);
  const libraryLinks = HOME_LIBRARY_LINKS.filter((link) => ordering || !link.ordering);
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
  const bestSellers = getPublicProducts(bestSellerResults.loadedProducts).slice(0, HOME_BEST_SELLER_LIMIT);
  const bestSellerLoading = bestSellerResults.kind === "idle" || bestSellerResults.kind === "loading";
  // Banner trượt: tối đa 4 sản phẩm nổi bật đang có hàng, ưu tiên sản phẩm đang giảm giá.
  const heroProducts = getPublicProducts(featuredProducts)
    .filter((product) => product.availability === "IN_STOCK")
    .sort((first, second) => Number(Boolean(second.list_price)) - Number(Boolean(first.list_price)))
    .slice(0, HERO_PRODUCT_LIMIT);
  return (
    <AppShell route={homeRoute} onContentTouchStart={pullToRefresh.onTouchStart} onContentTouchEnd={pullToRefresh.onTouchEnd}>
      <HomeHeroCarousel products={heroProducts} ordering={ordering} />

      {/* Kéo để làm mới: huy hiệu logo bám theo tay kéo, đập nhịp trong lúc tải lại. */}
      <div ref={pullToRefresh.indicatorRef} className={`pull-refresh-badge${pullToRefresh.pulling ? " is-refreshing" : ""}`} aria-hidden="true"><BrandMark decorative /></div>
      {pullToRefresh.pulling ? <p className="order-visually-hidden" role="status">Đang tải lại…</p> : null}

      <div className="stage-sheet">
      <HomeSearch />
      {homeJobs.length ? (
        <section className="content-section home-jobs" aria-labelledby="home-jobs-title">
          <div className="section-heading home-section-heading">
            <h2 id="home-jobs-title">Hôm nay bạn làm gì?</h2>
            <button type="button" onClick={() => navigate("/categories", { animate: false })}>Tất cả <UiIcon name="chevronRight" size={20} /></button>
          </div>
          <div className="home-jobs__rail">
            {homeJobs.map(({ category, label, image, homeCategory }) => (
              <button
                className="home-job"
                key={category.code}
                type="button"
                onClick={() => navigate(`/products${serializeProductQuery({
                  domain: category.domain,
                  category: category.code,
                  ...(homeCategory ? { home_category: homeCategory } : {}),
                })}`, { animate: false })}
              >
                <span>{label}</span>
                <img src={MACHINE_IMAGES[image]} alt="" loading="lazy" decoding="async" draggable={false} />
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <HomeResume />

      {bestSellerLoading || bestSellers.length ? (
        <section className="content-section home-product-section home-recent-section home-best-section" aria-labelledby="best-products-title">
          <div className="section-heading home-section-heading">
            <h2 id="best-products-title">Sản phẩm bán chạy</h2>
            <button type="button" onClick={() => navigate(`/products${serializeProductQuery({ sort: "best_selling" })}`, { animate: false })}>Xem thêm <UiIcon name="chevronRight" size={20} /></button>
          </div>
          {bestSellerLoading ? <div className="product-slide-skeleton" aria-busy="true" aria-label="Đang tải sản phẩm bán chạy" /> : null}
          {bestSellers.length ? <ProductCarousel products={bestSellers} returnPath="/home" label="Sản phẩm bán chạy" /> : null}
        </section>
      ) : null}

      <PromotionStrip />

      <section className="home-library-links" aria-label="Tiện ích của bạn">
        {libraryLinks.map((link) => <button key={link.path} type="button" onClick={() => navigate(link.path, { animate: false })}><UiIcon name={link.icon} size={19} strokeWidth={2} />{link.label}</button>)}
      </section>

      <section className="content-section home-product-section home-catalogue-section" aria-labelledby="featured-products-title">
        <div className="section-heading home-section-heading">
          <h2 id="featured-products-title">Tất cả sản phẩm</h2>
        </div>
        <div className="home-catalogue-toolbar">
          <AvailabilityFilter value={catalogueAvailability} onChange={setCatalogueAvailability} />
          {visibleFeaturedProducts.length ? <p className="home-product-count" aria-live="polite">{visibleFeaturedProducts.length} sản phẩm</p> : null}
        </div>
        {catalogueLoading && !visibleFeaturedProducts.length ? <CatalogueSkeleton cards={4} /> : null}
        {catalogueLoading && visibleFeaturedProducts.length ? <p className="home-product-status" role="status">Đang tải thêm sản phẩm theo trạng thái hàng…</p> : null}
        {visibleFeaturedProducts.length ? <>
          <ProductGrid products={visibleFeaturedProducts} returnPath="/home" label="Tất cả sản phẩm" loadedCount={visibleFeaturedProducts.length} />
          <p className="home-product-progress">Đã hiển thị {visibleFeaturedProducts.length}/{visibleFeaturedProducts.length} sản phẩm</p>
        </> : null}
        {!catalogueLoading && (catalogueFailure || cataloguePending) ? <>
          <p className="home-product-status" role="status">{catalogueFailure ? "Chưa tải đầy đủ sản phẩm. Vui lòng thử lại." : "Còn sản phẩm chưa kiểm tra trạng thái hàng."}</p>
          <button className="home-catalogue-link" type="button" onClick={continueCatalogueScan}>{catalogueFailure ? "Thử lại" : "Tiếp tục tải sản phẩm"} <UiIcon name="chevronRight" size={20} /></button>
        </> : null}
        {!catalogueLoading && !catalogueFailure && !cataloguePending && !visibleFeaturedProducts.length ? <p className="catalogue-filter-empty">Chưa có sản phẩm phù hợp với trạng thái hàng đã chọn.</p> : null}
        <button className="home-catalogue-link" type="button" onClick={() => navigate("/products", { animate: false })}>Xem tất cả sản phẩm <UiIcon name="arrowRight" size={18} /></button>
      </section>

      {!homeJobs.length && !featuredProducts.length && !catalogueLoading && !catalogueFailure && !cataloguePending ? <EmptyCatalogue onRetry={() => void refresh()} /> : null}
      <footer className="home-brand-foot">
        <BrandLogo decorative />
        <p>Dụng cụ cho mọi công việc</p>
      </footer>
      </div>
    </AppShell>
  );
};

export default HomePage;
