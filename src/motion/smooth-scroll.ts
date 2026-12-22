import type Lenis from "lenis";
import { RefObject, useEffect } from "react";

import { loadGsap, prefersReducedMotion } from "./gsap";

const instances: Lenis[] = [];
const easeOutExpo = (t: number) => (t === 1 ? 1 : 1 - 2 ** (-10 * t));

/**
 * Lenis cho vùng cuộn của mỗi trang (ZaUI `.hn-page`, không phải window).
 * - Chuột/bàn di chuột: cuộn có quán tính mượt.
 * - Cảm ứng (điện thoại, máy tính bảng): giữ cuộn gốc của máy vì đã mượt và
 *   đúng cảm giác hệ điều hành. Ở đó Lenis không làm gì ngoài một vòng lặp
 *   khung hình chạy mãi, nên không nạp thư viện và không tạo vòng lặp.
 * - Đồng bộ với GSAP ScrollTrigger để các hiệu ứng theo cuộn khớp nhau.
 */
const hasFinePointer = (): boolean => typeof window.matchMedia === "function"
  && window.matchMedia("(hover: hover) and (pointer: fine)").matches;

export const useSmoothScroll = (contentRef: RefObject<HTMLElement>): void => {
  useEffect(() => {
    const content = contentRef.current;
    const wrapper = content?.closest<HTMLElement>(".hn-page");
    if (!content || !wrapper || prefersReducedMotion() || !hasFinePointer()) return undefined;

    let disposed = false;
    let lenis: Lenis | null = null;
    void import("lenis").then(({ default: LenisScroller }) => {
      if (disposed) return undefined;
      lenis = new LenisScroller({
        wrapper,
        content,
        smoothWheel: true,
        syncTouch: false,
        lerp: 0.11,
        allowNestedScroll: true,
        autoRaf: true,
      });
      instances.push(lenis);
      const active = lenis;
      return loadGsap().then(({ ScrollTrigger }) => {
        if (!disposed) active.on("scroll", ScrollTrigger.update);
      });
    }).catch(() => undefined);

    return () => {
      disposed = true;
      if (!lenis) return;
      lenis.destroy();
      const index = instances.indexOf(lenis);
      if (index >= 0) instances.splice(index, 1);
    };
  }, [contentRef]);
};

/** Cuộn mượt tới vị trí/phần tử trong trang đang mở (dùng Lenis nếu có). */
export const smoothScrollTo = (target: number | HTMLElement, fallbackScroller?: HTMLElement | null): void => {
  const lenis = instances[instances.length - 1];
  if (lenis) {
    lenis.scrollTo(target, { duration: 0.9, easing: easeOutExpo });
    return;
  }
  const scroller = fallbackScroller ?? document.querySelector<HTMLElement>(".hn-page");
  if (!scroller) return;
  const top = typeof target === "number" ? target : target.offsetTop;
  scroller.scrollTo({ top, behavior: prefersReducedMotion() ? "auto" : "smooth" });
};
