import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "@/motion/nav";

import {
  createProductDetailPath,
  getAvailabilityLabel,
  getProductDisplayName,
  isPreorderAvailability,
  VIRTUAL_PRODUCT_THRESHOLD,
  visibleText,
} from "@/catalogue/catalogue-utils";
import { UiIcon } from "@/components/ui-icon";
import { OrderAddButton, OrderPrice } from "@/components/order-controls";
import { useOrderCart } from "@/state/order-context";
import { ProductCardDto } from "@/types/public-api";

import { PublicImage } from "./public-image";

interface SearchResultListProps {
  products: ProductCardDto[];
  returnPath: string;
}

const SEARCH_ROW_ESTIMATE = 112;
const SEARCH_ROW_GAP = 0;

/** Một dòng kết quả: ảnh, tên, mã và trạng thái hàng. */
const SearchResultRow = ({ product, returnPath, style, measureRef, index }: {
  product: ProductCardDto;
  returnPath: string;
  style?: React.CSSProperties;
  measureRef?: (element: HTMLElement | null) => void;
  index?: number;
}) => {
  const navigate = useNavigate();
  const displayName = getProductDisplayName(product) ?? product.name;
  // The approved search row identifies a result by its public SKU/code.
  // Category labels are already expressed by filters and overflow the
  // compact row, so they must not replace the model code here.
  const model = visibleText(product.primary_code) ?? visibleText(product.model);
  const isPreorder = isPreorderAvailability(product.availability);

  const ordering = useOrderCart() !== null;

  return (
    <div className="search-row" ref={measureRef} data-index={index} style={style}>
    <button
      className="search-row__open"
      type="button"
      onClick={() => navigate(createProductDetailPath(product.slug, returnPath), { animate: false })}
      aria-label={`Xem ${product.name}`}
    >
      <PublicImage media={product.cover_media} alt={product.name} className="search-suggestion-results__image" />
      <span className="search-suggestion-results__copy">
        <strong>{displayName}</strong>
        {model ? <small>{model}</small> : null}
        <OrderPrice product={product} />
      </span>
      {/* Bật đặt hàng: nút "+" hoặc "Đặt trước" bên phải đã nói tình trạng hàng. */}
      {ordering ? null : <span className={`availability-chip ${isPreorder ? "availability-chip--preorder" : ""}`}>
        <UiIcon name={isPreorder ? "clock" : "checkCircle"} size={14} strokeWidth={2} />
        {getAvailabilityLabel(product.availability)}
      </span>}
    </button>
    <OrderAddButton product={product} />
    </div>
  );
};

/**
 * Danh sách dài (từ VIRTUAL_PRODUCT_THRESHOLD kết quả): TanStack Virtual chỉ
 * dựng các dòng đang thấy, vùng cuộn vẫn là trang ZaUI `.hn-page`.
 */
const VirtualSearchResults = ({ products, returnPath }: SearchResultListProps) => {
  const listRef = useRef<HTMLDivElement | null>(null);
  const [scroller, setScroller] = useState<HTMLElement | null>(null);
  const [scrollMargin, setScrollMargin] = useState(0);

  useEffect(() => {
    setScroller(listRef.current?.closest<HTMLElement>(".hn-page") ?? null);
  }, []);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list || !scroller) return;
    setScrollMargin(list.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop);
  }, [products.length, scroller]);

  const virtualizer = useVirtualizer({
    count: products.length,
    getScrollElement: () => scroller,
    estimateSize: () => SEARCH_ROW_ESTIMATE,
    gap: SEARCH_ROW_GAP,
    overscan: 6,
    scrollMargin,
    getItemKey: (index) => products[index]?.product_id ?? index,
  });

  return (
    <div
      ref={listRef}
      className="search-suggestion-results__list search-suggestion-results__list--virtual"
      style={{ height: virtualizer.getTotalSize() }}
    >
      {virtualizer.getVirtualItems().map((item) => (
        <SearchResultRow
          key={item.key}
          index={item.index}
          measureRef={virtualizer.measureElement}
          product={products[item.index]}
          returnPath={returnPath}
          style={{ transform: `translateY(${item.start - scrollMargin}px)` }}
        />
      ))}
    </div>
  );
};

/** Search has a distinct compact result treatment in the approved Preview.
 * Catalogue results remain cards; search results use one readable row per
 * product so names, codes and availability never compete for card height. */
export const SearchResultList = ({ products, returnPath }: SearchResultListProps) => (
  <section className="search-suggestion-results" aria-label="Kết quả tìm kiếm">
    {products.length >= VIRTUAL_PRODUCT_THRESHOLD
      ? <VirtualSearchResults products={products} returnPath={returnPath} />
      : (
        <div className="search-suggestion-results__list">
          {products.map((product) => <SearchResultRow key={product.product_id} product={product} returnPath={returnPath} />)}
        </div>
      )}
  </section>
);
