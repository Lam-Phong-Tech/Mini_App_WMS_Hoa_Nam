import { useCallback, useEffect, useRef, useState } from "react";

import {
  clearProductListCache,
  getCatalogueGeneration,
  getProductListCache,
  type ProductListCacheEntry,
  getProductViewCount,
  setProductListCache,
  setProductViewCount,
} from "@/catalogue/catalogue-session";
import {
  getNextRenderedProductCount,
  mergeUniqueProducts,
  normalizeProductQuery,
  PROGRESSIVE_BATCH_SIZE,
  PROGRESSIVE_INITIAL_BATCH,
  productQueryCacheKey,
} from "@/catalogue/catalogue-utils";
import { PublicApiAdapter } from "@/services/public-api";
import { ApiFailure, ProductCardDto, ProductPageInfo, ProductQuery, isApiSuccess } from "@/types/public-api";

export type ProductResultsKind =
  | "idle"
  | "loading"
  | "success-empty"
  | "success-data"
  | "loading-more"
  | "load-more-error"
  | "error"
  | "no-network"
  | "maintenance"
  | "rate-limit";

export interface ProductResultsState {
  kind: ProductResultsKind;
  /** Cards currently rendered. This is intentionally a subset of loadedProducts. */
  products: ProductCardDto[];
  /** Eligible records retained from completed server cursor pages. */
  loadedProducts: ProductCardDto[];
  loadedCount: number;
  renderedCount: number;
  /** Exact API total, or loaded count once the last cursor page is complete. */
  totalCount: number | null;
  nextCursor: string | null;
  hasMore: boolean;
  failure: ApiFailure | null;
}

/** Một lần tải thêm đọc tối đa chừng này trang để tìm cho ra thẻ mới. */
const MAX_PAGES_PER_STEP = 12;

/** Danh sách đang lọc trong app (tình trạng hàng, máy chủ không lọc giúp được): chỉ những thẻ qua lọc mới tính là "có thêm". */
export interface LoadMoreFilter {
  accept: (product: ProductCardDto) => boolean;
  atLeast: number;
  maxPages?: number;
}

export type ProductResults = ProductResultsState & { reload: () => Promise<void>; loadMore: (filter?: LoadMoreFilter) => Promise<void> };

/** Đang tìm chữ mới thì giữ kết quả cũ (nơi gọi làm mờ), không chớp khung chờ sau mỗi lần dừng gõ. */
export const useHeldResults = (results: ProductResults): { shown: ProductResults; held: boolean } => {
  const settled = useRef<ProductResults | null>(null);
  const searching = results.kind === "idle" || results.kind === "loading";
  if (!searching) settled.current = results;
  const previous = searching && settled.current?.products.length ? settled.current : null;
  return { shown: previous ?? results, held: previous !== null };
};

const idleState: ProductResultsState = {
  kind: "idle",
  products: [],
  loadedProducts: [],
  loadedCount: 0,
  renderedCount: 0,
  totalCount: null,
  nextCursor: null,
  hasMore: false,
  failure: null,
};

const getFailureKind = (failure: ApiFailure): "error" | "no-network" | "maintenance" | "rate-limit" => {
  if (failure.error_code === "UPSTREAM_UNAVAILABLE" && failure.meta.transport_error !== false) return "no-network";
  if (failure.error_code === "MAINTENANCE" || failure.error_code === "SERVICE_UNAVAILABLE") return "maintenance";
  if (failure.error_code === "RATE_LIMITED" || failure.error_code === "RATE_LIMIT_EXCEEDED") return "rate-limit";
  return "error";
};

const createFailureState = (failure: ApiFailure): ProductResultsState => ({
  kind: getFailureKind(failure),
  products: [],
  loadedProducts: [],
  loadedCount: 0,
  renderedCount: 0,
  totalCount: null,
  nextCursor: null,
  hasMore: false,
  failure,
});

const createSuccessState = (
  loadedProducts: ProductCardDto[],
  pageInfo: ProductPageInfo,
  renderedCount = PROGRESSIVE_INITIAL_BATCH,
): ProductResultsState => {
  const safeRenderedCount = Math.min(Math.max(0, renderedCount), loadedProducts.length);
  const totalCount = typeof pageInfo.total === "number" && Number.isInteger(pageInfo.total) && pageInfo.total >= loadedProducts.length
    ? pageInfo.total
    : !pageInfo.has_more ? loadedProducts.length : null;
  return loadedProducts.length
    ? {
        kind: "success-data",
        products: loadedProducts.slice(0, safeRenderedCount),
        loadedProducts,
        loadedCount: loadedProducts.length,
        renderedCount: safeRenderedCount,
        totalCount,
        nextCursor: pageInfo.next_cursor,
        hasMore: pageInfo.has_more,
        failure: null,
      }
    : {
        kind: "success-empty",
        products: [],
        loadedProducts: [],
        loadedCount: 0,
        renderedCount: 0,
        totalCount,
        nextCursor: pageInfo.next_cursor,
        hasMore: pageInfo.has_more,
        failure: null,
      };
};

