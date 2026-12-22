import { useEffect, useRef } from "react";

import {
  getRememberedScrollPosition,
  rememberScrollPosition,
} from "@/catalogue/catalogue-session";

/** Trang đang hiển thị: ZaUI giữ trang cũ thêm một nhịp (lớp `…-exit`) khi chuyển trang. */
const findScrollRoot = (): HTMLElement | null => {
  const pages = Array.from(document.querySelectorAll<HTMLElement>(".hn-page"));
  return pages.find((page) => !page.closest('[class*="-exit"]')) ?? pages[0] ?? null;
};

/** Trang đang rời đi bị ẩn nên `scrollTop` đọc ra 0: không được ghi đè vị trí đã nhớ. */
const isLive = (element: HTMLElement): boolean =>
  element.isConnected && element.offsetParent !== null && !element.closest('[class*="-exit"]');

export const useScrollRestoration = (key: string, isReady: boolean): void => {
  const restoredKey = useRef<string | null>(null);

  useEffect(() => {
    let cleanup = () => undefined as void;
    const setupFrame = window.requestAnimationFrame(() => {
      const scrollRoot = findScrollRoot();
      if (!scrollRoot) return;
      const remember = () => { if (isLive(scrollRoot)) rememberScrollPosition(key, scrollRoot.scrollTop); };
      scrollRoot.addEventListener("scroll", remember, { passive: true });
      cleanup = () => scrollRoot.removeEventListener("scroll", remember);
    });

    return () => {
      window.cancelAnimationFrame(setupFrame);
      cleanup();
    };
  }, [key]);

  useEffect(() => {
    if (!isReady || restoredKey.current === key) return undefined;
    const frame = window.requestAnimationFrame(() => {
      const scrollRoot = findScrollRoot();
      if (!scrollRoot) return;
      scrollRoot.scrollTop = getRememberedScrollPosition(key);
      restoredKey.current = key;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isReady, key]);
};
