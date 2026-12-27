import { ReactNode, useCallback, useLayoutEffect, useRef } from "react";
import { useNavigate } from "@/motion/nav";

import {
  createProductDetailPath,
  getProductDisplayName,
  isPreorderAvailability,
  VIRTUAL_PRODUCT_THRESHOLD,
  visibleText,
} from "@/catalogue/catalogue-utils";
import { rememberRowHeight } from "@/catalogue/row-heights";
import { useMediaQuery } from "@/hooks/use-media-query";
import { UiIcon } from "@/components/ui-icon";
import { OrderAddButton, OrderPrice, OrderStock, OrderTierLabel } from "@/components/order-controls";
import { getStockLabel } from "@/order/cart-model";
import { useOrderCart } from "@/state/order-context";
import { ProductCardDto } from "@/types/public-api";

import { PublicImage } from "./public-image";
import { VirtualRows } from "./virtual-rows";

interface SearchResultListProps {
  products: ProductCardDto[];
  returnPath: string;
}

/** Danh sách ngắn không đổi sang loại dài ngay sau đó: khỏi đo. */
const ROWS_WORTH_KEEPING = 40;

/** Một dòng kết quả: tên chiếm trọn hàng; mã, giá bên trái và nút mua bên phải chung một hàng, hết chỗ thì nút xuống dưới. */
export const SearchResultRow = ({ product, returnPath, trailing }: { product: ProductCardDto; returnPath: string; /** Nút phụ ở góc trên phải (bỏ khỏi so sánh). */ trailing?: ReactNode }) => {
  const navigate = useNavigate();
  const displayName = getProductDisplayName(product) ?? product.name;
  // The approved search row identifies a result by its public SKU/code.
  // Category labels are already expressed by filters and overflow the
  // compact row, so they must not replace the model code here.
  const model = visibleText(product.primary_code) ?? visibleText(product.model);
  const isPreorder = isPreorderAvailability(product.availability);

  const ordering = useOrderCart() !== null;

  return (
    <div className="result-row" data-card={product.product_id}>
      <PublicImage media={product.cover_media} alt={product.name} className="result-row__image" />
      <div className="result-row__copy">
        {/* Vùng chạm của nút này phủ cả dòng (CSS ::after), trừ nút mua. */}
        <button
          className="result-row__open"
          type="button"
          onClick={() => navigate(createProductDetailPath(product.slug, returnPath), { animate: false })}
          aria-label={`Xem ${product.name}`}
        >
          <strong>{displayName}</strong>
        </button>
        <div className="result-row__foot">
          <span className="result-row__facts">
            {model ? <small>{model}</small> : null}
            <OrderPrice product={product} brief />
            {ordering ? <OrderStock product={product} /> : null}
          </span>
          {/* Bật đặt hàng: nút "+" hoặc "Đặt trước" bên phải đã nói tình trạng hàng. */}
          {ordering ? <OrderAddButton product={product} /> : <span className={`availability-chip ${isPreorder ? "availability-chip--preorder" : ""}`}>
            <UiIcon name={isPreorder ? "clock" : "checkCircle"} size={14} strokeWidth={2} />
            {getStockLabel(product)}
          </span>}
          {/* Trọn một hàng ở cuối: "+" đổi thành "− 1 +" thì dòng vẫn cao như cũ. */}
          <OrderTierLabel product={product} />
        </div>
      </div>
      {trailing}
    </div>
  );
};

const TWO_COLUMNS = "(min-width: 701px)";
/** Máy tính bảng xếp hai cột, khớp CSS của `.result-list`. */
const readListColumns = (): number => (typeof window !== "undefined" && window.matchMedia(TWO_COLUMNS).matches ? 2 : 1);
/** Chiều cao một dòng (tên hai dòng, có giá) khi chưa đo được dòng nào. */
const SEARCH_ROW_ESTIMATE = 118;

/** Danh sách dài (từ VIRTUAL_PRODUCT_THRESHOLD kết quả): chỉ dựng các dòng đang thấy, vùng cuộn vẫn là trang ZaUI. */
const VirtualSearchResults = ({ products, returnPath }: SearchResultListProps) => {
  const columns = useMediaQuery(TWO_COLUMNS) ? 2 : 1;
  const rowKey = useCallback((row: number) => products[row * columns]?.product_id ?? String(row), [columns, products]);

  return (
    <div className="result-list result-list--virtual">
      <VirtualRows
        scope={`tim-${columns}`}
        count={Math.ceil(products.length / columns)}
        rowKey={rowKey}
        estimate={SEARCH_ROW_ESTIMATE}
        overscan={6}
        rowClassName="result-list__row"
        renderRow={(row) => products.slice(row * columns, (row + 1) * columns).map((product) => (
          <SearchResultRow key={product.product_id} product={product} returnPath={returnPath} />
        ))}
      />
    </div>
  );
};

/** Search has a distinct compact result treatment in the approved Preview.
 * Catalogue results remain cards; search results use one readable row per
 * product so names, codes and availability never compete for card height. */
export const SearchResultList = ({ products, returnPath }: SearchResultListProps) => {
  const listRef = useRef<HTMLDivElement | null>(null);
  const isVirtual = products.length >= VIRTUAL_PRODUCT_THRESHOLD;
  useLayoutEffect(() => {
    // Cất chiều cao từng dòng: tới kết quả thứ 80 danh sách đổi sang loại dài mà mọi dòng vẫn đứng nguyên chỗ.
    const list = listRef.current;
    if (!list || products.length <= ROWS_WORTH_KEEPING) return;
    const columns = readListColumns();
    const firsts = (Array.from(list.children) as HTMLElement[]).filter((_, index) => index % columns === 0);
    const tops = [...firsts.map((row) => row.getBoundingClientRect().top), list.getBoundingClientRect().bottom];
    firsts.forEach((row, index) => rememberRowHeight(`tim-${columns}-${window.innerWidth}`, row.dataset.card ?? "", tops[index + 1] - tops[index]));
  }, [products.length]);

  return <section aria-label="Kết quả tìm kiếm">
    {isVirtual
      ? <VirtualSearchResults products={products} returnPath={returnPath} />
      : (
        <div ref={listRef} className="result-list">
          {products.map((product) => <SearchResultRow key={product.product_id} product={product} returnPath={returnPath} />)}
        </div>
      )}
  </section>;
};
