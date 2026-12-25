import { useCallback, useEffect, useState } from "react";

import { ProductCardDto } from "@/types/public-api";

import { ProductCard } from "./product-card";
import { VirtualRows } from "./virtual-rows";

interface VirtualProductGridProps {
  products: ProductCardDto[];
  returnPath: string;
  label: string;
  loadedCount: number;
}

/** Điện thoại 2 cột, máy tính bảng dọc 3 cột, máy tính bảng ngang 4 cột: khớp `--grid-cols` trong CSS. */
export const readGridColumns = (): number =>
  typeof window === "undefined" ? 2 : window.matchMedia("(min-width: 1000px)").matches ? 4 : window.matchMedia("(min-width: 600px)").matches ? 3 : 2;

/** Lưới thường và lưới dài dùng chung số đo của từng hàng, nên đổi từ lưới này sang lưới kia mà trang không nhảy. */
export const gridScope = (columns: number): string => `luoi-${columns}`;
/** Thẻ cao nhất trên điện thoại (tên ba dòng, có dòng giá sỉ); chỉ dùng khi chưa đo được hàng nào. */
const GRID_ROW_ESTIMATE = 340;

/**
 * Virtual rows are owned solely by TanStack; neither GSAP nor route motion is
 * allowed to transform them. The ZaUI Page element stays the scroll owner.
 */
export const VirtualProductGrid = ({ products, returnPath, label, loadedCount }: VirtualProductGridProps) => {
  const [columns, setColumns] = useState(readGridColumns);
  useEffect(() => {
    const queries = ["(min-width: 600px)", "(min-width: 1000px)"].map((query) => window.matchMedia(query));
    const update = () => setColumns(readGridColumns());
    queries.forEach((query) => query.addEventListener?.("change", update));
    return () => queries.forEach((query) => query.removeEventListener?.("change", update));
  }, []);
  const rowKey = useCallback((row: number) => products[row * columns]?.product_id ?? String(row), [columns, products]);

  return (
    <div className="product-grid product-grid--virtual" aria-label={label} data-virtual-columns={columns} data-loaded-count={loadedCount}>
      <VirtualRows
        scope={gridScope(columns)}
        count={Math.ceil(products.length / columns)}
        rowKey={rowKey}
        estimate={GRID_ROW_ESTIMATE}
        rowClassName="product-grid__virtual-row"
        renderRow={(row) => products.slice(row * columns, (row + 1) * columns).map((product) => (
          <ProductCard key={product.product_id} product={product} returnPath={returnPath} />
        ))}
      />
    </div>
  );
};
