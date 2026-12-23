import { AnimatePresence, m, PanInfo, Variants } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "@/motion/nav";

import { createProductDetailPath, getProductDisplayName, visibleText } from "@/catalogue/catalogue-utils";
import { getStageHeadline } from "@/catalogue/home-stage";
import { MACHINE_IMAGES } from "@/catalogue/machine-images";
import { PublicImage } from "@/components/catalogue/public-image";
import { SpecValue } from "@/components/catalogue/spec-value";
import { UiIcon } from "@/components/ui-icon";
import { prefersReducedMotion } from "@/motion/gsap";
import { useKeySpecs } from "@/hooks/use-key-specs";
import { formatOrderMoney } from "@/order/cart-model";
import { getDiscountPercent } from "@/order/pricing";
import { ProductCardDto } from "@/types/public-api";

const AUTOPLAY_MS = 4500;
const SWIPE_DISTANCE = 56;
const SWIPE_VELOCITY = 420;

interface HomeHeroCarouselProps {
  /** Sản phẩm nổi bật thật từ catalogue (không bịa nhãn "bán chạy"). */
  products: ProductCardDto[];
  ordering: boolean;
}

/* Trang mới trượt vào từ cạnh; trang cũ lùi sâu (thu nhỏ, mờ) — cảm giác lớp. */
const slideVariants: Variants = {
  enter: (direction: number) => ({ x: direction > 0 ? "100%" : "-100%", opacity: 1, scale: 1, zIndex: 2 }),
  center: {
    x: 0,
    opacity: 1,
    scale: 1,
    zIndex: 2,
    transition: { x: { type: "spring", stiffness: 260, damping: 32, mass: 0.9 } },
  },
  exit: (direction: number) => ({
    x: direction > 0 ? "-28%" : "28%",
    opacity: 0.35,
    scale: 0.92,
    zIndex: 1,
    transition: { duration: 0.55, ease: [0.22, 0.8, 0.24, 1] },
  }),
};

const copyVariants: Variants = {
  enter: {},
  center: { transition: { delayChildren: 0.16, staggerChildren: 0.07 } },
};

const copyItem: Variants = {
  enter: { opacity: 0, y: 16 },
  center: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 320, damping: 28 } },
};

const mediaVariants: Variants = {
  enter: { opacity: 0, scale: 0.82, x: 36, rotate: -6 },
  center: { opacity: 1, scale: 1, x: 0, rotate: 0, transition: { type: "spring", stiffness: 200, damping: 22, delay: 0.12 } },
};

/**
 * Banner trang chủ dạng trượt (Framer Motion):
 * - Tự chạy mỗi 4,5 giây, lặp vòng; tạm dừng khi đang vuốt, khi banner khuất
 *   khỏi màn hình hoặc app chạy nền, rồi tự chạy tiếp.
 * - Vuốt ngang để đổi trang (kéo có lực đàn hồi), cuộn dọc trang vẫn bình thường.
 * - Chữ và ảnh ở hai cột riêng, không đè lên nhau.
 */
