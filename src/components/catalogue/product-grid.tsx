import { ProductCardDto } from "@/types/public-api";

import { getPublicProducts, isVirtualProductGridEligible } from "@/catalogue/catalogue-utils";

import { ProductCard } from "./product-card";
import { VirtualProductGrid } from "./virtual-product-grid";

interface ProductGridProps {
  products: ProductCardDto[];
  returnPath: string;
  label: string;
  /** Server records loaded for this query before the progressive render cap. */
  loadedCount?: number;
}

export const ProductGrid = ({ products, returnPath, label, loadedCount = products.length }: ProductGridProps) => {
  const visibleProducts = getPublicProducts(products);
  const isVirtual = isVirtualProductGridEligible(loadedCount, visibleProducts.length);
  // Hiệu ứng hiện dần khi lướt do useScrollReveal trong AppShell đảm nhận.
  if (!visibleProducts.length) return null;

  if (isVirtual) {
    return <VirtualProductGrid products={visibleProducts} returnPath={returnPath} label={label} loadedCount={loadedCount} />;
  }

  return (
    <div className="product-grid" aria-label={label} data-loaded-count={loadedCount}>
      {visibleProducts.map((product) => (
        <ProductCard key={product.product_id} product={product} returnPath={returnPath} />
      ))}
    </div>
  );
};