/**
 * Dữ liệu mới của trang đầu về trong lúc khách đang xem danh sách (kéo để làm mới, có mạng trở lại): thay tại chỗ,
 * không rút ngắn phần khách đã tải thêm và không đổi số thẻ đang hiện.
 */
export const refreshResults = (shown: ProductResultsState, fresh: ProductCardDto[], pageInfo: ProductPageInfo): ProductResultsState =>
  shown.loadedCount > fresh.length && fresh.length
    ? createSuccessState(mergeUniqueProducts(fresh, shown.loadedProducts), {
      next_cursor: shown.nextCursor, has_more: shown.hasMore, ...(typeof pageInfo.total === "number" ? { total: pageInfo.total } : {}),
    }, shown.renderedCount)
    : createSuccessState(fresh, pageInfo, shown.renderedCount);

const fromCache = (cached: ProductListCacheEntry, renderedCount: number): ProductResultsState => createSuccessState(cached.products, {
  next_cursor: cached.nextCursor,
  has_more: cached.hasMore,
  ...(typeof cached.totalCount === "number" ? { total: cached.totalCount } : {}),
}, renderedCount);

const toCacheEntry = (state: ProductResultsState) => ({
  products: state.loadedProducts,
  nextCursor: state.nextCursor,
  hasMore: state.hasMore,
  totalCount: state.totalCount,
});

const getPageInfo = (response: { page_info?: ProductPageInfo }): ProductPageInfo =>
  response.page_info ?? { next_cursor: null, has_more: false };

