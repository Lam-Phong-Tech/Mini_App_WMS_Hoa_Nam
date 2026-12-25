import { KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "zmp-ui";
import { INPUT_LIMITS, limitTyping, SEARCH_PLACEHOLDER } from "@/validation/text-input";
import { isReturningFromBack, useBack, useNavigate, useReplaceSearch } from "@/motion/nav";

import {
  SEARCH_DEBOUNCE_MS,
  PROGRESSIVE_INITIAL_BATCH,
  PROGRESSIVE_BATCH_SIZE,
  countActiveFilters,
  normalizeProductQuery,
  parseProductQuery,
  serializeProductQuery,
  visibleText,
} from "@/catalogue/catalogue-utils";
import {
  CatalogueFailure,
  InfiniteLoadTrigger,
  ResultSkeleton,
  StockEmpty,
} from "@/components/catalogue/catalogue-feedback";
import { parseAvailability, serializeCatalogueState } from "@/catalogue/catalogue-filter-utils";
import { FilterSheet } from "@/components/catalogue/filter-sheet";
import { SearchResultList } from "@/components/catalogue/search-result-list";
import { AvailabilityFilter, AvailabilityFilterValue } from "@/components/catalogue/availability-filter";
import { FilterButton } from "@/components/catalogue/filter-button";
import { AppShell } from "@/components/app-shell";
import { ScanButton } from "@/components/scan-button";
import { SystemStatePanel } from "@/components/system-state-panel";
import { UiIcon } from "@/components/ui-icon";
import { addRecentSearch, readRecentSearches, writeRecentSearches } from "@/catalogue/recent-searches";
import { CategoryDto, isApiSuccess } from "@/types/public-api";
import { useAppSnackbar } from "@/hooks/use-app-snackbar";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useProductResults } from "@/hooks/use-product-results";
import { getFoundationRoute } from "@/routes";
import { useAppContext } from "@/state/app-context";
import { createLoadingState } from "@/state/system-state";

const searchRoute = getFoundationRoute("search");

/** Khách dừng gõ và có kết quả chừng này thì từ khóa mới đáng nhớ, không lưu từng đoạn đang gõ dở. */
const REMEMBER_AFTER_MS = 1200;

