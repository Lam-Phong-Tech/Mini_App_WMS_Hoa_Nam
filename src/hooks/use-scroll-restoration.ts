import { RefObject, useLayoutEffect } from "react";

import {
  getRememberedScrollPosition,
  rememberScrollPosition,
} from "@/catalogue/catalogue-session";
import { takeSearchReplaced } from "@/motion/nav";

/** Đã về đúng chỗ và trang thôi dài thêm trong chừng này thì xong. */
const QUIET_MS = 600;
/** Mạng chậm: chờ dữ liệu tối đa chừng này rồi thôi, không giật trang của khách nữa. */
const GIVE_UP_MS = 10_000;
/** Còn khung chờ thì chiều cao trang chưa phải chiều cao thật. */
const BUSY_SELECTOR = '[aria-busy="true"]:not(button)';

/** Trang đang rời đi bị ẩn nên `scrollTop` đọc ra 0: không được ghi đè vị trí đã nhớ. */
const isLive = (element: HTMLElement): boolean =>
  element.isConnected && element.offsetParent !== null && !element.closest('[class*="-exit"]');

/**
 * Quay lại màn nào cũng về đúng chỗ vừa rời; mở mới thì bắt đầu từ đầu trang. Dùng một lần, trong `AppShell`.
 * `key` đổi theo từng lần mở (`location.key`), nên mở lại cùng một danh sách từ chỗ khác không nhảy xuống giữa trang.
 *
 * Trang dựng dần (dữ liệu, ảnh, khối gợi ý) nên mỗi lần trang dài thêm lại đặt đúng vị trí, tới khi trang yên.
 * Neo cuộn của trình duyệt phải tắt trong lúc đó: nó đẩy trang theo khối mới chen vào phía trên, có khi xuống tận đáy.
 * Khách tự cuộn trong lúc chờ thì theo khách.
 */
export const useScrollRestoration = (shellRef: RefObject<HTMLElement>, key: string): void => {
  useLayoutEffect(() => {
    const page = shellRef.current?.closest<HTMLElement>(".hn-page");
    if (!page) return undefined;
    // Lọc hoặc gõ từ khóa cũng đổi đường dẫn, nhưng khách vẫn đang đứng ở trang này.
    const stays = takeSearchReplaced();
    if (stays) rememberScrollPosition(key, page.scrollTop);
    const top = getRememberedScrollPosition(key);
    let settled = false;
    let quietTimer = 0;
    let giveUpTimer = 0;
    let observer: ResizeObserver | null = null;
    const settle = () => {
      if (settled) return;
      settled = true;
      observer?.disconnect();
      window.clearTimeout(quietTimer);
      window.clearTimeout(giveUpTimer);
      page.style.removeProperty("overflow-anchor");
    };
    const apply = () => {
      if (settled || !isLive(page)) return;
      page.scrollTop = top;
      window.clearTimeout(quietTimer);
      quietTimer = window.setTimeout(() => {
        if (Math.abs(page.scrollTop - top) <= 1 && !page.querySelector(BUSY_SELECTOR)) settle();
      }, QUIET_MS);
    };
    const remember = () => { if (settled && isLive(page)) rememberScrollPosition(key, page.scrollTop); };

    if (!stays) page.scrollTop = top;
    if (stays || !top || typeof ResizeObserver === "undefined") settle();
    else {
      page.style.setProperty("overflow-anchor", "none");
      observer = new ResizeObserver(apply);
      Array.from(page.children).forEach((child) => observer?.observe(child));
      giveUpTimer = window.setTimeout(settle, GIVE_UP_MS);
    }
    page.addEventListener("scroll", remember, { passive: true });
    page.addEventListener("touchmove", settle, { passive: true });
    page.addEventListener("wheel", settle, { passive: true });
    return () => {
      settle();
      page.removeEventListener("scroll", remember);
      page.removeEventListener("touchmove", settle);
      page.removeEventListener("wheel", settle);
    };
  }, [key, shellRef]);
};
