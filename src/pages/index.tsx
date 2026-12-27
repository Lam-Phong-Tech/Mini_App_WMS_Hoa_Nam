import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "zmp-ui";
import { useNavigate, useReplaceSearch } from "@/motion/nav";
import { useRailMemory } from "@/motion/rail-memory";

import {
  getPublicProducts,
  getVisibleCategories,
  getVisibleHomeSections,
  PRODUCT_PAGE_LIMIT,
  serializeProductQuery,
} from "@/catalogue/catalogue-utils";
import { getRememberedScrollPosition } from "@/catalogue/catalogue-session";
import { parseAvailability, serializeCatalogueState } from "@/catalogue/catalogue-filter-utils";
import { HomeCatalogueDomain, needsHomeDomainCandidates, selectHomeCatalogue } from "@/catalogue/home-catalogue";
import { getHeroSlides, getVisibleHomeJobs } from "@/catalogue/home-stage";
import { MACHINE_IMAGES } from "@/catalogue/machine-images";
import { CatalogueSkeleton, EmptyCatalogue, RailSkeleton, StockEmpty } from "@/components/catalogue/catalogue-feedback";
import { AvailabilityFilter } from "@/components/catalogue/availability-filter";
import { GrowingProductGrid } from "@/components/catalogue/growing-product-grid";
import { ProductRail } from "@/components/catalogue/product-rail";
import { AppShell } from "@/components/app-shell";
import { BrandLogo, BrandMark } from "@/components/brand-logo";
import { useOrderCart } from "@/state/order-context";
import { PromotionStrip } from "@/components/promotion-strip";
import { HomeHero } from "@/components/home-hero-carousel";
import { SystemStatePanel } from "@/components/system-state-panel";
import { UiIcon, UiIconName } from "@/components/ui-icon";
import { HomeResume } from "@/components/home-resume";
import { HomeSearch } from "@/components/home-search";
import { HomeWaiting, JobsSkeleton } from "@/components/home-waiting";
import { usePullToRefresh } from "@/hooks/use-pull-to-refresh";
import { ProductResultsState, useProductResults } from "@/hooks/use-product-results";
import { getFoundationRoute } from "@/routes";
import { useAppContext } from "@/state/app-context";
import { CategoryDto, ProductCardDto, isApiSuccess } from "@/types/public-api";

const homeRoute = getFoundationRoute("home");

