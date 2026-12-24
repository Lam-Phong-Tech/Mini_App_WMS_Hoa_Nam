import { CSSProperties, MutableRefObject, ReactNode, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Swiper as SwiperInstance } from "swiper";

import { UiIcon } from "@/components/ui-icon";
import { prefersReducedMotion } from "@/motion/gsap";

export interface CarouselSlide {
  key: string;
  /** Tên trang, đọc kèm số thứ tự. */
  label?: string;
  className?: string;
  /** `near`: carousel đã từng hiện trên màn, và đây là trang đang xem hoặc trang kề (chỉ khi đó mới tải thêm dữ liệu). */
  render: (state: { active: boolean; near: boolean }) => ReactNode;
}

interface AutoCarouselProps {
  label: string;
  slides: CarouselSlide[];
  className?: string;
  /** Mili giây mỗi trang; 0 là không tự chạy. */
  interval?: number;
  gap?: number;
  onActiveChange?: (index: number) => void;
  /** Nơi khác trong trang (hàng ảnh nhỏ) điều khiển được carousel. */
  controller?: MutableRefObject<((index: number) => void) | null>;
  initialIndex?: number;
  showControls?: boolean;
}

/** Chạm vào carousel xong thì để yên từng này rồi mới tự chạy tiếp. */
const RESUME_AFTER_TOUCH_MS = 5000;
const SLIDE_SPEED_MS = 620;

/* Trạng thái chung của mọi carousel: khách bấm "Tạm dừng" ở một chỗ thì dừng cả app,
   và mỗi lúc chỉ một carousel (cái vừa hiện ra sau cùng) được tự chạy. */
