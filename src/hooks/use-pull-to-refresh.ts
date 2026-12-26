import { RefObject, TouchEventHandler, useEffect, useRef, useState } from "react";

import { runRetry } from "@/hooks/use-retry-feedback";

const PULL_THRESHOLD_PX = 72;
const MAX_PULL_PX = 72;
/** Chiều cao dải chờ trong lúc tải lại; khớp với huy hiệu 40px trong order-preview.scss. */
const REFRESHING_PX = 56;
const REFRESH_SHOWN_MS = 600;
/** Ngón tay đi chưa quá mức này thì chưa biết khách vuốt ngang, cuộn hay kéo xuống. */
const AXIS_LOCK_PX = 10;

const getPageScrollTop = (element: HTMLElement): number =>
  element.closest<HTMLElement>(".hn-page")?.scrollTop ?? 0;

export const shouldRefreshFromPull = (startY: number, endY: number, atTop: boolean): boolean =>
  atTop && endY - startY >= PULL_THRESHOLD_PX;

/** Quãng kéo có lực cản: càng kéo xa càng nặng tay, dừng ở mức tối đa. */
export const pullOffset = (distance: number): number => Math.max(0, Math.min(MAX_PULL_PX, distance * 0.5));

/**
 * Hướng của cú chạm, chốt một lần khi ngón tay đi đủ xa. Phải đi xuống rõ ràng mới là kéo để tải lại:
 * vuốt ngang banner luôn lệch xuống vài chục px, không được tính.
 */
export const getPullAxis = (dx: number, dy: number): "pull" | "other" | null => {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < AXIS_LOCK_PX) return null;
  return dy > 0 && dy > Math.abs(dx) * 1.5 ? "pull" : "other";
};

export const usePullToRefresh = (
  onRefresh: () => Promise<void>,
): {
  pulling: boolean;
  /** Gắn vào dải chờ nằm giữa đầu trang và banner: nó mở ra theo ngón tay, không đè lên logo hay banner. */
  indicatorRef: RefObject<HTMLDivElement>;
  onTouchStart: TouchEventHandler<HTMLElement>;
} => {
  const indicatorRef = useRef<HTMLDivElement>(null);
  const stopTracking = useRef<(() => void) | null>(null);
  const [pulling, setPulling] = useState(false);
  useEffect(() => () => stopTracking.current?.(), []);

  const open = (height: number, follow: boolean) => {
    const node = indicatorRef.current;
    if (!node) return;
    node.classList.toggle("is-following", follow);
    node.style.setProperty("--pull", `${height}px`);
    node.style.setProperty("--pull-ratio", String(Math.min(1, height / REFRESHING_PX)));
  };

  const onTouchStart: TouchEventHandler<HTMLElement> = (event) => {
    stopTracking.current?.();
    const area = event.currentTarget;
    const first = event.touches[0];
    if (pulling || !first || event.touches.length > 1 || getPageScrollTop(area) > 0) return;
    const { clientX: fromX, clientY: fromY } = first;
    let axis: ReturnType<typeof getPullAxis> = null;
    // Nghe trên đúng phần tử vừa chạm: nó bị thay giữa chừng (banner tải xong) thì vẫn nhận được lúc nhấc tay.
    const target = event.target;
    const stop = () => {
      target.removeEventListener("touchmove", onMove as EventListener);
      target.removeEventListener("touchend", onEnd as EventListener);
      target.removeEventListener("touchcancel", onCancel);
      stopTracking.current = null;
    };
    const onCancel = () => { stop(); open(0, false); };
    const onMove = (move: TouchEvent) => {
      const touch = move.touches[0];
      if (!touch || move.touches.length > 1 || getPageScrollTop(area) > 0) { onCancel(); return; }
      axis ??= getPullAxis(touch.clientX - fromX, touch.clientY - fromY);
      if (axis === "other") { onCancel(); return; }
      if (axis === "pull") open(pullOffset(touch.clientY - fromY), true);
    };
    const onEnd = (end: TouchEvent) => {
      stop();
      const endedAt = end.changedTouches[0]?.clientY;
      if (axis !== "pull" || endedAt === undefined || !shouldRefreshFromPull(fromY, endedAt, getPageScrollTop(area) <= 0)) { open(0, false); return; }
      open(REFRESHING_PX, false);
      setPulling(true);
      // Máy chủ trả lời tức thì thì dải chờ vẫn đứng lại đủ để khách thấy app vừa tải lại.
      void runRetry(onRefresh, REFRESH_SHOWN_MS).then(() => { setPulling(false); open(0, false); });
    };
    target.addEventListener("touchmove", onMove as EventListener, { passive: true });
    target.addEventListener("touchend", onEnd as EventListener);
    target.addEventListener("touchcancel", onCancel);
    stopTracking.current = stop;
  };

  return { pulling, indicatorRef, onTouchStart };
};
