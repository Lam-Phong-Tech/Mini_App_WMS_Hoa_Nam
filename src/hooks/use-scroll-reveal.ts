import { RefObject, useEffect } from "react";

import { loadGsap, prefersReducedMotion } from "@/motion/gsap";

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
].join(", ");

/**
 * Hiệu ứng "hiện khi lướt" cho toàn app.
 * - IntersectionObserver phát hiện khối đi vào màn hình (chính xác cả trong
 *   vùng cuộn lồng nhau và hàng ảo của TanStack Virtual).
 * - GSAP chạy chuyển động: các khối vào cùng lúc được gom thành một nhóm và
 *   hiện so le (stagger), chỉ dùng opacity/transform nên không đổi bố cục.
 * Nội dung chỉ bị ẩn khi khung đã gắn lớp `hn-reveal-ready`; thiếu
 * IntersectionObserver hoặc người dùng bật giảm chuyển động thì không ẩn gì.
 */
export const useScrollReveal = (rootRef: RefObject<HTMLElement>): void => {
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof IntersectionObserver === "undefined" || typeof MutationObserver === "undefined") return undefined;
    if (prefersReducedMotion()) return undefined;

    let disposed = false;
    let batchFrame = 0;
    const pending: HTMLElement[] = [];

    const flush = () => {
      batchFrame = 0;
      const batch = pending.splice(0).filter((element) => element.isConnected);
      if (!batch.length) return;
      const show = () => batch.forEach((element) => element.removeAttribute("data-reveal"));
      void loadGsap().then(({ gsap }) => {
        if (disposed) return show();
        gsap.set(batch, { autoAlpha: 0, y: 26, transition: "none" });
        show();
        gsap.to(batch, {
          autoAlpha: 1,
          y: 0,
          duration: 0.7,
          ease: "power3.out",
          stagger: { each: 0.07, from: "start" },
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
    }, { rootMargin: "0px 0px -4% 0px", threshold: 0.06 });

    const seen = new WeakSet<Element>();
    const scan = () => {
      root.querySelectorAll<HTMLElement>(REVEAL_SELECTOR).forEach((element) => {
        if (seen.has(element)) return;
        seen.add(element);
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
      if (scanFrame) window.cancelAnimationFrame(scanFrame);
      if (batchFrame) window.cancelAnimationFrame(batchFrame);
      root.classList.remove("hn-reveal-ready");
      root.querySelectorAll<HTMLElement>("[data-reveal]").forEach((element) => element.removeAttribute("data-reveal"));
    };
  }, [rootRef]);
};
