import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "zmp-ui";

import { createProductDetailPath, getProductDisplayName } from "@/catalogue/catalogue-utils";
import { PublicImage } from "@/components/catalogue/public-image";
import { OrderPrice } from "@/components/order-controls";
import { UiIcon } from "@/components/ui-icon";
import { ProductCardDto } from "@/types/public-api";

const AUTOPLAY_MS = 5000;

interface HomeHeroCarouselProps {
  /** Sản phẩm nổi bật thật từ catalogue (không bịa nhãn "bán chạy"). */
  products: ProductCardDto[];
  ordering: boolean;
  heroImage: string;
}

/**
 * Banner trang chủ dạng trượt ngang: một trang giới thiệu Hoa Nam và các
 * trang sản phẩm nổi bật. Ảnh và chữ nằm ở hai cột riêng, không đè lên nhau.
 * Tự chuyển sau 5 giây, dừng khi người dùng chạm hoặc bật giảm chuyển động.
 */
export const HomeHeroCarousel = ({ products, ordering, heroImage }: HomeHeroCarouselProps) => {
  const navigate = useNavigate();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const slideCount = 1 + products.length;

  const goTo = useCallback((index: number) => {
    const track = trackRef.current;
    if (!track) return;
    const next = (index + slideCount) % slideCount;
    track.scrollTo({ left: next * track.clientWidth, behavior: "smooth" });
  }, [slideCount]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return undefined;
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        if (track.clientWidth) setActive(Math.round(track.scrollLeft / track.clientWidth));
      });
    };
    track.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      track.removeEventListener("scroll", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    if (paused || slideCount < 2) return undefined;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return undefined;
    const timer = window.setTimeout(() => goTo(active + 1), AUTOPLAY_MS);
    return () => window.clearTimeout(timer);
  }, [active, goTo, paused, slideCount]);

  return (
    <section
      className="hero-carousel home-hero"
      aria-roledescription="carousel"
      aria-label="Nổi bật"
      onTouchStart={() => setPaused(true)}
      onPointerDown={() => setPaused(true)}
    >
      <div className="hero-carousel__track" ref={trackRef}>
        <article className={`hero-slide hero-slide--brand${active === 0 ? " is-active" : ""}`} aria-roledescription="slide" aria-label={`1 / ${slideCount}`}>
          <div className="hero-slide__copy">
            <p className="hero-slide__eyebrow">Dụng cụ cho mọi công việc</p>
            <h1>Tìm đúng dụng cụ.<br />Làm tốt công việc.</h1>
            <p className="hero-slide__text">{ordering ? "Xem hàng sẵn có, đặt ngay trên app." : "Xem tình trạng hàng trước khi liên hệ."}</p>
            <button type="button" className="hero-slide__cta" onClick={() => navigate("/products", { animate: false })}>
              Khám phá sản phẩm <UiIcon name="arrowRight" size={16} />
            </button>
          </div>
          <div className="hero-slide__media" aria-hidden="true">
            <img src={heroImage} alt="" draggable={false} />
          </div>
        </article>

        {products.map((product, index) => (
          <article
            key={product.product_id}
            className={`hero-slide hero-slide--product${active === index + 1 ? " is-active" : ""}`}
            aria-roledescription="slide"
            aria-label={`${index + 2} / ${slideCount}`}
          >
            <div className="hero-slide__copy">
              <p className="hero-slide__eyebrow"><UiIcon name="sparkles" size={13} />Nổi bật · {product.category.display_name}</p>
              <h2>{getProductDisplayName(product)}</h2>
              <OrderPrice product={product} />
              <button
                type="button"
                className="hero-slide__cta"
                onClick={() => navigate(createProductDetailPath(product.slug, "/home"), { animate: false })}
              >
                Xem ngay <UiIcon name="arrowRight" size={16} />
              </button>
            </div>
            <div className="hero-slide__media">
              <PublicImage media={product.cover_media} alt={product.name} eager={index === 0} />
            </div>
          </article>
        ))}
      </div>

      {slideCount > 1 ? (
        <div className="hero-carousel__dots" role="tablist" aria-label="Chọn trang banner">
          {Array.from({ length: slideCount }, (_, index) => (
            <button
              key={index}
              type="button"
              role="tab"
              aria-selected={active === index}
              aria-label={`Trang ${index + 1}`}
              className={active === index ? "is-active" : undefined}
              onClick={() => { setPaused(true); goTo(index); }}
            >
              <span style={active === index && !paused ? { animationDuration: `${AUTOPLAY_MS}ms` } : undefined} />
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
};
