import { TouchEvent, useRef } from "react";

const CLOSE_DISTANCE_PX = 110;
const CLOSE_SPEED_PX_MS = 0.6;

/** Đủ xa hoặc đủ nhanh thì đóng, chưa đủ thì bật lại. */
export const shouldDismissSheet = (distance: number, durationMs: number): boolean =>
  distance >= CLOSE_DISTANCE_PX || (distance >= 36 && distance / Math.max(durationMs, 1) >= CLOSE_SPEED_PX_MS);

/**
 * Kéo tấm xuống để đóng. Gắn vào phần đầu tấm (`.hn-sheet__head`); tấm bám theo ngón tay, thả ra thì đóng
 * hoặc bật lại. `onClose` trả `false` (đang gửi dữ liệu) thì tấm cũng bật lại, không kẹt ngoài màn hình.
 */
export const useSheetDrag = (onClose: () => boolean) => {
  const start = useRef<{ y: number; at: number; panel: HTMLElement } | null>(null);
  const move = (panel: HTMLElement, y: number, animate: boolean) => {
    panel.style.transition = animate ? "transform .22s cubic-bezier(.2, .8, .2, 1)" : "none";
    panel.style.transform = y ? `translateY(${y}px)` : "";
  };
  const release = (event: TouchEvent<HTMLElement>) => {
    const from = start.current;
    start.current = null;
    if (!from) return;
    const distance = Math.max(0, (event.changedTouches[0]?.clientY ?? from.y) - from.y);
    if (!shouldDismissSheet(distance, Date.now() - from.at) || !onClose()) move(from.panel, 0, true);
  };
  return {
    onTouchStart: (event: TouchEvent<HTMLElement>) => {
      const panel = event.currentTarget.closest<HTMLElement>(".hn-sheet__panel");
      const y = event.touches[0]?.clientY;
      if (panel && y !== undefined) start.current = { y, at: Date.now(), panel };
    },
    onTouchMove: (event: TouchEvent<HTMLElement>) => {
      const from = start.current;
      const y = event.touches[0]?.clientY;
      if (!from || y === undefined) return;
      from.panel.style.animation = "none";
      move(from.panel, Math.max(0, y - from.y), false);
    },
    onTouchEnd: release,
    onTouchCancel: (event: TouchEvent<HTMLElement>) => {
      const from = start.current;
      start.current = null;
      if (from && event) move(from.panel, 0, true);
    },
  };
};
