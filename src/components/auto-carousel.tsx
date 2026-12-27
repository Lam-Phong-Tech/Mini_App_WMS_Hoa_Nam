import { CSSProperties, MutableRefObject, ReactNode, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Swiper as SwiperInstance } from "swiper";

import { UiIcon } from "@/components/ui-icon";
import { prefersReducedMotion } from "@/motion/reduced-motion";
import { recallPlace, rememberPlace, usePlaceKey } from "@/motion/rail-memory";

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
  /** Khoảng giữa hai trang (px). Không đặt thì hàng thẻ cách 12px, còn trang rộng cả khung thì cách đúng bằng lề nội dung: trang bên cạnh nằm trọn ngoài màn, không ló một vệt ở mép. */
  gap?: number;
  onActiveChange?: (index: number) => void;
  /** Nơi khác trong trang (hàng ảnh nhỏ) điều khiển được carousel. */
  controller?: MutableRefObject<((index: number) => void) | null>;
  initialIndex?: number;
  showControls?: boolean;
  /** "start": hàng nhiều thẻ, thẻ đang xem nằm sát lề trái. "center": mỗi trang một thẻ ở giữa khung. */
  align?: "center" | "start";
}

/** Chạm vào carousel xong thì để yên từng này rồi mới tự chạy tiếp. */
const RESUME_AFTER_TOUCH_MS = 4000;
/** Chỉ đặt tay để cuộn trang thì gần như chạy tiếp ngay. */
const RESUME_AFTER_TAP_MS = 500;
/** Vừa bấm một nút trong thẻ (thêm vào giỏ, tăng số lượng, dùng mã) thì có thể bấm tiếp: hàng không được trôi đi dưới ngón tay. */
const RESUME_AFTER_ACTION_MS = 15_000;
const SLIDE_SPEED_MS = 620;
const RAIL_GAP_PX = 12;

const readGutter = (element: Element): number => parseFloat(getComputedStyle(element).getPropertyValue("--hn-gutter")) || 16;

/**
 * Cần lặp danh sách trang mấy lần để chạy vòng liền mạch. Chạy tới cuối rồi giật cả dãy về đầu trông như lỗi, nên
 * thiếu trang thì vẽ thêm một lượt nữa. `shown`: số trang vừa một khung hình.
 */
export const getLoopCopies = (count: number, shown: number, centered: boolean): number =>
  Math.max(1, Math.ceil((centered ? Math.ceil(shown) + 2 : 2 * Math.ceil(shown)) / count));

/* Khách bấm "Tạm dừng" ở một carousel thì mọi carousel trong app cùng dừng. */
let userPaused = false;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const setPaused = (value: boolean) => { userPaused = value; listeners.forEach((listener) => listener()); };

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
 * - Không bao giờ treo: khi trình duyệt giành cú chạm để cuộn trang (pointercancel), Swiper không nhận được
 *   lúc nhấc tay. Vì vậy mỗi lần chạm chỉ giữ yên có hạn, hết hạn thì tự đưa trang về đúng chỗ và chạy tiếp.
 * - Mỗi trang nhận biến `--p` (−1…1, vị trí so với giữa khung) để ảnh máy lệch lớp theo tay vuốt.
 */
