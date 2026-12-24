import { RefObject, useEffect } from "react";

import { loadGsap, prefersReducedMotion } from "@/motion/gsap";
import { isReturningFromBack, markNavBack } from "@/motion/nav";

/** Khối nội dung được làm hiện dần (trượt lên nhẹ) khi lướt tới. */
export const REVEAL_SELECTOR = [
  ".product-card",
  ".home-category-item",
  ".promo-card",
  ".domain-card",
  ".content-section > .section-heading",
  ".promo-strip__head",
  ".order-card",
  ".order-lines > li",
  ".order-session-orders > li",
  ".detail-template__panel",
  ".detail-template__information",
  ".catalogue-skeleton__card",
  ".help-steps > li",
  ".faq-list > *",
  ".carousel",
  ".category-thumbs",
  ".support-channels",
  ".support-order",
  ".support-hub > *",
].join(", ");

/** Lướt nhanh hơn ngưỡng này (px/ms) thì bỏ hiệu ứng: khối phải có sẵn khi tới nơi, không để màn hình trống. */
export const FAST_SCROLL_PX_PER_MS = 1.6;
/** Thời lượng ngắn, trượt ít: đủ thấy chuyển động mà không làm nội dung "đến muộn". */
export const REVEAL_MOTION = { duration: 0.42, offset: 14, staggerEach: 0.045, staggerMax: 0.18 } as const;

/**
 * Hiệu ứng "hiện khi lướt" cho toàn app.
 * - IntersectionObserver phát hiện khối đi vào màn hình (chính xác cả trong
 *   vùng cuộn lồng nhau và hàng ảo của TanStack Virtual).
 * - GSAP chạy chuyển động: các khối vào cùng lúc được gom thành một nhóm và
 *   hiện so le (stagger), chỉ dùng opacity/transform nên không đổi bố cục.
 * Nội dung chỉ bị ẩn khi khung đã gắn lớp `hn-reveal-ready`; thiếu
 * IntersectionObserver hoặc người dùng bật giảm chuyển động thì không ẩn gì.
 * - Hai trường hợp hiện ngay, không chạy hiệu ứng: đang lướt nhanh (vuốt mạnh) và
 *   vừa quay lại trang trước. Chạy hiệu ứng lúc đó chỉ làm màn hình trống rồi chớp.
 */
export const useScrollReveal = (rootRef: RefObject<HTMLElement>): void => {
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof IntersectionObserver === "undefined" || typeof MutationObserver === "undefined") return undefined;
    if (prefersReducedMotion()) return undefined;

    let disposed = false;
    let batchFrame = 0;
    const pending: HTMLElement[] = [];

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

    const flush = () => {
      batchFrame = 0;
      const batch = pending.splice(0).filter((element) => element.isConnected);
      if (!batch.length) return;
      const show = () => batch.forEach((element) => element.removeAttribute("data-reveal"));
      if (performance.now() < fastUntil || isReturningFromBack()) return show();
      void loadGsap().then(({ gsap }) => {
        if (disposed) return show();
        gsap.set(batch, { autoAlpha: 0, y: REVEAL_MOTION.offset, transition: "none" });
        show();
        gsap.to(batch, {
          autoAlpha: 1,
          y: 0,
          duration: REVEAL_MOTION.duration,
          ease: "power2.out",
          stagger: { amount: Math.min(REVEAL_MOTION.staggerMax, REVEAL_MOTION.staggerEach * (batch.length - 1)), from: "start" },
          clearProps: "opacity,visibility,transform,transition",
        });
      }).catch(show);
    };

    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        pending.push(entry.target as HTMLElement);
      }
      if (pending.length && !batchFrame) batchFrame = window.requestAnimationFrame(flush);
      // Bắt đầu sớm một chút (trước khi khối chạm mép dưới) để lúc khối vào màn hình đã rõ gần hết.
    }, { rootMargin: "0px 0px 8% 0px", threshold: 0 });

    const seen = new WeakSet<Element>();
    const scan = () => {
      root.querySelectorAll<HTMLElement>(REVEAL_SELECTOR).forEach((element) => {
        if (seen.has(element)) return;
        seen.add(element);
        // Trong carousel, Swiper lo chuyển động của từng trang; cả khung carousel hiện một lần.
        if (element.closest(".swiper")) return;
        element.setAttribute("data-reveal", "");
        observer.observe(element);
      });
    };

    let scanFrame = 0;
    const mutations = new MutationObserver(() => {
      if (scanFrame) return;
      scanFrame = window.requestAnimationFrame(() => {
        scanFrame = 0;
        scan();
      });
    });

    root.classList.add("hn-reveal-ready");
    scan();
    mutations.observe(root, { childList: true, subtree: true });

    return () => {
      disposed = true;
      mutations.disconnect();
      observer.disconnect();
      document.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("popstate", onPopState);
      if (scanFrame) window.cancelAnimationFrame(scanFrame);
      if (batchFrame) window.cancelAnimationFrame(batchFrame);
      root.classList.remove("hn-reveal-ready");
      root.querySelectorAll<HTMLElement>("[data-reveal]").forEach((element) => element.removeAttribute("data-reveal"));
    };
  }, [rootRef]);
};
