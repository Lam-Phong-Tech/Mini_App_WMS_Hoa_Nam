import { createProductDetailPath, getProductDisplayName, isEligiblePublicProduct, visibleText } from "@/catalogue/catalogue-utils";
import { PublicImage } from "@/components/catalogue/public-image";
import { SpecValue } from "@/components/catalogue/spec-value";
import { AutoCarousel } from "@/components/auto-carousel";
import { OrderAddButton, OrderPrice } from "@/components/order-controls";
import { UiIcon } from "@/components/ui-icon";
import { useKeySpecs } from "@/hooks/use-key-specs";
import { useNavigate } from "@/motion/nav";
import { useProductLibrary } from "@/state/product-library-context";
import { ProductCardDto } from "@/types/public-api";

/**
 * Một máy chiếm trọn một trang của carousel: ảnh lớn trên nền studio, tên, thông số chính, giá và nút thêm.
 * Thông số chỉ đọc khi trang ở gần (đang xem hoặc kề bên) để không gọi máy chủ cho cả danh sách.
 */
export const ProductSlide = ({ product, returnPath, near }: { product: ProductCardDto; returnPath: string; near: boolean }) => {
  const navigate = useNavigate();
  const { savedIds, toggleSaved } = useProductLibrary();
  const specs = useKeySpecs(near ? product.slug : undefined, undefined);
  const name = getProductDisplayName(product) ?? product.name;
  const code = visibleText(product.primary_code) ?? visibleText(product.model);
  const saved = savedIds.includes(product.product_id.toLowerCase());
  return <article className="product-slide">
    <button type="button" className="product-slide__link" aria-label={`Xem ${product.name}`} onClick={(event) => {
      const image = event.currentTarget.querySelector<HTMLImageElement>("img");
      navigate.hero(createProductDetailPath(product.slug, returnPath), image, { slug: product.slug, src: image?.currentSrc ?? "", name });
    }}>
      <span className="product-slide__media"><PublicImage media={product.cover_media} alt={product.name} /></span>
      <span className="product-slide__copy">
        {code ? <span className="product-slide__code">{code}</span> : null}
        <strong className="product-slide__name">{name}</strong>
      </span>
      <span className="product-slide__specs">{specs.map((spec) => <span key={spec.code}><b><SpecValue value={spec.value} /></b><i>{spec.label}</i></span>)}</span>
      <OrderPrice product={product} />
    </button>
    <button type="button" className={`product-slide__save${saved ? " is-saved" : ""}`} aria-pressed={saved} aria-label={saved ? `Bỏ lưu ${product.name}` : `Lưu ${product.name}`} onClick={() => toggleSaved(product.product_id)}>
      <UiIcon name="heart" size={21} />
    </button>
    <div className="product-slide__action"><OrderAddButton product={product} /></div>
  </article>;
};

/** Carousel sản phẩm rộng cả hàng, tự chạy: "Sản phẩm bán chạy" ở trang chủ, "Gợi ý thêm" ở giỏ. */
export const ProductCarousel = ({ products, label, returnPath, className = "" }: { products: ProductCardDto[]; label: string; returnPath: string; className?: string }) =>
  <AutoCarousel className={`product-carousel ${className}`.trim()} label={label} slides={products.filter(isEligiblePublicProduct).map((product) => ({
    key: product.product_id,
    label: getProductDisplayName(product) ?? product.name,
    render: ({ near }) => <ProductSlide product={product} returnPath={returnPath} near={near} />,
  }))} />;
