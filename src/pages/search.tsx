import { KeyboardEvent, useEffect, useMemo, useState } from "react";
import { useLocation } from "zmp-ui";
import { INPUT_LIMITS, limitTyping } from "@/validation/text-input";
import { useNavigate } from "@/motion/nav";

import {
  SEARCH_DEBOUNCE_MS,
  PROGRESSIVE_INITIAL_BATCH,
  PROGRESSIVE_BATCH_SIZE,
  createProductReturnPath,
  countActiveFilters,
  normalizeProductQuery,
  parseProductQuery,
  productQueryCacheKey,
  serializeProductQuery,
  visibleText,
} from "@/catalogue/catalogue-utils";
import {
  CatalogueFailure,
  CatalogueSkeleton,
  InfiniteLoadTrigger,
} from "@/components/catalogue/catalogue-feedback";
import { FilterSheet } from "@/components/catalogue/filter-sheet";
import { SearchResultList } from "@/components/catalogue/search-result-list";
import { AvailabilityFilter, AvailabilityFilterValue } from "@/components/catalogue/availability-filter";
import { FilterButton } from "@/components/catalogue/filter-button";
import { AppShell } from "@/components/app-shell";
import { SystemStatePanel } from "@/components/system-state-panel";
import { UiIcon } from "@/components/ui-icon";
import { addRecentSearch, readRecentSearches, writeRecentSearches } from "@/catalogue/recent-searches";
import { CategoryDto, isApiSuccess } from "@/types/public-api";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useProductResults } from "@/hooks/use-product-results";
import { useScrollRestoration } from "@/hooks/use-scroll-restoration";
import { getFoundationRoute } from "@/routes";
import { useAppContext } from "@/state/app-context";
import { createLoadingState } from "@/state/system-state";

const searchRoute = getFoundationRoute("search");