export const AutoCarousel = ({ label, slides, className = "", interval = 5200, gap: fixedGap, onActiveChange, controller, initialIndex = 0, showControls = true, align = "center" }: AutoCarouselProps) => {
  const count = slides.length;
  // Nơi gọi tự điều khiển (`controller`) thì tự nhớ trang; còn lại bấm Quay lại là hàng vẫn ở chỗ vừa rời.
  const placeKey = usePlaceKey(label);
  const getStart = () => Math.min((controller ? undefined : recallPlace(placeKey)) ?? initialIndex, Math.max(0, count - 1));
  const [active, setActive] = useState(getStart);
  const [seen, setSeen] = useState(typeof IntersectionObserver === "undefined");
  /** "touch": tay đang đặt trên hàng, thanh tiến độ đứng tại chỗ. "action": vừa bấm nút trong thẻ, nghỉ hẳn một lúc. */
  const [held, setHeld] = useState<"touch" | "action" | null>(null);
  const [reduced] = useState(prefersReducedMotion);
  const [onScreen, setOnScreen] = useState(false);
  /** Mọi thẻ đã nằm gọn trong khung (máy tính bảng, ít sản phẩm): không có gì để chạy. */
  const [locked, setLocked] = useState(false);
  /** Đếm lượt tự chạy, để thanh tiến độ luôn chạy lại từ đầu kể cả khi trang không đổi. */
  const [turn, setTurn] = useState(0);
  const paused = useSyncExternalStore(subscribe, () => userPaused, () => false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<HTMLDivElement | null>(null);
  const swiperRef = useRef<SwiperInstance | null>(null);
  const draggedAt = useRef(0);
  const onActiveRef = useRef(onActiveChange);
  onActiveRef.current = onActiveChange;
  const [copies, setCopies] = useState(1);
  const signature = `${copies}|${slides.map((slide) => slide.key).join("|")}`;
  const total = count * copies;
  const autoplays = interval > 0 && count > 1 && !reduced && !locked;
  const playing = autoplays && onScreen && !held && !paused;

  /** Quên cú chạm dang dở và đưa trang về đúng chỗ. */
  const settle = useCallback(() => {
    const swiper = swiperRef.current;
    if (!swiper || swiper.destroyed) return;
    Object.assign(swiper.touchEventsData, { isTouched: false, isMoved: false, startMoving: false, pointerId: null, touchId: null });
    if (!swiper.animating) swiper.slideToClosest();
  }, []);
  const advance = () => {
    setTurn((value) => value + 1);
    const swiper = swiperRef.current;
    if (!swiper) { goTo((active + 1) % count); return; }
    // App vừa chạy nền giữa lúc chuyển trang thì Swiper tưởng vẫn đang chuyển và từ chối sang trang.
    swiper.animating = false;
    settle();
    swiper.slideNext();
  };

  useEffect(() => {
    const view = viewRef.current;
    const root = rootRef.current;
    const start = getStart();
    setActive(start);
    if (!view || !root || count < 2) return undefined;
    const centered = align === "center";
    const gutter = centered ? 0 : readGutter(view);
    const gap = fixedGap ?? (centered ? readGutter(view) : RAIL_GAP_PX);
    /** Số lượt lặp cần cho bề rộng hiện tại; mọi thẻ đã vừa khung thì không cần chạy. */
    const measureCopies = () => {
      const step = (view.querySelector<HTMLElement>(".swiper-slide")?.offsetWidth ?? view.clientWidth) + gap;
      if (!centered && count * step - gap + 2 * gutter <= view.clientWidth + 1) return 1;
      return getLoopCopies(count, view.clientWidth / step, centered);
    };
    const wanted = measureCopies();
    if (wanted !== copies) { setCopies(wanted); return undefined; }
    const builtWidth = view.clientWidth;
    let disposed = false;
    let resumeTimer = 0;
    let touching = false;
    const hold = (ms: number) => {
      window.clearTimeout(resumeTimer);
      setHeld(ms === RESUME_AFTER_ACTION_MS ? "action" : "touch");
      resumeTimer = window.setTimeout(() => { settle(); setHeld(null); }, ms);
    };
    const onDown = () => { touching = true; hold(RESUME_AFTER_TOUCH_MS); };
    const onUp = (event: Event) => {
      if (!touching) return;
      touching = false;
      const dragged = Date.now() - draggedAt.current < 400;
      const pressed = !dragged && event.type === "pointerup" && event.target instanceof Element && view.contains(event.target) && event.target.closest("button, a, input");
      hold(pressed ? RESUME_AFTER_ACTION_MS : dragged ? RESUME_AFTER_TOUCH_MS : RESUME_AFTER_TAP_MS);
      // Swiper xử lý nhấc tay trước; nếu nó bỏ lỡ thì trang vẫn được đưa về đúng chỗ.
      window.setTimeout(settle, 60);
    };
    const ends = ["pointerup", "pointercancel", "touchend", "touchcancel"] as const;
    view.addEventListener("pointerdown", onDown, { passive: true });
    ends.forEach((type) => window.addEventListener(type, onUp, { capture: true, passive: true }));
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
      const step = (view.querySelector<HTMLElement>(".swiper-slide")?.offsetWidth ?? view.clientWidth) + gap;
      const loop = centered || count * step - gap + 2 * gutter > view.clientWidth + 1;
      swiperRef.current = new Swiper(view, {
        slidesPerView: "auto",
        centeredSlides: centered,
        slidesOffsetBefore: gutter,
        slidesOffsetAfter: gutter,
        spaceBetween: gap,
        speed: reduced ? 0 : SLIDE_SPEED_MS,
        loop,
        initialSlide: start,
        watchSlidesProgress: true,
        threshold: 6,
        // Mặc định Swiper không cho vuốt khi nút dưới tay đang giữ tiêu điểm; ở đây cả trang là một nút.
        focusableElements: "input, select, textarea",
        longSwipesRatio: 0.22,
        on: {
          setTranslate: paint,
          setTransition: (_swiper, duration) => root.style.setProperty("--slide-ms", `${duration}ms`),
          realIndexChange: (swiper) => { const index = swiper.realIndex % count; rememberPlace(placeKey, index); setActive(index); onActiveRef.current?.(index); },
          // Xoay máy bảng: khung rộng hơn có thể cần thêm một lượt trang, hoặc đã vừa mọi thẻ thì bỏ lượt lặp để không hiện một
          // thẻ hai lần. Chỉ bớt khi khung đổi bề rộng thật: Swiper cũng gọi resize lúc vừa dựng, bớt lúc đó là dựng lại mãi.
          resize: () => { const next = measureCopies(); if (next > copies || (next === 1 && copies > 1 && view.clientWidth !== builtWidth)) setCopies(next); },
          sliderMove: () => { draggedAt.current = Date.now(); hold(RESUME_AFTER_TOUCH_MS); },
          lock: () => setLocked(true),
          unlock: () => setLocked(false),
        },
      });
      // Lớp `swiper-initialized` vừa bật có thể đổi bề rộng trang: đo lại một lần.
      swiperRef.current.update();
      paint(swiperRef.current);
    }, () => undefined);
    const observer = typeof IntersectionObserver === "undefined" ? null
      : new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting) setSeen(true);
        setOnScreen(entry.isIntersecting && entry.intersectionRatio >= 0.5);
      }, { threshold: [0, 0.5] });
    observer?.observe(view);
    return () => {
      disposed = true;
      window.clearTimeout(resumeTimer);
      observer?.disconnect();
      view.removeEventListener("pointerdown", onDown);
      ends.forEach((type) => window.removeEventListener(type, onUp, { capture: true }));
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
      if (view && slide) view.scrollTo({ left: align === "start" ? slide.offsetLeft - readGutter(view) : slide.offsetLeft - (view.clientWidth - slide.offsetWidth) / 2, behavior: "smooth" });
      setActive(index);
      onActiveRef.current?.(index);
    } else if (swiper.params.loop) {
      // Có nhiều lượt trang thì tới lượt gần nhất, không chạy ngược qua cả dãy.
      const from = swiper.realIndex;
      const candidates = Array.from({ length: total / count }, (_, copy) => index + copy * count);
      const distance = (target: number) => { const gapTo = Math.abs(target - from); return Math.min(gapTo, total - gapTo); };
      swiper.slideToLoop(candidates.reduce((best, target) => (distance(target) < distance(best) ? target : best)));
    } else swiper.slideTo(index);
  }, [align, count, total]);
  useEffect(() => {
    if (!controller) return undefined;
    controller.current = goTo;
    return () => { controller.current = null; };
  }, [controller, goTo]);

  if (!count) return null;
  return <div ref={rootRef} className={`carousel ${align === "start" ? "carousel--rail " : ""}${className}`.trim()} role="group" aria-roledescription="carousel" aria-label={label}
    data-playing={playing || undefined} data-waiting={(autoplays && !paused && held === "touch") || undefined} style={{ "--gap": fixedGap !== undefined ? `${fixedGap}px` : align === "start" ? `${RAIL_GAP_PX}px` : "var(--hn-gutter)", "--interval": `${interval}ms` } as CSSProperties}>
    {/* Nhả tay sau khi vuốt không phải là bấm. Swiper tự chặn nhưng đôi khi chậm hơn sự kiện click một nhịp. */}
    <div key={signature} ref={viewRef} className={`swiper carousel__view${count === 1 ? " is-single" : ""}`}
      onClickCapture={(event) => { if (Date.now() - draggedAt.current < 300) { event.preventDefault(); event.stopPropagation(); } }}>
      <ul className="swiper-wrapper">
        {Array.from({ length: copies }, (_, copy) => slides.map((slide, index) => <li key={`${slide.key}~${copy}`} className={`swiper-slide ${slide.className ?? ""}`.trim()} aria-label={`${index + 1} / ${count}${slide.label ? `: ${slide.label}` : ""}`}>
          {slide.render({ active: index === active, near: (seen || count === 1) && isNearSlide(index, active, count) })}
        </li>))}
      </ul>
    </div>
    {showControls && count > 1 && !locked ? <div className="carousel__bar">
      <div className="carousel__dots">
        {slides.map((slide, index) => <button key={slide.key} type="button" className={index === active ? "is-active" : undefined}
          aria-label={`Trang ${index + 1} / ${count}${slide.label ? `: ${slide.label}` : ""}`} aria-current={index === active ? "true" : undefined} onClick={() => goTo(index)}>
          <span>{index === active ? <i key={turn} className={autoplays ? "carousel__progress" : undefined} onAnimationEnd={advance} /> : null}</span>
        </button>)}
      </div>
      {autoplays ? <button type="button" className="carousel__pause" aria-label={paused ? "Tiếp tục tự chạy" : "Tạm dừng tự chạy"} onClick={() => setPaused(!paused)}>
        <UiIcon name={paused ? "playSolid" : "pause"} size={15} />
      </button> : null}
    </div> : null}
  </div>;
};
