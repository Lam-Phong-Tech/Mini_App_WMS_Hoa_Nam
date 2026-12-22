import { TouchEvent, useRef } from "react";

const CLOSE_DISTANCE_PX = 110;
const CLOSE_SPEED_PX_MS = 0.6;

/** Đủ xa hoặc đủ nhanh thì đóng, chưa đủ thì bật lại. */
export const shouldDismissSheet = (distance: number, durationMs: number): boolean =>
  distance >= CLOSE_DISTANCE_PX || (distance >= 36 && distance / Math.max(durationMs, 1) >= CLOSE_SPEED_PX_MS);

/**
 * Kéo tấm chọn xuống để đóng. Gắn vào vùng tay nắm ở đầu tấm; tấm
 * (`.order-sheet__panel`) bám theo ngón tay, thả ra thì đóng hoặc bật lại.
 */
export const useSheetDrag = (onClose: () => void) => {
  const start = useRef<{ y: number; at: number; panel: HTMLElement } | null>(null);
  const move = (panel: HTMLElement, y: number, animate: boolean) => {
    panel.style.transition = animate ? "transform .22s cubic-bezier(.2, .8, .2, 1)" : "none";
    panel.style.transform = y ? `translateY(${y}px)` : "";
  };
  return {
    onTouchStart: (event: TouchEvent<HTMLElement>) => {
      const panel = event.currentTarget.closest<HTMLElement>(".order-sheet__panel");
      const y = event.touches[0]?.clientY;
      if (panel && y !== undefined) { panel.style.animation = "none"; start.current = { y, at: Date.now(), panel }; }
    },
    onTouchMove: (event: TouchEvent<HTMLElement>) => {
      const y = event.touches[0]?.clientY;
      if (start.current && y !== undefined) move(start.current.panel, Math.max(0, y - start.current.y), false);
    },
    onTouchEnd: (event: TouchEvent<HTMLElement>) => {
      const from = start.current;
      start.current = null;
      if (!from) return;
      const distance = Math.max(0, (event.changedTouches[0]?.clientY ?? from.y) - from.y);
      if (shouldDismissSheet(distance, Date.now() - from.at)) {
        move(from.panel, from.panel.offsetHeight, true);
        window.setTimeout(onClose, 200);
      } else move(from.panel, 0, true);
    },
  };
};
