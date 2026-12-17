import { useEffect, useState } from "react";

/** Distance (px) the page must move before the floating control reacts, so
 * small jitters from momentum scrolling do not make it flicker. */
export const SCROLL_TUCK_THRESHOLD = 12;
/** Near the top of a page the control is always shown. */
export const SCROLL_TUCK_TOP_ZONE = 48;

/** Pure decision: tuck the floating control away while the user reads down
 * the page and bring it back as soon as they scroll up or return to the top. */
export const nextTucked = (anchorTop: number, top: number, tucked: boolean): { tucked: boolean; anchorTop: number } => {
  if (top <= SCROLL_TUCK_TOP_ZONE) return { tucked: false, anchorTop: top };
  const delta = top - anchorTop;
  if (Math.abs(delta) < SCROLL_TUCK_THRESHOLD) return { tucked, anchorTop };
  return { tucked: delta > 0, anchorTop: top };
};

/** Tracks scrolling of the active `.hn-page` (the app's real scroll container)
 * and resets whenever the route changes. */
export const useScrollTuck = (routeKey: string) => {
  const [tucked, setTucked] = useState(false);
  useEffect(() => {
    setTucked(false);
    const anchors = new WeakMap<Element, number>();
    let state = false;
    const onScroll = (event: Event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || !target.classList.contains("hn-page")) return;
      const next = nextTucked(anchors.get(target) ?? 0, target.scrollTop, state);
      anchors.set(target, next.anchorTop);
      if (next.tucked !== state) { state = next.tucked; setTucked(state); }
    };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", onScroll, { capture: true });
  }, [routeKey]);
  return tucked;
};