const HOME_BEST_SELLER_LIMIT = 8;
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
  const location = useLocation();
  const navigate = useNavigate();
  const replaceSearch = useReplaceSearch();
  const ordering = useOrderCart() !== null;
  const { api, phase, home, systemState, refresh, catalogueGeneration } = useAppContext();
  const pullToRefresh = usePullToRefresh(refresh);
  /** `null` = danh mục chưa về: giữ sẵn chỗ, không để phần bên dưới bị đẩy xuống lúc về. */
  const [apiCategories, setApiCategories] = useState<CategoryDto[] | null>(null);
  // Ghi trên đường dẫn như ở danh sách: xem một sản phẩm rồi quay lại thì bộ lọc còn nguyên.
  const catalogueAvailability = parseAvailability(location.search);
  const jobsRef = useRailMemory("Hôm nay bạn làm gì?");
  const linksRef = useRailMemory("Tiện ích của bạn");
  /** Quay lại giữa trang thì lưới phải đủ ngay để về đúng chỗ; đã dựng đủ một lần thì đổi bộ lọc cũng không dựng dần nữa. */
  const gridWhole = useRef(getRememberedScrollPosition(location.key) > 0);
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
      setApiCategories(null);
      return () => { isActive = false; };
    }

    void api.getCategories().then((response) => {
      if (isActive) setApiCategories((current) => isApiSuccess(response) ? getVisibleCategories(response.data) : current ?? []);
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
    return <HomeWaiting />;
  }

  if (systemState) {
    return (
      <AppShell route={homeRoute}>
        <div className="stage-sheet"><SystemStatePanel state={systemState} onRetry={refresh} /></div>
      </AppShell>
    );
  }

  const homeJobs = getVisibleHomeJobs([...(apiCategories ?? []), ...homeCategoryHighlights]);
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
  const heroSlides = getHeroSlides(getPublicProducts(featuredProducts)
    .filter((product) => product.availability === "IN_STOCK")
    .sort((first, second) => Number(Boolean(second.list_price)) - Number(Boolean(first.list_price))), HERO_PRODUCT_LIMIT);
  return (
    <AppShell route={homeRoute} onContentTouchStart={pullToRefresh.onTouchStart} topStrip={
      /* Kéo để làm mới: một dải riêng phía trên đầu trang mở ra theo tay kéo, đẩy cả đầu trang và banner xuống nên không đè lên gì. */
      <div ref={pullToRefresh.indicatorRef} className={`pull-refresh${pullToRefresh.pulling ? " is-refreshing" : ""}`} aria-hidden="true"><span className="pull-refresh__badge"><BrandMark decorative /></span></div>
    }>
      <HomeHero slides={heroSlides} loading={catalogueLoading} ordering={ordering} />
      {pullToRefresh.pulling ? <p className="order-visually-hidden" role="status">Đang tải lại…</p> : null}

      <div className="stage-sheet">
      <HomeSearch />
      {homeJobs.length ? (
        <section className="home-jobs" aria-labelledby="home-jobs-title">
          <div className="order-section-heading">
            <h2 id="home-jobs-title">Hôm nay bạn làm gì?</h2>
            <button type="button" className="stage-link" aria-label="Tất cả danh mục" onClick={() => navigate("/categories", { animate: false })}>Tất cả<UiIcon name="chevronRight" size={18} /></button>
          </div>
          <div ref={jobsRef} className="home-jobs__rail">
            {homeJobs.map(({ category, label, image, homeCategory, tall }) => (
              <button
                className={`home-job${tall ? " home-job--tall" : ""}`}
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
      ) : apiCategories ? null : <JobsSkeleton />}

      <HomeResume />

      {bestSellerLoading || bestSellers.length ? (
        <section className="home-best-section" aria-labelledby="best-products-title">
          <div className="order-section-heading">
            <h2 id="best-products-title">Sản phẩm bán chạy</h2>
            <button type="button" className="stage-link" aria-label="Tất cả sản phẩm bán chạy" onClick={() => navigate(`/products${serializeProductQuery({ sort: "best_selling" })}`, { animate: false })}>Tất cả<UiIcon name="chevronRight" size={18} /></button>
          </div>
          {bestSellerLoading ? <RailSkeleton /> : null}
          {bestSellers.length ? <ProductRail products={bestSellers} returnPath="/home" label="Sản phẩm bán chạy" /> : null}
        </section>
      ) : null}

      <PromotionStrip />

      <section ref={linksRef} className="chip-links chip-links--rail" aria-label="Tiện ích của bạn">
        {libraryLinks.map((link) => <button key={link.path} type="button" onClick={() => navigate(link.path, { animate: false })}><UiIcon name={link.icon} size={18} /><span>{link.label}</span></button>)}
      </section>

      <section className="home-catalogue-section" aria-labelledby="featured-products-title">
        <h2 id="featured-products-title">Tất cả sản phẩm</h2>
        <div className="home-catalogue-toolbar">
          <AvailabilityFilter value={catalogueAvailability} onChange={(stock) => replaceSearch(`/home${serializeCatalogueState({}, stock)}`)} />
          <p className="order-visually-hidden" role="status">{visibleFeaturedProducts.length ? `Đang hiện ${visibleFeaturedProducts.length} sản phẩm` : ""}</p>
        </div>
        {catalogueLoading && !visibleFeaturedProducts.length ? <CatalogueSkeleton /> : null}
        {visibleFeaturedProducts.length ? <GrowingProductGrid products={visibleFeaturedProducts} returnPath="/home" label="Tất cả sản phẩm" wholeRef={gridWhole} /> : null}
        {catalogueLoading && visibleFeaturedProducts.length ? <CatalogueSkeleton cards={2} /> : null}
        {catalogueAvailability !== "ALL" && !catalogueLoading && !catalogueFailure && !visibleFeaturedProducts.length
          ? <StockEmpty stock={catalogueAvailability} onClear={() => replaceSearch("/home")} /> : null}
        <div className="more-actions">
          {!catalogueLoading && catalogueFailure ? <>
            <p role="status">{visibleFeaturedProducts.length ? "Chưa tải đầy đủ sản phẩm. Vui lòng thử lại." : "Chưa tải được sản phẩm. Vui lòng thử lại."}</p>
            <button type="button" className="order-button order-button--secondary" onClick={continueCatalogueScan}>Thử lại</button>
          </> : null}
          <button type="button" className="order-button order-button--secondary" onClick={() => navigate(`/products${serializeCatalogueState({}, catalogueAvailability)}`, { animate: false })}>Xem tất cả sản phẩm</button>
        </div>
      </section>

      {apiCategories && !homeJobs.length && !featuredProducts.length && !catalogueLoading && !catalogueFailure && !cataloguePending ? <EmptyCatalogue onRetry={refresh} /> : null}
      <footer className="home-brand-foot">
        <BrandLogo decorative />
        <p>Dụng cụ cho mọi công việc</p>
      </footer>
      </div>
    </AppShell>
  );
};

export default HomePage;