const SearchPage = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { api, home, phase, systemState, refresh, catalogueGeneration } = useAppContext();
  const initialQuery = useMemo(() => parseProductQuery(location.search), [location.search]);
  const [filters, setFilters] = useState(initialQuery);
  const [searchInput, setSearchInput] = useState(initialQuery.q ?? "");
  const [filterVisible, setFilterVisible] = useState(false);
  const [availability, setAvailability] = useState<AvailabilityFilterValue>("ALL");
  const [isComposing, setIsComposing] = useState(false);
  const { value: debouncedSearch, flush: flushSearch } = useDebouncedValue(searchInput, SEARCH_DEBOUNCE_MS, !isComposing);
  const query = useMemo(
    () => normalizeProductQuery({ ...filters, q: debouncedSearch }),
    [debouncedSearch, filters],
  );
  const hasSearch = Boolean(visibleText(debouncedSearch));
  const results = useProductResults(api, query, phase === "ready" && !systemState, PROGRESSIVE_INITIAL_BATCH, PROGRESSIVE_BATCH_SIZE, "search", catalogueGeneration);
  const scrollKey = `search:${productQueryCacheKey(query)}`;
  useScrollRestoration(scrollKey, results.kind === "success-data" || results.kind === "success-empty" || results.kind === "load-more-error");
  const returnPath = createProductReturnPath(
    "/search",
    serializeProductQuery({ ...filters, q: searchInput }),
  );

  useEffect(() => {
    setFilters(initialQuery);
    setSearchInput(initialQuery.q ?? "");
  }, [initialQuery]);

  useEffect(() => {
    const hasVisibleAvailability = availability === "ALL" || results.products.some((product) => product.availability === availability);
    const canLoadMore = results.renderedCount < results.loadedCount || results.hasMore;
    if (availability !== "ALL" && !hasVisibleAvailability && canLoadMore && results.kind === "success-data") {
      void results.loadMore();
    }
  }, [availability, results.hasMore, results.kind, results.loadedCount, results.loadMore, results.products, results.renderedCount]);

  // "Tìm gần đây": remember searches that found something.
  const [recentSearches, setRecentSearches] = useState<string[]>(readRecentSearches);
  useEffect(() => {
    if (!hasSearch || results.kind !== "success-data") return;
    setRecentSearches((current) => {
      const next = addRecentSearch(current, debouncedSearch);
      if (next !== current) writeRecentSearches(next);
      return next;
    });
  }, [debouncedSearch, hasSearch, results.kind]);
  // "Gợi ý": the categories with the most published products (real catalogue data).
  const [suggested, setSuggested] = useState<CategoryDto[]>([]);
  useEffect(() => {
    let active = true;
    void api.getCategories().then((response) => {
      if (!active || !isApiSuccess(response)) return;
      setSuggested([...response.data].filter((category) => (category.product_count ?? 1) > 0)
        .sort((a, b) => (b.product_count ?? 0) - (a.product_count ?? 0)).slice(0, 8));
    });
    return () => { active = false; };
  }, [api]);
  const runSearch = (term: string) => {
    setSearchInput(term);
    navigate(`/search${serializeProductQuery({ ...filters, q: term })}`, { replace: true, animate: false });
  };

  const handleSearchChange = (value: string) => setSearchInput(limitTyping(value, INPUT_LIMITS.search));
  const handleCompositionStart = () => setIsComposing(true);
  const handleCompositionEnd = () => setIsComposing(false);
  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && !isComposing) {
      event.preventDefault();
      flushSearch();
    }
  };
  const stage = {
    route: searchRoute,
    scrollKey,
    title: "Tìm kiếm",
    titleId: "search-screen-title",
    onBack: () => navigate("/home", { animate: false }),
    headExtra: <div className="stage-search stage-search--input" role="search">
      <UiIcon name="search" size={20} />
      <input
        type="search"
        aria-label="Tìm sản phẩm"
        value={searchInput}
        onChange={(event) => handleSearchChange(event.target.value)}
        onCompositionStart={handleCompositionStart}
        onCompositionEnd={handleCompositionEnd}
        onKeyDown={handleSearchKeyDown}
        placeholder="Tên máy hoặc model"
        enterKeyHint="search"
        autoComplete="off"
        maxLength={INPUT_LIMITS.search}
      />
      {searchInput ? <button type="button" aria-label="Xóa tìm kiếm" onClick={() => handleSearchChange("")}><UiIcon name="x" size={18} /></button> : null}
    </div>,
  };

  if (phase === "loading") {
    return <AppShell {...stage}><SystemStatePanel state={createLoadingState()} /></AppShell>;
  }
  if (systemState) {
    return <AppShell {...stage}><SystemStatePanel state={systemState} onRetry={() => void refresh()} /></AppShell>;
  }
  const hasProducts = results.products.length > 0;
  const visibleProducts = results.products.filter((product) =>
    availability === "ALL" || product.availability === availability,
  );
  const isLoadingAvailability = availability !== "ALL"
    && !visibleProducts.length
    && (results.renderedCount < results.loadedCount || results.hasMore);
  // Availability is client-side, but is still an applied search filter.  The
  // reference shows “(1)” when only Sẵn hàng or Đặt trước is active.
  const activeFilterCount = countActiveFilters(query) + Number(Boolean(query.domain)) + Number(availability !== "ALL");
  const queryPending = !isComposing && searchInput !== debouncedSearch;
  // Không có kết quả: nếu đang lọc thì gỡ lọc trước (giữ từ khóa), không thì xóa từ khóa.
  const hasFilters = activeFilterCount > 0;
  const clearFilters = () => {
    const next = normalizeProductQuery({ q: searchInput });
    setAvailability("ALL");
    setFilters(next);
    navigate(`/search${serializeProductQuery(next)}`, { replace: true, animate: false });
  };
  const hasMoreResults = results.renderedCount < results.loadedCount || results.hasMore;
  // The count beside the filter control describes the currently visible stock
  // state.  The approved Preorder example reads “2 sản phẩm”, not the total
  // number of unfiltered search matches.
  const displayedTotal = availability === "ALL"
    ? results.totalCount ?? visibleProducts.length
    : visibleProducts.length;

  return (
    <AppShell {...stage}>
      {!hasSearch && !searchInput.trim() && (recentSearches.length || suggested.length) ? <section className="search-discovery" aria-label="Gợi ý tìm kiếm">
        {recentSearches.length ? <div>
          <div className="search-discovery__head"><h2>Tìm gần đây</h2><button type="button" onClick={() => { writeRecentSearches([]); setRecentSearches([]); }}>Xóa</button></div>
          <ul>{recentSearches.map((term) => <li key={term}><button type="button" onClick={() => runSearch(term)}><UiIcon name="clock" size={15} />{term}</button></li>)}</ul>
        </div> : null}
        {suggested.length ? <div>
          <div className="search-discovery__head"><h2>Gợi ý danh mục</h2></div>
          <ul>{suggested.map((category) => <li key={category.code}><button type="button" onClick={() => navigate(`/products${serializeProductQuery({ domain: category.domain, category: category.code })}`, { animate: false })}><UiIcon name="search" size={15} />{category.display_name}</button></li>)}</ul>
        </div> : null}
      </section> : null}
      {queryPending || isComposing ? <p className="search-pending" role="status">Đang cập nhật kết quả tìm kiếm…</p> : null}
      <div className="catalogue-tools">
        <AvailabilityFilter value={availability} onChange={setAvailability} />
        <FilterButton count={activeFilterCount} onClick={() => setFilterVisible(true)} />
      </div>
      <output className="catalogue-count" aria-live="polite">{results.kind === "loading" ? "Đang tìm…" : hasSearch ? `${displayedTotal} sản phẩm phù hợp` : `${displayedTotal} sản phẩm`}</output>

      {results.kind === "loading" ? <CatalogueSkeleton /> : null}
      {!hasProducts && results.failure ? <CatalogueFailure failure={results.failure} onRetry={() => void results.reload()} /> : null}
      {hasSearch && results.kind === "success-empty" ? (
        <section className="search-none hn-empty" aria-live="polite">
          <span className="hn-empty__icon"><UiIcon name="searchX" size={28} /></span>
          <h2>Không tìm thấy “{visibleText(debouncedSearch)}”</h2>
          <p>{hasFilters ? "Thử bỏ bộ lọc, hoặc kiểm tra lại model, mã hàng." : "Kiểm tra lại model, mã hàng hoặc thử từ khóa ngắn hơn."}</p>
          {hasFilters
            ? <button type="button" onClick={clearFilters}>Bỏ bộ lọc</button>
            : <button type="button" onClick={() => runSearch("")}>Xóa từ khóa</button>}
          <button type="button" className="hn-empty__link" onClick={() => navigate("/products", { animate: false })}>Xem tất cả sản phẩm</button>
          {suggested.length ? <div className="search-none__suggest">
            <h3>Thử xem theo danh mục</h3>
            <ul>{suggested.slice(0, 6).map((category) => <li key={category.code}><button type="button" className="hn-empty__chip" onClick={() => navigate(`/products${serializeProductQuery({ domain: category.domain, category: category.code })}`, { animate: false })}>{category.display_name}</button></li>)}</ul>
          </div> : null}
        </section>
      ) : null}
      {hasProducts && visibleProducts.length ? <SearchResultList products={visibleProducts} returnPath={returnPath} /> : null}
      {hasProducts && !visibleProducts.length ? <p className="catalogue-filter-empty" role="status">{isLoadingAvailability ? "Đang tìm thêm sản phẩm theo trạng thái đã chọn…" : "Chưa có sản phẩm phù hợp với trạng thái hàng đã chọn."}</p> : null}
      {hasProducts ? <>
        <InfiniteLoadTrigger loading={results.kind === "loading-more"} failure={results.kind === "load-more-error" ? results.failure : null} hasMore={hasMoreResults} onLoadMore={results.loadMore} />
        {!hasMoreResults ? <p className="search-screen__progress">Đã hiển thị {visibleProducts.length} / {displayedTotal} sản phẩm</p> : null}
      </> : null}

      <FilterSheet
        api={api}
        visible={filterVisible}
        query={query}
        availability={availability}
        domains={home?.domains ?? []}
        productCount={visibleProducts.length}
        onClose={() => setFilterVisible(false)}
        onApply={(nextQuery, nextAvailability) => {
          setFilterVisible(false);
          setAvailability(nextAvailability);
          setFilters(nextQuery);
          setSearchInput(nextQuery.q ?? "");
          navigate(`/search${serializeProductQuery(nextQuery)}`, { replace: true, animate: false });
        }}
      />
    </AppShell>
  );
};

export default SearchPage;
