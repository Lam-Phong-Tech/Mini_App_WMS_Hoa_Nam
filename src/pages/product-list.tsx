import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "zmp-ui";
import { useBack, useNavigate, useReplaceSearch } from "@/motion/nav";

import {
  createProductReturnPath,
  normalizeProductQuery,
  parseProductQuery,
  PRODUCT_PAGE_LIMIT,
  visibleText,
} from "@/catalogue/catalogue-utils";
import { getActiveCatalogueFilterCount, getCatalogueCountCopy, getCategoryFilterLabel, getCategoryProductTotal, parseAvailability, serializeCatalogueState } from "@/catalogue/catalogue-filter-utils";
import { DOMAIN_PRESENTATION } from "@/catalogue/category-presentation";
import {
  getHomeCategoryCollection,
  getHomeCategoryTitle,
  isConcreteHomeCollection,
} from "@/catalogue/home-category-collection";
import {
  CatalogueFailure,
  CatalogueSkeleton,
  StockEmpty,
} from "@/components/catalogue/catalogue-feedback";
import { FilterSheet } from "@/components/catalogue/filter-sheet";
import { AvailabilityFilter, AvailabilityFilterValue } from "@/components/catalogue/availability-filter";
import { FilterButton } from "@/components/catalogue/filter-button";
import { ProductGrid } from "@/components/catalogue/product-grid";
import { AppShell } from "@/components/app-shell";
import { SystemStatePanel } from "@/components/system-state-panel";
import { UiIcon } from "@/components/ui-icon";
import { useProductResults } from "@/hooks/use-product-results";
import { useStockFilter } from "@/hooks/use-stock-filter";
import { useCatalogueCategories } from "@/hooks/use-catalogue-categories";
import { getFoundationRoute } from "@/routes";
import { useAppContext } from "@/state/app-context";
import type { ProductQuery } from "@/types/public-api";

const productsRoute = getFoundationRoute("products");
const getGroupTitle = (query: ProductQuery): string => query.domain
  ? DOMAIN_PRESENTATION[query.domain].tabLabel
  : query.sort === "best_selling" ? "Sản phẩm bán chạy" : "Tất cả sản phẩm";