export const useProductResults = (
  api: PublicApiAdapter,
  query: ProductQuery,
  enabled = true,
  initialRenderedCount = PROGRESSIVE_INITIAL_BATCH,
  renderedBatchSize = PROGRESSIVE_BATCH_SIZE,
  viewScope = "default",
  catalogueGeneration = getCatalogueGeneration(),
): ProductResults => {
  const normalizedQuery = normalizeProductQuery(query);
  const cacheKey = productQueryCacheKey(normalizedQuery);
  const queryRef = useRef(normalizedQuery);
  queryRef.current = normalizedQuery;
  const requestGeneration = useRef(0);
  const observedCatalogueGeneration = useRef(catalogueGeneration);
  const activeData = useRef<{ key: string; generation: number } | null>(null);
  const loadingMore = useRef(false);
  // Danh sách đã có trong bộ nhớ thì vẽ ngay từ khung hình đầu: mở lại tab không chớp khung chờ.
  const [state, setState] = useState<ProductResultsState>(() => {
    const cached = enabled ? getProductListCache(cacheKey, catalogueGeneration) : null;
    return cached ? fromCache(cached, getProductViewCount(cacheKey, viewScope, initialRenderedCount, catalogueGeneration)) : idleState;
  });
  const stateRef = useRef(state);
  stateRef.current = state;

  const rememberState = useCallback((next: ProductResultsState) => {
    setProductListCache(cacheKey, toCacheEntry(next), catalogueGeneration);
    setProductViewCount(cacheKey, viewScope, next.renderedCount, catalogueGeneration);
  }, [cacheKey, catalogueGeneration, viewScope]);

  const loadFirstPage = useCallback(async (force = false) => {
    const requestId = requestGeneration.current + 1;
    requestGeneration.current = requestId;
    loadingMore.current = false;
    // Cùng danh sách đang hiện thì giữ nguyên tới khi có dữ liệu mới, không xóa trắng màn khách đang xem.
    const current = stateRef.current;
    const shown = force && enabled && activeData.current?.key === cacheKey && current.loadedCount > 0
      ? { ...current, kind: "success-data" as const, failure: null } : null;
    activeData.current = null;
    if (!enabled) {
      setState(idleState);
      return;
    }

    if (!force) {
      const cached = getProductListCache(cacheKey, catalogueGeneration);
      if (cached) {
        if (requestGeneration.current === requestId) {
          const renderedCount = getProductViewCount(cacheKey, viewScope, initialRenderedCount, catalogueGeneration);
          const nextState = fromCache(cached, renderedCount);
          setProductViewCount(cacheKey, viewScope, nextState.renderedCount, catalogueGeneration);
          activeData.current = { key: cacheKey, generation: catalogueGeneration };
          setState(nextState);
        }
        return;
      }
    }

    setState(shown ?? { ...idleState, kind: "loading" });
    const firstPageQuery = { ...queryRef.current };
    delete firstPageQuery.cursor;
    const response = await api.getProducts(firstPageQuery);
    if (requestGeneration.current !== requestId || catalogueGeneration !== getCatalogueGeneration()) return;
    if (!isApiSuccess(response)) {
      // Làm mới ngầm không được thì vẫn còn danh sách cũ để xem.
      if (shown) activeData.current = { key: cacheKey, generation: catalogueGeneration };
      setState(shown ? { ...shown } : createFailureState(response));
      return;
    }

    const firstPage = mergeUniqueProducts([], response.data);
    const nextState = shown ? refreshResults(shown, firstPage, getPageInfo(response)) : createSuccessState(firstPage, getPageInfo(response), initialRenderedCount);
    rememberState(nextState);
    activeData.current = { key: cacheKey, generation: catalogueGeneration };
    setState(nextState);
  }, [api, cacheKey, catalogueGeneration, enabled, initialRenderedCount, rememberState, viewScope]);

  useEffect(() => {
    const generationChanged = observedCatalogueGeneration.current !== catalogueGeneration;
    observedCatalogueGeneration.current = catalogueGeneration;
    void loadFirstPage(generationChanged);
    return () => { requestGeneration.current += 1; };
  }, [catalogueGeneration, loadFirstPage]);

  const reload = useCallback(async () => {
    clearProductListCache(cacheKey);
    await loadFirstPage(true);
  }, [cacheKey, loadFirstPage]);

  /**
   * Hiện thêm một loạt. Danh sách đang lọc thì đọc tiếp cho tới khi thật sự có thêm thẻ khách nhìn thấy, để không có
   * lần bấm "Xem thêm" nào mà danh sách đứng yên.
   */
  const loadMore = useCallback(async (filter?: LoadMoreFilter) => {
    let current = stateRef.current;
    if (!enabled || loadingMore.current || catalogueGeneration !== getCatalogueGeneration()
      || activeData.current?.key !== cacheKey || activeData.current.generation !== catalogueGeneration) return;
    if (current.kind !== "success-data" && current.kind !== "success-empty" && current.kind !== "load-more-error") return;

    const requestId = requestGeneration.current;
    const count = (state: ProductResultsState): number => (filter ? state.products.filter(filter.accept).length : state.renderedCount);
    const enough = count(current) + (filter?.atLeast ?? 1);
    let pages = 0;
    while (count(current) < enough) {
      if (current.renderedCount < current.loadedCount) {
        current = createSuccessState(
          current.loadedProducts,
          { next_cursor: current.nextCursor, has_more: current.hasMore, ...(typeof current.totalCount === "number" ? { total: current.totalCount } : {}) },
          getNextRenderedProductCount(current.loadedCount, current.renderedCount, renderedBatchSize),
        );
        continue;
      }
      const cursor = current.nextCursor;
      if (!current.hasMore || !cursor || pages >= (filter?.maxPages ?? MAX_PAGES_PER_STEP)) break;
      pages += 1;
      loadingMore.current = true;
      setState({ ...current, kind: "loading-more", failure: null });
      const response = await api.getProducts({ ...queryRef.current, cursor });
      if (requestGeneration.current !== requestId || catalogueGeneration !== getCatalogueGeneration()) return;
      loadingMore.current = false;
      if (!isApiSuccess(response)) {
        setState({ ...current, kind: "load-more-error", failure: response });
        return;
      }
      const mergedProducts = mergeUniqueProducts(current.loadedProducts, response.data);
      current = createSuccessState(
        mergedProducts,
        getPageInfo(response),
        getNextRenderedProductCount(mergedProducts.length, current.renderedCount, renderedBatchSize),
      );
      // Máy chủ trả trang trống mà vẫn báo còn: không quay vòng mãi trong một lần bấm.
      if (!filter) break;
    }
    if (current === stateRef.current) return;
    rememberState(current);
    setState(current);
  }, [api, cacheKey, catalogueGeneration, enabled, rememberState, renderedBatchSize]);

  return { ...state, reload, loadMore };
};