export const HomeHeroCarousel = ({ products, ordering }: HomeHeroCarouselProps) => {
  const navigate = useNavigate();
  const rootRef = useRef<HTMLElement | null>(null);
  const draggedRef = useRef(false);
  const [[index, direction], setPage] = useState<[number, number]>([0, 0]);
  const [dragging, setDragging] = useState(false);
  const [visible, setVisible] = useState(true);
  const [reducedMotion] = useState(prefersReducedMotion);
  // Chưa có sản phẩm nào (đang tải, lỗi) thì còn một trang giới thiệu.
  const slideCount = Math.max(1, products.length);
  const active = ((index % slideCount) + slideCount) % slideCount;
  const playing = slideCount > 1 && !dragging && visible && !reducedMotion;

  const paginate = useCallback((step: number) => {
    setPage(([current]) => [current + step, step]);
  }, []);

  // Tự chạy: mỗi lần đổi trang thì hẹn giờ lại từ đầu.
  useEffect(() => {
    if (!playing) return undefined;
    const timer = window.setTimeout(() => paginate(1), AUTOPLAY_MS);
    return () => window.clearTimeout(timer);
  }, [active, paginate, playing]);

  // Dừng khi banner khuất hoặc app chạy nền (tiết kiệm pin, không "nhảy" trang ngầm).
  useEffect(() => {
    const root = rootRef.current;
    const onVisibility = () => setVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", onVisibility);
    let observer: IntersectionObserver | undefined;
    if (root && typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting && document.visibilityState !== "hidden"), { threshold: 0.35 });
      observer.observe(root);
    }
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      observer?.disconnect();
    };
  }, []);

  const onDragEnd = (_event: unknown, info: PanInfo) => {
    setDragging(false);
    const swipe = info.offset.x;
    if (swipe < -SWIPE_DISTANCE || info.velocity.x < -SWIPE_VELOCITY) paginate(1);
    else if (swipe > SWIPE_DISTANCE || info.velocity.x > SWIPE_VELOCITY) paginate(-1);
    window.setTimeout(() => { draggedRef.current = false; }, 0);
  };

  const product: ProductCardDto | undefined = products[active];
  const name = product ? getProductDisplayName(product) ?? product.name : "";
  const code = product ? visibleText(product.primary_code) ?? visibleText(product.model) ?? name : "";
  const percent = product ? getDiscountPercent(product.price, product.list_price) : null;
  const headline = product ? getStageHeadline(product) : ["Đúng dụng cụ,", "tốt công việc."];
  const specs = useKeySpecs(product?.slug, products[(active + 1) % slideCount]?.slug);
  const Headline = active === 0 ? m.h1 : m.h2;

  return (
    <section
      ref={rootRef}
      className="hero-carousel home-hero"
      aria-roledescription="carousel"
      aria-label="Nổi bật"
      onClickCapture={(event) => {
        // Một cú vuốt không được tính là bấm nút trong trang.
        if (draggedRef.current) { event.preventDefault(); event.stopPropagation(); }
      }}
    >
      <div className="hero-carousel__stage">
        <AnimatePresence initial={false} custom={direction}>
          <m.article
            key={index}
            className={`hero-slide ${product ? "hero-slide--product" : "hero-slide--brand"}`}
            aria-roledescription="slide"
            aria-label={`${active + 1} / ${slideCount}`}
            custom={direction}
            variants={slideVariants}
            initial="enter"
            animate="center"
            exit="exit"
            drag={slideCount > 1 ? "x" : false}
            dragDirectionLock
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.22}
            onDragStart={() => { draggedRef.current = true; setDragging(true); }}
            onDragEnd={onDragEnd}
          >
            <m.div className="hero-slide__copy" variants={copyVariants}>
              {/* Trang chủ có đúng một h1: câu của trang banner đầu tiên. */}
              <Headline variants={copyItem}>{headline[0]}<br />{headline[1]}</Headline>
              {specs.length ? <m.dl className="hero-slide__specs" variants={copyItem}>
                {specs.map((spec) => <div key={spec.code}><dt>{spec.label}</dt><dd><SpecValue value={spec.value} /></dd></div>)}
              </m.dl> : null}
              {product ? <m.div className="hero-slide__product" variants={copyItem}>
                <strong>{code}</strong>
                {code !== name && !specs.length ? <span className="hero-slide__name">{name}</span> : null}
                {ordering ? <span className="hero-slide__price">
                  {typeof product.price === "number" ? formatOrderMoney(product.price) : "Liên hệ báo giá"}
                  {percent && product.list_price ? <><s aria-label={`Giá niêm yết ${formatOrderMoney(product.list_price)}`}>{formatOrderMoney(product.list_price)}</s><em>−{percent}%</em></> : null}
                </span> : null}
              </m.div> : <m.p className="hero-slide__text" variants={copyItem}>{ordering ? "Xem hàng sẵn có, đặt ngay trên app." : "Xem tình trạng hàng trước khi liên hệ."}</m.p>}
              <m.button
                variants={copyItem}
                type="button"
                className="hero-slide__cta"
                whileTap={{ scale: 0.94 }}
                aria-label={product ? `Xem máy ${name}` : undefined}
                onClick={() => navigate(product ? createProductDetailPath(product.slug, "/home") : "/products", { animate: false })}
              >
                {product ? null : "Xem sản phẩm "}<UiIcon name="arrowRight" size={product ? 22 : 18} />
              </m.button>
            </m.div>
            <m.div className="hero-slide__media" variants={mediaVariants} aria-hidden={product ? undefined : true}
              onLoadCapture={(event) => {
                // Máy nằm ngang (kéo cắt cành, bàn cắt) dùng khung rộng hơn để không bị thu nhỏ giữa khoảng trống.
                const image = event.target as HTMLImageElement;
                event.currentTarget.toggleAttribute("data-wide", image.naturalWidth > image.naturalHeight * 1.6);
              }}>
              {product
                ? <PublicImage media={product.cover_media} alt={product.name} eager />
                : <img src={MACHINE_IMAGES.DCPB968} alt="" draggable={false} />}
            </m.div>
          </m.article>
        </AnimatePresence>
      </div>

      {slideCount > 1 ? (
        <div className="hero-carousel__dots" role="tablist" aria-label="Chọn trang banner">
          {Array.from({ length: slideCount }, (_, dot) => (
            <button
              key={dot}
              type="button"
              role="tab"
              aria-selected={active === dot}
              aria-label={`Trang ${dot + 1}`}
              className={active === dot ? "is-active" : undefined}
              onClick={() => { if (dot !== active) setPage(([current]) => [current + dot - active, dot > active ? 1 : -1]); }}
            >
              <span>
                {active === dot ? (
                  <m.i
                    key={`${index}-${playing}`}
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: playing ? 1 : 0.0001 }}
                    transition={{ duration: playing ? AUTOPLAY_MS / 1000 : 0, ease: "linear" }}
                  />
                ) : null}
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
};
