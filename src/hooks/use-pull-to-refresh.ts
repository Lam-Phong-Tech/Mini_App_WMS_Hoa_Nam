import { RefObject, TouchEventHandler, useRef, useState } from "react";

import { runRetry } from "@/hooks/use-retry-feedback";

const PULL_THRESHOLD_PX = 72;
const MAX_PULL_PX = 96;
const REFRESH_SHOWN_MS = 600;

const getPageScrollTop = (element: HTMLElement): number =>
  element.closest<HTMLElement>(".hn-page")?.scrollTop ?? 0;

export const shouldRefreshFromPull = (startY: number, endY: number, atTop: boolean): boolean =>
  atTop && endY - startY >= PULL_THRESHOLD_PX;

/** Quãng kéo có lực cản: càng kéo xa càng nặng tay, dừng ở mức tối đa. */
export const pullOffset = (distance: number): number => Math.max(0, Math.min(MAX_PULL_PX, distance * 0.5));

export const usePullToRefresh = (
  onRefresh: () => Promise<void>,
): {
  pulling: boolean;
  /** Gắn vào huy hiệu logo: nó bám theo ngón tay khi kéo. */
  indicatorRef: RefObject<HTMLDivElement>;
  onTouchStart: TouchEventHandler<HTMLElement>;
  onTouchEnd: TouchEventHandler<HTMLElement>;
} => {
  const startY = useRef<number | null>(null);
  const indicatorRef = useRef<HTMLDivElement>(null);
  const stopTracking = useRef<(() => void) | null>(null);
  const [pulling, setPulling] = useState(false);

  const paint = (offset: number, animate: boolean, angle = offset * 3) => {
    const node = indicatorRef.current;
    if (!node) return;
    node.style.transition = animate ? "transform .24s cubic-bezier(.2, .8, .2, 1), opacity .24s ease" : "none";
    node.style.transform = `translate(-50%, ${offset}px) rotate(${angle}deg)`;
    node.style.opacity = String(Math.min(1, offset / 40));
    node.classList.toggle("is-ready", offset * 2 >= PULL_THRESHOLD_PX);
  };

  const onTouchStart: TouchEventHandler<HTMLElement> = (event) => {
    if (pulling || getPageScrollTop(event.currentTarget) !== 0) return;
    const from = event.touches[0]?.clientY ?? null;
    startY.current = from;
    if (from === null) return;
    const onMove = (move: TouchEvent) => paint(pullOffset((move.touches[0]?.clientY ?? from) - from), false);
    window.addEventListener("touchmove", onMove, { passive: true });
    stopTracking.current = () => window.removeEventListener("touchmove", onMove);
  };

  const onTouchEnd: TouchEventHandler<HTMLElement> = (event) => {
    stopTracking.current?.();
    stopTracking.current = null;
    const startedAt = startY.current;
    startY.current = null;
    const endedAt = event.changedTouches[0]?.clientY;
    if (startedAt === null || endedAt === undefined || !shouldRefreshFromPull(startedAt, endedAt, getPageScrollTop(event.currentTarget) === 0)) {
      paint(0, true);
      return;
    }

    // Đang tải thì huy hiệu đứng thẳng, chữ trong logo mới đọc được.
    paint(44, true, 0);
    setPulling(true);
    // Máy chủ trả lời tức thì thì huy hiệu vẫn đứng lại đủ để khách thấy app vừa tải lại.
    void runRetry(onRefresh, REFRESH_SHOWN_MS).then(() => { setPulling(false); paint(0, true); });
  };

  return { pulling, indicatorRef, onTouchStart, onTouchEnd };
};