let userPaused = false;
let visible: symbol[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const setPaused = (value: boolean) => { userPaused = value; emit(); };
const setVisible = (id: symbol, shown: boolean) => {
  const next = visible.filter((item) => item !== id);
  if (shown) next.push(id);
  visible = next;
  emit();
};

export const isNearSlide = (index: number, active: number, count: number): boolean => {
  const distance = Math.abs(index - active);
  return Math.min(distance, count - distance) <= 1;
};

/**
 * Carousel dùng chung của app, chạy bằng Swiper (swiperjs.com).
 * - Khung và các trang do React vẽ sẵn, CSS lo bề rộng: Swiper tải sau (gói riêng) mà không làm trang giật.
 *   Chưa tải được Swiper thì vẫn vuốt được bằng cuộn ngang của trình duyệt.
 * - Tự chạy theo chính thanh tiến độ của chấm đang sáng (hết thanh thì sang trang), nên thứ khách thấy
 *   và lúc đổi trang luôn khớp nhau. Dừng khi: khuất màn hình, đang chạm, có tấm chọn mở, khách bấm
 *   "Tạm dừng", máy bật giảm chuyển động.
 * - Mỗi trang nhận biến `--p` (−1…1, vị trí so với giữa khung) để ảnh máy lệch lớp theo tay vuốt.
 */
export const AutoCarousel = ({ label, slides, className = "", interval = 5200, gap = 12, onActiveChange, controller, initialIndex = 0, showControls = true }: AutoCarouselProps) => {
  const count = slides.length;
  const [id] = useState(() => Symbol("carousel"));
  const [active, setActive] = useState(() => Math.min(initialIndex, Math.max(0, count - 1)));
  const [seen, setSeen] = useState(typeof IntersectionObserver === "undefined");
  const [held, setHeld] = useState(false);
  const [reduced] = useState(prefersReducedMotion);
  const paused = useSyncExternalStore(subscribe, () => userPaused, () => false);
  const leading = useSyncExternalStore(subscribe, () => visible[visible.length - 1] === id, () => false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<HTMLDivElement | null>(null);
  const swiperRef = useRef<SwiperInstance | null>(null);
  const draggedAt = useRef(0);
  const onActiveRef = useRef(onActiveChange);
  onActiveRef.current = onActiveChange;
  const signature = slides.map((slide) => slide.key).join("|");
  const autoplays = interval > 0 && count > 1 && !reduced;
  const playing = autoplays && leading && !held && !paused;

  useEffect(() => {
    const view = viewRef.current;
    const root = rootRef.current;
    setActive(Math.min(initialIndex, Math.max(0, count - 1)));
    if (!view || !root || count < 2) return undefined;
    let disposed = false;
    let resumeTimer = 0;
    void import("swiper").then(({ Swiper }) => {
      if (disposed) return;
      const paint = (swiper: SwiperInstance) => {
        for (const slide of swiper.slides as Array<HTMLElement & { progress?: number }>) {
          const value = Math.max(-1, Math.min(1, slide.progress ?? 0)).toFixed(3);
          if (slide.dataset.p === value) continue;
          slide.dataset.p = value;
          slide.style.setProperty("--p", value);
          slide.style.setProperty("--q", String(Math.abs(Number(value))));
        }
      };
      const shown = view.clientWidth / ((view.querySelector<HTMLElement>(".swiper-slide")?.offsetWidth ?? view.clientWidth) + gap);
      const loop = count > Math.ceil(shown);
      swiperRef.current = new Swiper(view, {
        slidesPerView: "auto",
        centeredSlides: true,
        spaceBetween: gap,
        speed: reduced ? 0 : SLIDE_SPEED_MS,
        loop,
        rewind: !loop,
        initialSlide: Math.min(initialIndex, count - 1),
        watchSlidesProgress: true,
        threshold: 6,
        // Mặc định Swiper không cho vuốt khi nút dưới tay đang giữ tiêu điểm; ở đây cả trang là một nút.
        focusableElements: "input, select, textarea",
        longSwipesRatio: 0.22,
        on: {
          setTranslate: paint,
          setTransition: (_swiper, duration) => root.style.setProperty("--slide-ms", `${duration}ms`),
          realIndexChange: (swiper) => { setActive(swiper.realIndex); onActiveRef.current?.(swiper.realIndex); },
          touchStart: () => { window.clearTimeout(resumeTimer); setHeld(true); },
          sliderMove: () => { draggedAt.current = Date.now(); },
          touchEnd: () => { window.clearTimeout(resumeTimer); resumeTimer = window.setTimeout(() => setHeld(false), RESUME_AFTER_TOUCH_MS); },
        },
      });
      // Lớp `swiper-initialized` vừa bật có thể đổi bề rộng trang: đo lại một lần.
      swiperRef.current.update();
      paint(swiperRef.current);
    }, () => undefined);
    const observer = typeof IntersectionObserver === "undefined" ? null
      : new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting) setSeen(true);
        setVisible(id, entry.isIntersecting && entry.intersectionRatio >= 0.55);
      }, { threshold: [0, 0.55] });
    observer?.observe(view);
    return () => {
      disposed = true;
      window.clearTimeout(resumeTimer);
      observer?.disconnect();
      setVisible(id, false);
      // cleanStyles = false: React gỡ cả khung ngay sau đó.
      swiperRef.current?.destroy(true, false);
      swiperRef.current = null;
    };
    // `key={signature}` bên dưới dựng lại khung khi danh sách trang đổi, nên chỉ chạy lại theo signature.
  }, [signature]);

  const goTo = useCallback((index: number) => {
    const swiper = swiperRef.current;
    if (!swiper) {
      const view = viewRef.current;
      const slide = view?.querySelectorAll<HTMLElement>(".swiper-slide")[index];
      if (view && slide) view.scrollTo({ left: slide.offsetLeft - (view.clientWidth - slide.offsetWidth) / 2, behavior: "smooth" });
      setActive(index);
      onActiveRef.current?.(index);
    } else if (swiper.params.loop) swiper.slideToLoop(index);
    else swiper.slideTo(index);
  }, []);
  useEffect(() => {
    if (!controller) return undefined;
    controller.current = goTo;
    return () => { controller.current = null; };
  }, [controller, goTo]);

  if (!count) return null;
  return <div ref={rootRef} className={`carousel ${className}`.trim()} role="group" aria-roledescription="carousel" aria-label={label}
    data-playing={playing || undefined} style={{ "--gap": `${gap}px`, "--interval": `${interval}ms` } as CSSProperties}>
    {/* Nhả tay sau khi vuốt không phải là bấm. Swiper tự chặn nhưng đôi khi chậm hơn sự kiện click một nhịp. */}
    <div key={signature} ref={viewRef} className={`swiper carousel__view${count === 1 ? " is-single" : ""}`}
      onClickCapture={(event) => { if (Date.now() - draggedAt.current < 300) { event.preventDefault(); event.stopPropagation(); } }}>
      <ul className="swiper-wrapper">
        {slides.map((slide, index) => <li key={slide.key} className={`swiper-slide ${slide.className ?? ""}`.trim()} aria-label={`${index + 1} / ${count}${slide.label ? `: ${slide.label}` : ""}`}>
          {slide.render({ active: index === active, near: (seen || count === 1) && isNearSlide(index, active, count) })}
        </li>)}
      </ul>
    </div>
    {showControls && count > 1 ? <div className="carousel__bar">
      <div className="carousel__dots">
        {slides.map((slide, index) => <button key={slide.key} type="button" className={index === active ? "is-active" : undefined}
          aria-label={`Trang ${index + 1} / ${count}${slide.label ? `: ${slide.label}` : ""}`} aria-current={index === active ? "true" : undefined} onClick={() => goTo(index)}>
          <span>{index === active ? <i className={autoplays ? "carousel__progress" : undefined} onAnimationEnd={() => { if (swiperRef.current) swiperRef.current.slideNext(); else goTo((active + 1) % count); }} /> : null}</span>
        </button>)}
      </div>
      {autoplays ? <button type="button" className="carousel__pause" aria-label={paused ? "Tiếp tục tự chạy" : "Tạm dừng tự chạy"} onClick={() => setPaused(!paused)}>
        <UiIcon name={paused ? "playSolid" : "pause"} size={15} />
      </button> : null}
    </div> : null}
  </div>;
};
