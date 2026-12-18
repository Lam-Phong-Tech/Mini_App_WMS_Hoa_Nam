import { RefObject, useEffect } from "react";

/** Khối nội dung được làm hiện dần (trượt lên nhẹ) khi lướt tới. */
export const REVEAL_SELECTOR = [
  ".product-card",
  ".home-hero",
  ".home-category-item",
  ".promo-card",
  ".domain-card",
  ".content-section > .section-heading",
  ".order-card",
  ".order-lines > li",
  ".order-session-orders > li",
  ".detail-template__panel",
  ".detail-template__information",
  ".catalogue-skeleton__card",
].join(", ");

const REVEAL_DONE_MS = 900;

/**
 * Hiệu ứng "hiện khi lướt" cho toàn app, chỉ dùng opacity/transform nên không
 * đổi bố cục (an toàn với hàng ảo của TanStack). Nội dung chỉ bị ẩn khi khung
 * đã gắn lớp `hn-reveal-ready`; thiếu IntersectionObserver hoặc người dùng bật
 * giảm chuyển động thì không ẩn gì cả.
 */
export const useScrollReveal = (rootRef: RefObject<HTMLElement>): void => {
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof IntersectionObserver === "undefined" || typeof MutationObserver === "undefined") return undefined;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return undefined;

    const timers = new Set<number>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const element = entry.target as HTMLElement;
        observer.unobserve(element);
        element.classList.add("is-revealed");
        const timer = window.setTimeout(() => {
          timers.delete(timer);
          element.removeAttribute("data-reveal");
          element.classList.remove("is-revealed");
          element.style.removeProperty("--reveal-delay");
        }, REVEAL_DONE_MS);
        timers.add(timer);
      }
    }, { rootMargin: "0px 0px -4% 0px", threshold: 0.06 });

    const seen = new WeakSet<Element>();
    const scan = () => {
      root.querySelectorAll<HTMLElement>(REVEAL_SELECTOR).forEach((element) => {
        if (seen.has(element)) return;
        seen.add(element);
        const siblings = element.parentElement ? Array.from(element.parentElement.children) : [element];
        const index = Math.max(0, siblings.indexOf(element)) % 4;
        element.style.setProperty("--reveal-delay", `${index * 70}ms`);
        element.setAttribute("data-reveal", "");
        observer.observe(element);
      });
    };

    let frame = 0;
    const mutations = new MutationObserver(() => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        scan();
      });
    });

    root.classList.add("hn-reveal-ready");
    scan();
    mutations.observe(root, { childList: true, subtree: true });

    return () => {
      mutations.disconnect();
      observer.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
      timers.forEach((timer) => window.clearTimeout(timer));
      root.classList.remove("hn-reveal-ready");
      root.querySelectorAll<HTMLElement>("[data-reveal]").forEach((element) => {
        element.removeAttribute("data-reveal");
        element.classList.remove("is-revealed");
      });
    };
  }, [rootRef]);
};
