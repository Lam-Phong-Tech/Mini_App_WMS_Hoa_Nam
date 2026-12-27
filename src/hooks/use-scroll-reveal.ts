import { RefObject, useEffect } from "react";

import { prefersReducedMotion } from "@/motion/reduced-motion";
import { isReturningFromBack, markNavBack } from "@/motion/nav";

/** Khối nội dung được làm hiện dần (trượt lên nhẹ) khi lướt tới. */
export const REVEAL_SELECTOR = [
  ".product-card",
  ".home-jobs",
  ".home-resume > *",
  ".order-card",
  ".order-peek",
  ".pd-section",
  ".step-list > li",
  ".qa-list > *",
  ".carousel",
  ".category-thumbs",
  ".support-channels",
  ".support-hub > *",
].join(", ");

/** Lướt nhanh hơn ngưỡng này (px/ms) thì bỏ hiệu ứng: khối phải có sẵn khi tới nơi, không để màn hình trống. */
export const FAST_SCROLL_PX_PER_MS = 1.6;
/** Thời lượng ngắn, trượt ít: đủ thấy chuyển động mà không làm nội dung "đến muộn". */
export const REVEAL_MOTION = { duration: 0.42, offset: 14, staggerEach: 0.045, staggerMax: 0.18 } as const;

/**
 * Hiệu ứng "hiện khi lướt" cho toàn app: khối nằm dưới màn hình được giấu sẵn, lướt tới thì trượt nhẹ lên và rõ dần.
 * - Khối khách đang nhìn thấy (vừa mở màn, vừa thay khung chờ) KHÔNG bao giờ bị giấu: giấu rồi hiện lại là chớp trắng.
 * - Chạy bằng Web Animations của trình duyệt, không chờ tải thư viện nào: mạng yếu thì nội dung vẫn hiện ngay.
 * - Hiện ngay, không chạy hiệu ứng: đang vuốt mạnh, vừa quay lại trang trước, máy bật giảm chuyển động.
 */
export const useScrollReveal = (rootRef: RefObject<HTMLElement>): void => {
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof IntersectionObserver === "undefined" || typeof MutationObserver === "undefined" || typeof root.animate !== "function") return undefined;
    if (prefersReducedMotion()) return undefined;

    // Tốc độ lướt gần nhất của vùng cuộn (sự kiện scroll không nổi bọt nên nghe ở pha capture).
    let lastScrollTop = 0;
    let lastScrollAt = 0;
    let fastUntil = 0;
    const onScroll = (event: Event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || !target.contains(root)) return;
      const now = performance.now();
      const elapsed = now - lastScrollAt;
      if (elapsed > 0 && elapsed < 120 && Math.abs(target.scrollTop - lastScrollTop) / elapsed > FAST_SCROLL_PX_PER_MS) fastUntil = now + 260;
      lastScrollTop = target.scrollTop;
      lastScrollAt = now;
    };
    const onPopState = () => markNavBack();
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("popstate", onPopState);

    const measured = new WeakSet<Element>();
    const observer = new IntersectionObserver((entries) => {
      const entering: HTMLElement[] = [];
      for (const entry of entries) {
        const element = entry.target as HTMLElement;
        if (entry.isIntersecting) {
          observer.unobserve(element);
          if (element.hasAttribute("data-reveal")) entering.push(element);
        } else if (!measured.has(element) && !isReturningFromBack()) element.setAttribute("data-reveal", "");
        measured.add(element);
      }
      const still = performance.now() < fastUntil || isReturningFromBack();
      const { duration, offset, staggerEach, staggerMax } = REVEAL_MOTION;
      entering.forEach((element, index) => {
        element.removeAttribute("data-reveal");
        if (still) return;
        element.animate([{ opacity: 0, transform: `translateY(${offset}px)` }, { opacity: 1, transform: "none" }], {
          duration: duration * 1000, delay: Math.min(staggerMax, staggerEach * index) * 1000, easing: "cubic-bezier(.22, .8, .24, 1)", fill: "backwards",
        });
      });
      // Bắt đầu sớm một chút (trước khi khối chạm mép dưới) để lúc khối vào màn hình đã rõ gần hết.
    }, { rootMargin: "0px 0px 8% 0px", threshold: 0 });

    const seen = new WeakSet<Element>();
    const scan = () => root.querySelectorAll<HTMLElement>(REVEAL_SELECTOR).forEach((element) => {
      if (seen.has(element)) return;
      seen.add(element);
      // Trong carousel, Swiper lo chuyển động của từng trang; cả khung carousel hiện một lần.
      if (!element.closest(".swiper")) observer.observe(element);
    });

    let scanFrame = 0;
    const mutations = new MutationObserver(() => {
      if (!scanFrame) scanFrame = window.requestAnimationFrame(() => { scanFrame = 0; scan(); });
    });
    root.classList.add("hn-reveal-ready");
    scan();
    mutations.observe(root, { childList: true, subtree: true });

    return () => {
      mutations.disconnect();
      observer.disconnect();
      document.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("popstate", onPopState);
      if (scanFrame) window.cancelAnimationFrame(scanFrame);
      root.classList.remove("hn-reveal-ready");
      root.querySelectorAll<HTMLElement>("[data-reveal]").forEach((element) => element.removeAttribute("data-reveal"));
    };
  }, [rootRef]);
};