const SearchPage = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const replaceSearch = useReplaceSearch();
  const goBack = useBack("/home");
  const { openSnackbar } = useAppSnackbar();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const { api, home, phase, systemState, refresh, catalogueGeneration } = useAppContext();
  const initialQuery = useMemo(() => parseProductQuery(location.search), [location.search]);
  const [filters, setFilters] = useState(initialQuery);
  const [searchInput, setSearchInput] = useState(initialQuery.q ?? "");
  const [filterVisible, setFilterVisible] = useState(false);
  const [availability, setAvailability] = useState<AvailabilityFilterValue>(() => parseAvailability(location.search));
  const [isComposing, setIsComposing] = useState(false);
  const { value: debouncedSearch, flush: flushSearch } = useDebouncedValue(searchInput, SEARCH_DEBOUNCE_MS, !isComposing);
  const query = useMemo(
    () => normalizeProductQuery({ ...filters, q: debouncedSearch }),
    [debouncedSearch, filters],
  );
  const hasSearch = Boolean(visibleText(debouncedSearch));
  const results = useProductResults(api, query, phase === "ready" && !systemState, PROGRESSIVE_INITIAL_BATCH, PROGRESSIVE_BATCH_SIZE, "search", catalogueGeneration);
  // Đang tìm từ khóa mới thì giữ kết quả cũ, làm mờ: không chớp khung chờ sau mỗi lần dừng gõ.
  const searching = results.kind === "idle" || results.kind === "loading";
  const settled = useRef<typeof results | null>(null);
  if (!searching) settled.current = results;
  const held = searching && settled.current?.products.length ? settled.current : null;
  const shown = held ?? results;

  // Vừa chạm ô tìm hoặc kính lúp là để gõ. Quay lại từ một sản phẩm thì khách đang xem kết quả, không bật bàn phím.
  useEffect(() => {
    if ((location.state as { focus?: boolean } | null)?.focus && !searchInput && !isReturningFromBack()) inputRef.current?.focus({ preventScroll: true });
  }, []);

  // Đường dẫn luôn khớp với thứ đang hiện, để xem một sản phẩm rồi bấm Back thì từ khóa và bộ lọc còn nguyên.
  const path = `/search${serializeCatalogueState(query, availability)}`;
  const shownPath = useRef(path);
  useEffect(() => {
    if (path === shownPath.current) return;
    shownPath.current = path;
    replaceSearch(path);
  }, [path, replaceSearch]);
  useEffect(() => {
    // Đường dẫn đổi do chính màn này thì ô tìm đang đúng, không ghi đè chữ khách đang gõ.
    if (`/search${serializeCatalogueState(initialQuery, parseAvailability(location.search))}` === shownPath.current) return;
    setFilters(initialQuery);
    setSearchInput(initialQuery.q ?? "");
    setAvailability(parseAvailability(location.search));
  }, [initialQuery, location.search]);

  useEffect(() => {
    const hasVisibleAvailability = availability === "ALL" || results.products.some((product) => product.availability === availability);
    const canLoadMore = results.renderedCount < results.loadedCount || results.hasMore;
    if (availability !== "ALL" && !hasVisibleAvailability && canLoadMore && results.kind === "success-data") {
      void results.loadMore();
    }
  }, [availability, results.hasMore, results.kind, results.loadedCount, results.loadMore, results.products, results.renderedCount]);

  // "Tìm gần đây": remember searches that found something.
  const [recentSearches, setRecentSearches] = useState<string[]>(readRecentSearches);
  const lastSaved = useRef("");
  useEffect(() => {
    if (!hasSearch || results.kind !== "success-data") return undefined;
    const timer = window.setTimeout(() => {
      const term = debouncedSearch.trim();
      setRecentSearches((current) => {
        // "kho" rồi gõ tiếp thành "khoan": chỉ giữ từ khóa đầy đủ.
        const draft = lastSaved.current && term.toLocaleLowerCase("vi").startsWith(lastSaved.current.toLocaleLowerCase("vi")) ? lastSaved.current : null;
        const next = addRecentSearch(draft ? current.filter((item) => item !== draft) : current, term);
        lastSaved.current = next[0] ?? "";
        writeRecentSearches(next);
        return next;
      });
    }, REMEMBER_AFTER_MS);
    return () => window.clearTimeout(timer);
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
  const openCategory = (category: CategoryDto) => navigate(`/products${serializeProductQuery({ domain: category.domain, category: category.code })}`, { animate: false });

  const handleSearchChange = (value: string) => setSearchInput(limitTyping(value, INPUT_LIMITS.search));
  const handleCompositionStart = () => setIsComposing(true);
  const handleCompositionEnd = () => setIsComposing(false);
  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && !isComposing) {
      event.preventDefault();
      flushSearch();
      // Cất bàn phím để khách thấy kết quả.
      event.currentTarget.blur();
    }
  };
  /** Xóa từ khóa là để gõ từ khóa khác, nên con trỏ ở lại trong ô. */
  const clearSearch = () => {
    setSearchInput("");
    inputRef.current?.focus();
  };
  const clearRecent = () => {
    const kept = recentSearches;
    const show = (terms: string[]) => { writeRecentSearches(terms); setRecentSearches(terms); };
    show([]);
    lastSaved.current = "";
    openSnackbar({ text: "Đã xóa lịch sử tìm kiếm", type: "default", icon: false, duration: 5000, action: { text: "Hoàn tác", close: true, onClick: () => show(kept) } });
  };
  const stage = {
    route: searchRoute,
    title: "Tìm kiếm",
    titleId: "search-screen-title",
    onBack: goBack,
    headExtra: <div className="stage-search stage-search--input" role="search">
      <UiIcon name="search" size={20} />
      <input
        ref={inputRef}
        type="search"
        aria-label="Tìm sản phẩm"
        value={searchInput}
        onChange={(event) => handleSearchChange(event.target.value)}
        onCompositionStart={handleCompositionStart}
        onCompositionEnd={handleCompositionEnd}
        onKeyDown={handleSearchKeyDown}
        placeholder={SEARCH_PLACEHOLDER}
        enterKeyHint="search"
        autoComplete="off"
        maxLength={INPUT_LIMITS.search}
      />
      {searchInput
        ? <button type="button" aria-label="Xóa tìm kiếm" onPointerDown={(event) => event.preventDefault()} onClick={clearSearch}><UiIcon name="x" size={18} /></button>
        : <ScanButton />}
    </div>,
  };

  if (phase === "loading") {
    return <AppShell {...stage}><SystemStatePanel state={createLoadingState()} /></AppShell>;
  }
  if (systemState) {
    return <AppShell {...stage}><SystemStatePanel state={systemState} onRetry={() => void refresh()} /></AppShell>;
  }
  const returnPath = path;
  const hasProducts = shown.products.length > 0;
  const visibleProducts = shown.products.filter((product) =>
    availability === "ALL" || product.availability === availability,
  );
  // Availability is client-side, but is still an applied search filter.  The
  // reference shows “(1)” when only Sẵn hàng or Đặt trước is active.
  const activeFilterCount = countActiveFilters(query) + Number(Boolean(query.domain)) + Number(availability !== "ALL");
  const queryPending = !isComposing && searchInput !== debouncedSearch;
  // Không có kết quả: nếu đang lọc thì gỡ lọc trước (giữ từ khóa), không thì xóa từ khóa.
  const hasFilters = activeFilterCount > 0;
  const clearFilters = () => {
    setAvailability("ALL");
    setFilters(normalizeProductQuery({ q: searchInput }));
  };
  const hasMoreResults = !held && (results.renderedCount < results.loadedCount || results.hasMore);
  // The count beside the filter control describes the currently visible stock
  // state.  The approved Preorder example reads “2 sản phẩm”, not the total
  // number of unfiltered search matches.
  const displayedTotal = availability === "ALL"
    ? results.totalCount ?? visibleProducts.length
    : visibleProducts.length;

  const browsing = !hasSearch && !searchInput.trim();
  const nothingFound = results.kind === "success-empty";
  return (
    <AppShell {...stage}>
      {browsing && (recentSearches.length || suggested.length) ? <section className="search-start" aria-label="Gợi ý tìm kiếm">
        {recentSearches.length ? <div>
          <div className="search-start__head"><h2>Tìm gần đây</h2><button type="button" className="stage-link" onClick={clearRecent}>Xóa lịch sử</button></div>
          <ul className="chip-links">{recentSearches.map((term) => <li key={term}><button type="button" onClick={() => setSearchInput(term)}><UiIcon name="clock" size={16} /><span>{term}</span></button></li>)}</ul>
        </div> : null}
        {suggested.length ? <div>
          <div className="search-start__head"><h2>Tìm theo danh mục</h2></div>
          <ul className="chip-links">{suggested.map((category) => <li key={category.code}><button type="button" onClick={() => openCategory(category)}><span>{category.display_name}</span></button></li>)}</ul>
        </div> : null}
      </section> : null}
      {/* Không có kết quả và cũng không lọc gì thì không còn gì để lọc. */}
      {nothingFound && !hasFilters ? null : <div className="catalogue-screen">
        <div className="catalogue-tools">
          <AvailabilityFilter value={availability} onChange={setAvailability} />
          <FilterButton count={activeFilterCount} onClick={() => setFilterVisible(true)} />
        </div>
        {nothingFound ? null : <output className="catalogue-count" aria-live="polite">{searching || queryPending || isComposing ? "Đang tìm…" : hasSearch ? `${displayedTotal} sản phẩm phù hợp` : `${displayedTotal} sản phẩm`}</output>}
      </div>}

      {searching && !held ? <ResultSkeleton /> : null}
      {!hasProducts && results.failure ? <CatalogueFailure failure={results.failure} onRetry={() => void results.reload()} /> : null}
      {nothingFound ? (
        <section className="hn-empty" aria-live="polite">
          <span className="hn-empty__icon"><UiIcon name="searchX" size={28} /></span>
          <h2>{hasSearch ? `Không tìm thấy “${visibleText(debouncedSearch)}”` : "Không có sản phẩm phù hợp"}</h2>
          <p>{!hasSearch ? "Bỏ bộ lọc để xem các sản phẩm khác." : hasFilters ? "Thử bỏ bộ lọc, hoặc kiểm tra lại model, mã hàng." : "Kiểm tra lại model, mã hàng hoặc thử từ khóa ngắn hơn."}</p>
          {hasFilters
            ? <button type="button" className="order-button" onClick={clearFilters}>Bỏ bộ lọc</button>
            : hasSearch ? <button type="button" className="order-button" onClick={clearSearch}>Xóa từ khóa</button> : null}
          <button type="button" className="hn-empty__link" onClick={() => navigate("/products", { animate: false })}>Xem tất cả sản phẩm</button>
        </section>
      ) : null}
      {nothingFound && suggested.length ? <section className="search-start">
        <div><div className="search-start__head"><h2>Tìm theo danh mục</h2></div>
          <ul className="chip-links">{suggested.map((category) => <li key={category.code}><button type="button" onClick={() => openCategory(category)}><span>{category.display_name}</span></button></li>)}</ul></div>
      </section> : null}
      {visibleProducts.length ? <div className={`search-results${held ? " is-held" : ""}`} aria-busy={held ? true : undefined}>
        <SearchResultList products={visibleProducts} returnPath={returnPath} />
      </div> : null}
      {availability !== "ALL" && hasProducts && !visibleProducts.length && !held
        ? hasMoreResults ? <ResultSkeleton rows={3} /> : <StockEmpty stock={availability} onClear={() => setAvailability("ALL")} /> : null}
      {hasProducts && !held ? <>
        <InfiniteLoadTrigger loading={results.kind === "loading-more"} failure={results.kind === "load-more-error" ? results.failure : null} hasMore={hasMoreResults} onLoadMore={results.loadMore} />
        {!hasMoreResults && visibleProducts.length ? <p className="search-screen__progress">Đã hiển thị {visibleProducts.length} / {displayedTotal} sản phẩm</p> : null}
      </> : null}

      <FilterSheet
        api={api}
        visible={filterVisible}
        query={query}
        availability={availability}
        domains={home?.domains ?? []}
        productCount={hasMoreResults ? undefined : displayedTotal}
        onClose={() => setFilterVisible(false)}
        onApply={(nextQuery, nextAvailability) => {
          setFilterVisible(false);
          setAvailability(nextAvailability);
          setFilters(nextQuery);
        }}
      />
    </AppShell>
  );
};

export default SearchPage;
