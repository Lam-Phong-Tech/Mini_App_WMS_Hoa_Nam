import { RefObject, useEffect } from "react";

import { loadGsap } from "./gsap";

/** Đầu trang có bóng mảnh khi đã cuộn khỏi đỉnh (GSAP ScrollTrigger, vùng cuộn là `.hn-page`). */
export const useScrollEffects = (shellRef: RefObject<HTMLElement>): void => {
  useEffect(() => {
    const shell = shellRef.current;
    const scroller = shell?.closest<HTMLElement>(".hn-page");
    if (!shell || !scroller) return undefined;

    let disposed = false;
    let cleanup: (() => void) | undefined;
    void loadGsap().then(({ gsap, ScrollTrigger }) => {
      if (disposed) return;
      const context = gsap.context(() => {
        const topbar = shell.querySelector<HTMLElement>(".hn-topbar");
        if (topbar) {
          ScrollTrigger.create({
            scroller,
            start: 6,
            end: "max",
            onToggle: (self) => topbar.classList.toggle("is-scrolled", self.isActive),
          });
        }
      }, shell);

      // Nội dung tải thêm làm đổi chiều cao trang: đo lại vị trí các mốc.
      let refreshTimer = 0;
      const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => {
        window.clearTimeout(refreshTimer);
        refreshTimer = window.setTimeout(() => ScrollTrigger.refresh(), 250);
      });
      resize?.observe(shell);
      cleanup = () => {
        window.clearTimeout(refreshTimer);
        resize?.disconnect();
        context.revert();
      };
    }).catch(() => undefined);

    return () => {
      disposed = true;
      cleanup?.();
    };
  }, [shellRef]);
};
