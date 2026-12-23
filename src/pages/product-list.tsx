import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "zmp-ui";
import { useNavigate } from "@/motion/nav";

import {
  createProductReturnPath,
  normalizeProductQuery,
  parseProductQuery,
  PRODUCT_PAGE_LIMIT,
  productQueryCacheKey,
  serializeProductQuery,
  visibleText,
} from "@/catalogue/catalogue-utils";
import { getActiveCatalogueFilterCount, getCatalogueCountCopy, getCategoryFilterLabel, getCategoryProductTotal } from "@/catalogue/catalogue-filter-utils";
import { DOMAIN_PRESENTATION } from "@/catalogue/category-presentation";
import {
  getHomeCategoryCollection,
  getHomeCategoryTitle,
  isConcreteHomeCollection,
} from "@/catalogue/home-category-collection";
import {
  CatalogueFailure,
  CatalogueSkeleton,
} from "@/components/catalogue/catalogue-feedback";
import { FilterSheet } from "@/components/catalogue/filter-sheet";
import { AvailabilityFilter, AvailabilityFilterValue } from "@/components/catalogue/availability-filter";
import { ProductGrid } from "@/components/catalogue/product-grid";
import { AppShell } from "@/components/app-shell";
import { SystemStatePanel } from "@/components/system-state-panel";
import { UiIcon } from "@/components/ui-icon";
import { useProductResults } from "@/hooks/use-product-results";
import { useCatalogueCategories } from "@/hooks/use-catalogue-categories";
import { useScrollRestoration } from "@/hooks/use-scroll-restoration";
import { getFoundationRoute } from "@/routes";
import { useAppContext } from "@/state/app-context";
import { useOrderCart } from "@/state/order-context";
import { createLoadingState } from "@/state/system-state";

const productsRoute = getFoundationRoute("products");
const DOMAIN_TITLES = {
  POWER_TOOLS: DOMAIN_PRESENTATION.POWER_TOOLS.title,
  HAND_TOOLS: DOMAIN_PRESENTATION.HAND_TOOLS.title,
  ACCESSORIES: DOMAIN_PRESENTATION.ACCESSORIES.title,
} as const;

const DOMAIN_FILTER_LABELS = {
  POWER_TOOLS: DOMAIN_PRESENTATION.POWER_TOOLS.tabLabel,
  HAND_TOOLS: DOMAIN_PRESENTATION.HAND_TOOLS.tabLabel,
  ACCESSORIES: DOMAIN_PRESENTATION.ACCESSORIES.tabLabel,
} as const;

