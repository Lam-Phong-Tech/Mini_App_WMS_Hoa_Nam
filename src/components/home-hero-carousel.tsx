import { SyntheticEvent } from "react";

import { useNavigate } from "@/motion/nav";
import { createProductDetailPath, getProductDisplayName, visibleText } from "@/catalogue/catalogue-utils";
import type { getHeroSlides } from "@/catalogue/home-stage";
import { MACHINE_IMAGES } from "@/catalogue/machine-images";
import { AutoCarousel } from "@/components/auto-carousel";
import { PublicImage } from "@/components/catalogue/public-image";
import { SpecValue } from "@/components/catalogue/spec-value";
import { UiIcon } from "@/components/ui-icon";
import { useKeySpecs, useKeySpecsReady } from "@/hooks/use-key-specs";
import { formatOrderMoney } from "@/order/cart-model";
import { getDiscountPercent } from "@/order/pricing";
import { ProductCardDto } from "@/types/public-api";

interface HomeHeroCarouselProps {
  /** Sản phẩm nổi bật thật từ catalogue (không bịa nhãn "bán chạy"). */
  slides: ReturnType<typeof getHeroSlides>;
  /** Danh sách sản phẩm chưa về. */
  loading: boolean;
  ordering: boolean;
}

/** Trang chủ có đúng một h1: câu của trang banner đầu tiên. */
const Headline = ({ first, lines }: { first: boolean; lines: readonly string[] }) => {
  const Tag = first ? "h1" : "h2";
  return <Tag>{lines[0]}{lines[1] ? <><br />{lines[1]}</> : null}</Tag>;
};

/** Máy nằm ngang (kéo cắt cành, bàn cắt) đặt sát đáy khung để không lơ lửng giữa khoảng trống. */
const markWide = (event: SyntheticEvent<HTMLElement>) => {
  const image = event.target as HTMLImageElement;
  event.currentTarget.toggleAttribute("data-wide", image.naturalWidth > image.naturalHeight * 1.6);
};

const ProductSlide = ({ product, headline, ordering, first, active, near }: { product: ProductCardDto; headline: readonly string[]; ordering: boolean; first: boolean; active: boolean; near: boolean }) => {
  const navigate = useNavigate();
  const specs = useKeySpecs(product.slug, near, active);
  const name = getProductDisplayName(product) ?? product.name;
  const code = visibleText(product.primary_code) ?? visibleText(product.model) ?? name;
  const summary = visibleText(product.summary);
  const percent = getDiscountPercent(product.price, product.list_price);
  // Cả trang banner là một lối vào, không chỉ nút: ảnh máy lớn là thứ khách chạm trước. Vuốt thì carousel đã chặn cú chạm.
  return <article className="hero-slide" onClick={() => navigate(createProductDetailPath(product.slug, "/home"), { animate: false })}>
    <Headline first={first} lines={headline} />
    <div className="hero-slide__media" onLoadCapture={markWide}><PublicImage media={product.cover_media} alt={product.name} eager={first} /></div>
    <div className="hero-slide__copy">
      {/* Hai thông số quan trọng nhất; đủ bộ nằm ở trang chi tiết. Mọi banner cùng một khuôn: chưa đọc xong thì có vạch chờ, máy không có thông số thì là câu mô tả. */}
      {specs && !specs.length && summary ? <p className="hero-slide__specs hero-slide__summary">{summary}</p>
        : <dl className="hero-slide__specs" aria-busy={!specs || undefined}>{specs
          ? specs.slice(0, 2).map((spec) => <div key={spec.code}><dt>{spec.label}</dt><dd><SpecValue value={spec.value} /></dd></div>)
          : [0, 1].map((row) => <div key={row} aria-hidden="true"><i /><i /></div>)}</dl>}
      <p className="hero-slide__product">
        <span className="hero-slide__code">{code}</span>
        {ordering ? <span className="hero-slide__price"><strong>{typeof product.price === "number" ? formatOrderMoney(product.price) : "Liên hệ báo giá"}</strong>
          {percent && product.list_price ? <span className="hero-slide__sale"><s aria-label={`Giá niêm yết ${formatOrderMoney(product.list_price)}`}>{formatOrderMoney(product.list_price)}</s><em>−{percent}%</em></span> : null}
        </span> : null}
      </p>
      <button type="button" className="hero-slide__cta" tabIndex={active ? undefined : -1} aria-label={`Xem máy ${name}`}>
        <span>Xem máy <UiIcon name="arrowRight" size={16} /></span>
      </button>
    </div>
  </article>;
};

/** Khung chờ banner, cao đúng bằng banner thật: sản phẩm về thì thay tại chỗ, nội dung bên dưới không tụt. */
export const HeroSkeleton = () => <section className="home-stage is-loading" aria-busy="true" aria-label="Đang tải banner"><div className="home-stage__skeleton"><i /><i /><i /><i /><i /></div></section>;

/** Không có sản phẩm nào để giới thiệu (lỗi, hết hàng) thì còn một trang chung. */
const BrandSlide = ({ ordering }: { ordering: boolean }) => {
  const navigate = useNavigate();
  return <article className="hero-slide" onClick={() => navigate("/products", { animate: false })}>
    <Headline first lines={["Đúng dụng cụ,", "tốt công việc."]} />
    <div className="hero-slide__media" aria-hidden="true"><img src={MACHINE_IMAGES.DCPB968} alt="" draggable={false} /></div>
    <div className="hero-slide__copy">
      <p className="hero-slide__text">{ordering ? "Xem hàng sẵn có, đặt ngay trên app." : "Xem tình trạng hàng trước khi liên hệ."}</p>
      <button type="button" className="hero-slide__cta"><span>Xem sản phẩm <UiIcon name="arrowRight" size={16} /></span></button>
    </div>
  </article>;
};

/**
 * Banner trang chủ, chạy bằng carousel dùng chung (Swiper): hai trang nằm nối nhau trên cùng một dải nên lúc
 * chuyển không bao giờ chồng lên nhau, trang đi theo đúng ngón tay. Nền xanh đứng yên phía sau; chữ và máy
 * lệch lớp nhẹ theo biến `--p`.
 */
const HeroCarousel = ({ slides, ordering }: Omit<HomeHeroCarouselProps, "loading">) => <section className="home-stage" aria-label="Nổi bật">
  <AutoCarousel className="home-stage__carousel" label="Nổi bật" gap={0} interval={4800} slides={slides.length
    ? slides.map(({ product, headline }, index) => ({
      key: product.product_id,
      label: getProductDisplayName(product) ?? product.name,
      render: ({ active, near }) => <ProductSlide product={product} headline={headline} ordering={ordering} first={index === 0} active={active} near={near} />,
    }))
    : [{ key: "brand", render: () => <BrandSlide ordering={ordering} /> }]} />
</section>;

/** Banner đầu hiện ra là đủ thông số như các banner sau, không hiện thiếu rồi mới thêm vào. */
export const HomeHero = ({ slides, loading, ordering }: HomeHeroCarouselProps) => {
  const ready = useKeySpecsReady(slides[0]?.product.slug);
  return (slides.length ? ready : !loading) ? <HeroCarousel slides={slides} ordering={ordering} /> : <HeroSkeleton />;
};
