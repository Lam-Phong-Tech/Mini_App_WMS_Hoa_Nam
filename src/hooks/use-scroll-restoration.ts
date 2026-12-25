import { RefObject, useLayoutEffect } from "react";

import {
  getRememberedScrollPosition,
  getScrollAnchor,
  rememberScrollAnchor,
  rememberScrollPosition,
  ScrollAnchor,
} from "@/catalogue/catalogue-session";
import { takeSearchReplaced } from "@/motion/nav";

/** Đã về đúng chỗ và trang thôi dài thêm trong chừng này thì xong. */
const QUIET_MS = 600;
/** Mạng chậm: chờ dữ liệu tối đa chừng này rồi thôi, không giật trang của khách nữa. */
const GIVE_UP_MS = 10_000;
/** Danh sách dài vẽ thẻ sau khi trang đã đứng đúng chỗ một, hai khung hình: đặt lại theo thẻ trong chừng này khung hình đầu. */
const CHASE_FRAMES = 12;
/** Còn khung chờ thì chiều cao trang chưa phải chiều cao thật. */
const BUSY_SELECTOR = '[aria-busy="true"]:not(button)';

/** Mỗi thẻ sản phẩm mang mã của nó; danh sách chứa thẻ mang tên đọc được. */
const CARD_SELECTOR = "[data-card]";
const listName = (card: Element): string => card.closest(".product-grid, .carousel, .result-list, section")?.getAttribute("aria-label") ?? "";

const readAnchor = (page: HTMLElement, target: EventTarget | null): ScrollAnchor | null => {
  const card = target instanceof Element ? target.closest<HTMLElement>(CARD_SELECTOR) : null;
  if (!card) return null;
  return { list: listName(card), card: card.dataset.card ?? "", offset: card.getBoundingClientRect().top - page.getBoundingClientRect().top };
};

const findAnchor = (page: HTMLElement, anchor: ScrollAnchor): HTMLElement | undefined =>
  Array.from(page.querySelectorAll<HTMLElement>(CARD_SELECTOR)).find((card) => card.dataset.card === anchor.card && listName(card) === anchor.list);

/** Trang đang rời đi bị ẩn nên `scrollTop` đọc ra 0: không được ghi đè vị trí đã nhớ. */
const isLive = (element: HTMLElement): boolean =>
  element.isConnected && element.offsetParent !== null && !element.closest('[class*="-exit"]');

/**
 * Quay lại màn nào cũng về đúng chỗ vừa rời; mở mới thì bắt đầu từ đầu trang. Dùng một lần, trong `AppShell`.
 * Rời trang bằng cách chạm một thẻ sản phẩm thì khi quay lại chính thẻ đó nằm đúng chỗ cũ dưới ngón tay.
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
    const anchor = stays ? null : getScrollAnchor(key);
    /** Chỗ cần đứng lúc này: theo thẻ vừa chạm nếu thẻ đã hiện ra, chưa thì theo số px đã nhớ. */
    let target = top;
    let settled = false;
    let quietTimer = 0;
    let giveUpTimer = 0;
    let chaseFrame = 0;
    let observer: ResizeObserver | null = null;
    const settle = () => {
      if (settled) return;
      settled = true;
      observer?.disconnect();
      window.clearTimeout(quietTimer);
      window.clearTimeout(giveUpTimer);
      window.cancelAnimationFrame(chaseFrame);
      page.style.removeProperty("overflow-anchor");
    };
    const place = () => {
      const card = anchor ? findAnchor(page, anchor) : undefined;
      if (anchor && card) target = Math.max(0, page.scrollTop + card.getBoundingClientRect().top - page.getBoundingClientRect().top - anchor.offset);
      page.scrollTop = target;
    };
    const apply = () => {
      if (settled || !isLive(page)) return;
      place();
      window.clearTimeout(quietTimer);
      quietTimer = window.setTimeout(() => {
        // Danh sách dài vừa cuộn tới nơi mới vẽ thẻ: đặt lại theo thẻ một lần nữa.
        place();
        if (Math.abs(page.scrollTop - target) <= 1 && !page.querySelector(BUSY_SELECTOR)) settle();
      }, QUIET_MS);
    };
    const remember = () => { if (settled && isLive(page)) rememberScrollPosition(key, page.scrollTop); };
    const rememberCard = (event: Event) => {
      if (!isLive(page)) return;
      rememberScrollPosition(key, page.scrollTop);
      rememberScrollAnchor(key, readAnchor(page, event.target), page.scrollTop);
    };

    if (!stays) place();
    if (stays || !top || typeof ResizeObserver === "undefined") settle();
    else {
      page.style.setProperty("overflow-anchor", "none");
      observer = new ResizeObserver(apply);
      Array.from(page.children).forEach((child) => observer?.observe(child));
      giveUpTimer = window.setTimeout(settle, GIVE_UP_MS);
      const chase = (left: number) => { if (left) chaseFrame = window.requestAnimationFrame(() => { apply(); chase(left - 1); }); };
      if (anchor) chase(CHASE_FRAMES);
    }
    page.addEventListener("scroll", remember, { passive: true });
    page.addEventListener("click", rememberCard, { capture: true });
    page.addEventListener("touchmove", settle, { passive: true });
    page.addEventListener("wheel", settle, { passive: true });
    return () => {
      settle();
      page.removeEventListener("scroll", remember);
      page.removeEventListener("click", rememberCard, { capture: true });
      page.removeEventListener("touchmove", settle);
      page.removeEventListener("wheel", settle);
    };
  }, [key, shellRef]);
};
