import { getProductDisplayName, isEligiblePublicProduct } from "@/catalogue/catalogue-utils";
import { AutoCarousel } from "@/components/auto-carousel";
import { ProductCard } from "@/components/catalogue/product-card";
import { ProductCardDto } from "@/types/public-api";

/**
 * Hàng sản phẩm một dòng, tự chạy: mỗi khung hình thấy 2–3 thẻ trên điện thoại, 4–6 thẻ trên máy bảng.
 * Dùng chung cho "Sản phẩm bán chạy", "Gợi ý thêm", "Có thể bạn cần thêm" và "Sản phẩm liên quan".
 */
export const ProductRail = ({ products, label, returnPath, onOpen }: { products: ProductCardDto[]; label: string; returnPath?: string; onOpen?: (product: ProductCardDto) => void }) =>
  <AutoCarousel className="product-rail" align="start" interval={4200} label={label} slides={products.filter(isEligiblePublicProduct).map((product) => ({
    key: product.product_id,
    label: getProductDisplayName(product) ?? product.name,
    render: () => <ProductCard product={product} returnPath={returnPath} onOpen={onOpen} />,
  }))} />;
