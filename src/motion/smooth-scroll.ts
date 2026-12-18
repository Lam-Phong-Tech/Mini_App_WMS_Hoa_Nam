import Lenis from "lenis";
import { RefObject, useEffect } from "react";

import { loadGsap, prefersReducedMotion } from "./gsap";

const instances: Lenis[] = [];
const easeOutExpo = (t: number) => (t === 1 ? 1 : 1 - 2 ** (-10 * t));

/**
 * Lenis cho vùng cuộn của mỗi trang (ZaUI `.hn-page`, không phải window).
 * - Chuột/bàn di chuột: cuộn có quán tính mượt.
 * - Cảm ứng: giữ cuộn gốc của máy (`syncTouch: false`) vì cuộn gốc trên
 *   điện thoại/máy tính bảng đã mượt và đúng cảm giác hệ điều hành.
 * - Đồng bộ với GSAP ScrollTrigger để các hiệu ứng theo cuộn khớp nhau.
 */
export const useSmoothScroll = (contentRef: RefObject<HTMLElement>): void => {
  useEffect(() => {
    const content = contentRef.current;
    const wrapper = content?.closest<HTMLElement>(".hn-page");
    if (!content || !wrapper || prefersReducedMotion()) return undefined;

    const lenis = new Lenis({
      wrapper,
      content,
      smoothWheel: true,
      syncTouch: false,
      lerp: 0.11,
      allowNestedScroll: true,
      autoRaf: true,
    });
    instances.push(lenis);
    let disposed = false;
    void loadGsap().then(({ ScrollTrigger }) => {
      if (!disposed) lenis.on("scroll", ScrollTrigger.update);
    }).catch(() => undefined);

    return () => {
      disposed = true;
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