export const ProductListPage = ({ openFilter = false }: { openFilter?: boolean }) => {
  const ordering = useOrderCart() !== null;
  const location = useLocation();
  const navigate = useNavigate();
  const { api, home, phase, systemState, refresh, catalogueGeneration } = useAppContext();
  const [filterVisible, setFilterVisible] = useState(openFilter);
  const [availability, setAvailability] = useState<AvailabilityFilterValue>("ALL");
  const dataEnabled = phase === "ready" && !systemState;
  const query = useMemo(() => parseProductQuery(location.search), [location.search]);
  const isHomeConcreteCollection = isConcreteHomeCollection(query);
  // The approved Home entry contains six fixed public models.  Fetch the
  // category once so the presentation collection is complete before cards
  // are rendered; the route-only home_category key is intentionally omitted
  // by the public API adapter.
  const requestLimit = isHomeConcreteCollection ? 50 : PRODUCT_PAGE_LIMIT;
  const results = useProductResults(
    api,
    { ...query, limit: requestLimit },
    dataEnabled,
    requestLimit,
    PRODUCT_PAGE_LIMIT,
    isHomeConcreteCollection ? "home-concrete-collection" : "products",
    catalogueGeneration,
  );
  const collectionProducts = getHomeCategoryCollection(
    isHomeConcreteCollection ? results.loadedProducts : results.products,
    query,
  );
  const categoryState = useCatalogueCategories(api, query.domain, dataEnabled);
  const categoryRefresh = useRef({ generation: catalogueGeneration, enabled: dataEnabled });
  useEffect(() => {
    const previous = categoryRefresh.current;
    categoryRefresh.current = { generation: catalogueGeneration, enabled: dataEnabled };
    // Enabling already loads categories. A refresh while still enabled must
    // also revalidate public category totals, without issuing a double load.
    if (previous.enabled && dataEnabled && previous.generation !== catalogueGeneration) categoryState.reload();
  }, [catalogueGeneration, categoryState.reload, dataEnabled]);
  const returnPath = createProductReturnPath(location.pathname, location.search);
  const scrollKey = `products:${productQueryCacheKey(query)}`;
  useScrollRestoration(scrollKey, results.kind === "success-data" || results.kind === "success-empty" || results.kind === "load-more-error");

  /* Availability is a presentation filter because the public endpoint does
     not expose an availability query.  Continue the existing cursor flow
     until the selected state has a visible card instead of falsely rendering
     an empty PREORDER result when it falls on a later page. */
  useEffect(() => {
    const hasVisibleAvailability = availability === "ALL" || collectionProducts.some((product) => product.availability === availability);
    const canLoadMore = !isHomeConcreteCollection && (results.renderedCount < results.loadedCount || results.hasMore);
    if (availability !== "ALL" && !hasVisibleAvailability && canLoadMore
      && (results.kind === "success-data" || results.kind === "success-empty")) {
      void results.loadMore();
    }
  }, [availability, collectionProducts, isHomeConcreteCollection, results.hasMore, results.kind, results.loadedCount, results.loadMore, results.renderedCount]);

  useEffect(() => {
    if (openFilter) setFilterVisible(true);
  }, [openFilter]);

  if (phase === "loading") {
    return <AppShell route={productsRoute} scrollKey={scrollKey}><SystemStatePanel state={createLoadingState()} /></AppShell>;
  }
  if (systemState) {
    return <AppShell route={productsRoute} scrollKey={scrollKey}><SystemStatePanel state={systemState} onRetry={() => void refresh()} /></AppShell>;
  }

  const hasProducts = collectionProducts.length > 0;
  const visibleProducts = collectionProducts.filter((product) =>
    availability === "ALL" || product.availability === availability,
  );
  const hasMore = !isHomeConcreteCollection && (results.renderedCount < results.loadedCount || results.hasMore);
  const categoryTotal = categoryState.kind === "success-data" || categoryState.kind === "success-empty"
    ? getCategoryProductTotal(query, categoryState.categories) : null;
  const totalCount = isHomeConcreteCollection
    ? (availability === "ALL"
      ? collectionProducts.length
      : collectionProducts.filter((product) => product.availability === availability).length)
    : availability === "ALL"
      ? results.totalCount ?? categoryTotal
      : !results.hasMore ? results.loadedProducts.filter((product) => product.availability === availability).length : null;
  const countCopy = getCatalogueCountCopy(visibleProducts.length, totalCount, hasMore);
  const isLoadingAvailability = availability !== "ALL"
    && !visibleProducts.length
    && (results.renderedCount < results.loadedCount || results.hasMore);
  // Availability is a presentation filter, but it is still a selected filter
  // for the toolbar count.  It must add one here without becoming a duplicate
  // active-filter chip below the stock-state controls.
  const activeFilterCount = getActiveCatalogueFilterCount(query, availability)
    + Number((query.sort ?? "featured") !== "featured");
  const clearAppliedFilters = () => {
    setAvailability("ALL");
    navigate(`/products${serializeProductQuery(normalizeProductQuery({ q: query.q, sort: "featured" }))}`, { replace: true, animate: false });
  };
  const categoryTitle = query.category
    ? getCategoryFilterLabel(query.category, categoryState.categories, results.loadedProducts)
    : null;
  const title = getHomeCategoryTitle(query) ?? (categoryTitle
    ? categoryTitle
    : query.domain
      ? DOMAIN_TITLES[query.domain]
      : "Tất cả sản phẩm");

  return (
    <AppShell route={productsRoute} scrollKey={scrollKey}>
      <section className={`catalogue-screen${isHomeConcreteCollection ? " catalogue-screen--home-category" : ""}`} aria-labelledby="catalogue-screen-title">
        <button className="catalogue-screen__back" type="button" onClick={() => navigate("/categories", { animate: false })}>
          <UiIcon name="arrowLeft" size={19} /> Danh mục
        </button>
        <header className="catalogue-screen__title">
          <span>KHÁM PHÁ DANH MỤC</span>
          <h1 id="catalogue-screen-title">{title}</h1>
          <p>{ordering ? "Chọn sản phẩm để xem thông tin và thêm vào giỏ." : "Chọn sản phẩm để xem thông tin và gửi yêu cầu tư vấn."}</p>
        </header>
        <div className="catalogue-screen__toolbar" aria-label="Điều khiển danh sách sản phẩm">
          <button type="button" onClick={() => setFilterVisible(true)}>
            <UiIcon name="sliders" size={19} /> Bộ lọc & sắp xếp{activeFilterCount ? ` (${activeFilterCount})` : ""}
          </button>
          <output aria-live="polite">{results.kind === "loading" ? "Đang tải…" : countCopy.result}</output>
        </div>
        <AvailabilityFilter value={availability} onChange={setAvailability} />
        {query.domain || query.category || query.home_category ? (
          <div className="catalogue-active-filters" aria-label="Bộ lọc đang áp dụng">
            {query.domain ? <button type="button" onClick={() => navigate(`/products${serializeProductQuery({ ...query, domain: undefined, category: undefined, home_category: undefined })}`, { replace: true, animate: false })}>{DOMAIN_FILTER_LABELS[query.domain]} <UiIcon name="x" size={14} /></button> : null}
            {query.category ? <button type="button" onClick={() => navigate(`/products${serializeProductQuery({ ...query, category: undefined, home_category: undefined })}`, { replace: true, animate: false })}>{getHomeCategoryTitle(query) ?? getCategoryFilterLabel(query.category, categoryState.categories, results.loadedProducts)} <UiIcon name="x" size={14} /></button> : null}
            <button type="button" className="catalogue-active-filters__clear" onClick={clearAppliedFilters}>Xóa bộ lọc</button>
          </div>
        ) : null}
      </section>
      {visibleText(query.q) ? <p className="result-caption">Kết quả cho “{visibleText(query.q)}”</p> : null}

      {results.kind === "loading" ? <CatalogueSkeleton /> : null}
      {!hasProducts && results.failure ? <CatalogueFailure failure={results.failure} onRetry={() => void results.reload()} /> : null}
      {results.kind === "success-empty" && !hasMore ? <section className="catalogue-empty-category hn-empty" aria-label="Danh mục chưa có sản phẩm">
        <span className="hn-empty__icon"><UiIcon name="searchX" size={28} /></span>
        <h2>Chưa tìm thấy sản phẩm phù hợp</h2>
        <p>Thử từ khóa khác hoặc xóa bộ lọc để xem thêm sản phẩm.</p>
        <div>
          <button type="button" onClick={clearAppliedFilters}>Xem tất cả sản phẩm <UiIcon name="arrowRight" size={18} /></button>
        </div>
      </section> : null}
      {hasProducts && visibleProducts.length ? <ProductGrid products={visibleProducts} loadedCount={visibleProducts.length} returnPath={returnPath} label="Danh sách sản phẩm" /> : null}
      {hasProducts && !visibleProducts.length ? <p className="catalogue-filter-empty" role="status">{isLoadingAvailability ? "Đang tìm thêm sản phẩm theo trạng thái đã chọn…" : "Chưa có sản phẩm phù hợp với trạng thái hàng đã chọn."}</p> : null}
      {hasProducts || hasMore ? (
        <footer className="catalogue-list-footer">
          <p aria-live="polite">{countCopy.progress}</p>
          {results.kind === "load-more-error" ? <p className="infinite-load__error" role="status">Không thể tải thêm. Nội dung đã hiển thị vẫn được giữ lại.</p> : null}
          {hasMore ? <button type="button" className="catalogue-list-footer__more" disabled={results.kind === "loading-more"} onClick={() => void results.loadMore()}>
            {results.kind === "loading-more" ? "Đang tải thêm…" : results.kind === "load-more-error" ? "Thử tải lại" : "Xem thêm sản phẩm"}
            <UiIcon name="arrowRight" size={18} />
          </button> : null}
          <button type="button" onClick={() => navigate("/categories", { animate: false })}>
            Xem toàn bộ danh mục <UiIcon name="arrowRight" size={18} />
          </button>
        </footer>
      ) : null}

      <FilterSheet
        api={api}
        visible={filterVisible}
        query={query}
        availability={availability}
        domains={home?.domains ?? []}
        productCount={visibleProducts.length}
        onClose={() => {
          setFilterVisible(false);
          if (openFilter) navigate(`/products${serializeProductQuery(query)}`, { replace: true, animate: false });
        }}
        onApply={(nextQuery, nextAvailability) => {
          setFilterVisible(false);
          setAvailability(nextAvailability);
          navigate(`/products${serializeProductQuery(nextQuery)}`, { animate: false });
        }}
      />
    </AppShell>
  );
};

export default ProductListPage;
