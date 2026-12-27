import { prefersReducedMotion } from "./reduced-motion";

/** Thẻ khách vừa bấm "+" và lúc món đó vào giỏ. */
let added: { card: Element; at: number } | null = null;
const FRESH_MS = 5000;
/** Chừa một khe giữa bộ − số + và thanh ở đáy. */
const CLEARANCE_PX = 12;

export const markAdded = (card: Element | null | undefined): void => { added = card ? { card, at: Date.now() } : null; };

/** Giỏ thu nhỏ hiện ra vì khách vừa thêm món đầu tiên (khi đó mới trượt lên), không phải vì vừa sang trang khác. */
export const isJustAdded = (): boolean => added !== null && Date.now() - added.at < FRESH_MS && added.card.isConnected;

/**
 * Giỏ thu nhỏ vừa làm thanh menu cao thêm một hàng, có khi phủ đúng bộ − số + vừa hiện trên thẻ:
 * cuộn trang lên đúng phần bị che để khách thấy và bớt được ngay.
 */
export const revealAdded = (nav: Element | null): void => {
  if (!nav || !added || !isJustAdded()) return;
  const page = nav.closest<HTMLElement>(".hn-page");
  const control = page?.contains(added.card) ? added.card.querySelector(".order-card-stepper, .order-add-button") : null;
  if (!page || !control) return;
  const covered = control.getBoundingClientRect().bottom + CLEARANCE_PX - nav.getBoundingClientRect().top;
  if (covered > 0) page.scrollBy({ top: covered, behavior: prefersReducedMotion() ? "auto" : "smooth" });
};
