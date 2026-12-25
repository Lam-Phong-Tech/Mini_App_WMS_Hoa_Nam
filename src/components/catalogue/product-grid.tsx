import { useLayoutEffect, useRef } from "react";

import { ProductCardDto } from "@/types/public-api";

import { getPublicProducts, isVirtualProductGridEligible } from "@/catalogue/catalogue-utils";
import { rememberRowHeight } from "@/catalogue/row-heights";

import { ProductCard } from "./product-card";
import { gridScope, readGridColumns, VirtualProductGrid } from "./virtual-product-grid";

/** Danh sách ngắn không bao giờ đổi sang loại dài ngay sau đó: khỏi đo. */
const ROWS_WORTH_KEEPING = 40;

interface ProductGridProps {
  products: ProductCardDto[];
  returnPath: string;
  label: string;
  /** Server records loaded for this query before the progressive render cap. */
  loadedCount?: number;
}

/** Cất chiều cao từng hàng của lưới thường: tới món thứ 80 lưới đổi sang loại dài mà mọi hàng vẫn đứng nguyên chỗ. */
const rememberGridRows = (grid: HTMLElement): void => {
  const columns = readGridColumns();
  const scope = `${gridScope(columns)}-${window.innerWidth}`;
  const firsts = (Array.from(grid.children) as HTMLElement[]).filter((_, index) => index % columns === 0);
  const tops = [...firsts.map((card) => card.getBoundingClientRect().top), grid.getBoundingClientRect().bottom];
  firsts.forEach((card, row) => rememberRowHeight(scope, card.dataset.card ?? "", tops[row + 1] - tops[row]));
};

export const ProductGrid = ({ products, returnPath, label, loadedCount = products.length }: ProductGridProps) => {
  const visibleProducts = getPublicProducts(products);
  const isVirtual = isVirtualProductGridEligible(loadedCount, visibleProducts.length);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const shownCount = visibleProducts.length;
  useLayoutEffect(() => {
    if (gridRef.current && shownCount > ROWS_WORTH_KEEPING) rememberGridRows(gridRef.current);
  }, [shownCount]);
  // Hiệu ứng hiện dần khi lướt do useScrollReveal trong AppShell đảm nhận.
  if (!visibleProducts.length) return null;

  if (isVirtual) {
    return <VirtualProductGrid products={visibleProducts} returnPath={returnPath} label={label} loadedCount={loadedCount} />;
  }

  return (
    <div ref={gridRef} className="product-grid" aria-label={label} data-loaded-count={loadedCount}>
      {visibleProducts.map((product) => (
        <ProductCard key={product.product_id} product={product} returnPath={returnPath} />
      ))}
    </div>
  );
};