export const ProductListPage = ({ openFilter = false }: { openFilter?: boolean }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const replaceSearch = useReplaceSearch();
  const goBack = useBack("/categories");
  const { api, home, phase, systemState, refresh, catalogueGeneration } = useAppContext();
  const [filterVisible, setFilterVisible] = useState(openFilter);
  const dataEnabled = phase === "ready" && !systemState;
  const query = useMemo(() => parseProductQuery(location.search), [location.search]);
  const availability = parseAvailability(location.search);
  const showList = (next: ProductQuery, stock: AvailabilityFilterValue = availability) => replaceSearch(`/products${serializeCatalogueState(next, stock)}`);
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

  /* Availability is a presentation filter because the public endpoint does
     not expose an availability query. */
  const { visible: visibleProducts, hasMore, loadMore, scanning } = useStockFilter(results, collectionProducts, availability, !isHomeConcreteCollection);

  useEffect(() => {
    if (openFilter) setFilterVisible(true);
  }, [openFilter]);

  const stage = { route: productsRoute, titleId: "catalogue-screen-title", onBack: goBack };
  // Chưa biết tên danh mục thì tạm ghi "Sản phẩm"; các nhóm khác có tên ngay từ đường dẫn.
  const earlyTitle = getHomeCategoryTitle(query) ?? (query.category ? "Sản phẩm" : getGroupTitle(query));
  if (phase === "loading") {
    return <AppShell {...stage} title={earlyTitle}><CatalogueSkeleton /></AppShell>;
  }
  if (systemState) {
    return <AppShell {...stage} title={earlyTitle}><SystemStatePanel state={systemState} onRetry={refresh} /></AppShell>;
  }

  const hasProducts = collectionProducts.length > 0;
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
  // Availability is a presentation filter, but it is still a selected filter
  // for the toolbar count.  It must add one here without becoming a duplicate
  // active-filter chip below the stock-state controls.
  const activeFilterCount = getActiveCatalogueFilterCount(query, availability)
    + Number((query.sort ?? "featured") !== "featured");
  const clearAppliedFilters = () => showList(normalizeProductQuery({ q: query.q, sort: "featured" }), "ALL");
  const categoryTitle = query.category
    ? getCategoryFilterLabel(query.category, categoryState.categories, results.loadedProducts)
    : null;
  const title = getHomeCategoryTitle(query) ?? categoryTitle ?? getGroupTitle(query);
  // Danh mục có thật nhưng chưa có hàng: không phải lỗi gõ sai, mời khách nhờ tìm thay vì bảo đổi từ khóa.
  const emptyCategory = Boolean(query.category) && !visibleText(query.q);
  // Không tìm, không lọc mà vẫn trống: lỗi không ở phía khách, đừng bảo khách bỏ bớt bộ lọc.
  const unfiltered = !visibleText(query.q) && !activeFilterCount;
  const nothingFound = !hasProducts && !hasMore && (results.kind === "success-empty" || results.kind === "success-data");

  return (
    <AppShell {...stage} title={title}>
      <section className={`catalogue-screen${isHomeConcreteCollection ? " catalogue-screen--home-category" : ""}`} aria-labelledby="catalogue-screen-title">
        <div className="catalogue-tools" aria-label="Điều khiển danh sách sản phẩm">
          <AvailabilityFilter value={availability} onChange={(stock) => showList(query, stock)} />
          <FilterButton count={activeFilterCount} onClick={() => setFilterVisible(true)} />
        </div>
        {/* Tiêu đề đã nói đang xem nhóm nào, nên ở đây chỉ cần số lượng và lối bỏ lọc. */}
        {(!hasProducts && (results.failure || nothingFound)) || (!visibleProducts.length && results.kind === "load-more-error") ? null : <div className="catalogue-status">
          <output className="catalogue-count" aria-live="polite">{results.kind === "loading" || scanning ? "Đang tải…" : countCopy.result}{visibleText(query.q) ? ` cho “${visibleText(query.q)}”` : ""}</output>
          {activeFilterCount ? <button type="button" className="catalogue-active-filters__clear" onClick={clearAppliedFilters}>Xóa bộ lọc</button> : null}
        </div>}
      </section>

      {results.kind === "loading" ? <CatalogueSkeleton /> : null}
      {!hasProducts && results.failure ? <CatalogueFailure failure={results.failure} onRetry={results.reload} /> : null}
      {nothingFound ? <section className="catalogue-empty-category hn-empty" aria-label="Danh mục chưa có sản phẩm">
        <span className="hn-empty__icon"><UiIcon name="searchX" size={28} /></span>
        {emptyCategory ? <>
          <h2>Danh mục này chưa có hàng trên app</h2>
          <p>Cho Hoa&nbsp;Nam biết bạn cần máy gì, nhân viên sẽ tìm giúp.</p>
          <button type="button" className="order-button" onClick={() => navigate("/contact", { animate: false })}>Nhờ Hoa Nam tìm giúp</button>
          <button type="button" className="hn-empty__link" onClick={clearAppliedFilters}>Xem tất cả sản phẩm</button>
        </> : unfiltered ? <>
          <h2>Chưa có sản&nbsp;phẩm trên app</h2>
          <p>Dữ liệu sản phẩm đang được cập nhật. Bạn cần máy gì, Hoa&nbsp;Nam tìm giúp.</p>
          <button type="button" className="order-button" onClick={() => navigate("/contact", { animate: false })}>Nhờ Hoa Nam tìm giúp</button>
          <button type="button" className="hn-empty__link" onClick={() => void results.reload()}>Thử lại</button>
        </> : <>
          <h2>Chưa tìm thấy sản phẩm phù hợp</h2>
          <p>{visibleText(query.q) ? "Thử từ khóa khác hoặc xóa bộ lọc để xem thêm sản phẩm." : "Bỏ bớt bộ lọc để xem thêm sản phẩm."}</p>
          {activeFilterCount ? <button type="button" className="order-button" onClick={clearAppliedFilters}>Xóa bộ lọc</button>
            : <button type="button" className="order-button" onClick={() => showList(normalizeProductQuery({}), "ALL")}>Xem tất cả sản phẩm</button>}
        </>}
      </section> : null}
      {hasProducts && visibleProducts.length ? <ProductGrid products={visibleProducts} loadedCount={visibleProducts.length} returnPath={returnPath} label="Danh sách sản phẩm" /> : null}
      {availability !== "ALL" && hasProducts && !visibleProducts.length
        ? scanning ? <CatalogueSkeleton /> : results.kind === "load-more-error" && results.failure ? <CatalogueFailure failure={results.failure} onRetry={loadMore} /> : <StockEmpty stock={availability} onClear={() => showList(query, "ALL")} /> : null}
      {visibleProducts.length ? (
        <footer className="catalogue-list-footer">
          <p aria-live="polite">{countCopy.progress}</p>
          {results.kind === "load-more-error" ? <p className="infinite-load__error" role="status">Không thể tải thêm. Nội dung đã hiển thị vẫn được giữ lại.</p> : null}
          {hasMore ? <button type="button" className="order-button order-button--secondary" disabled={results.kind === "loading-more"} aria-busy={results.kind === "loading-more"} onClick={() => void loadMore()}>
            {results.kind === "loading-more" ? "Đang tải thêm…" : results.kind === "load-more-error" ? "Thử lại" : "Xem thêm sản phẩm"}
          </button> : null}
          <button type="button" className="stage-link" onClick={() => navigate("/categories", { animate: false })}>Xem toàn bộ danh mục</button>
        </footer>
      ) : null}

      <FilterSheet
        api={api}
        visible={filterVisible}
        query={query}
        availability={availability}
        domains={home?.domains ?? []}
        productCount={totalCount ?? undefined}
        onClose={() => {
          setFilterVisible(false);
          if (openFilter) showList(query);
        }}
        onApply={(nextQuery, nextAvailability) => {
          setFilterVisible(false);
          showList(nextQuery, nextAvailability);
        }}
      />
    </AppShell>
  );
};

export default ProductListPage;
