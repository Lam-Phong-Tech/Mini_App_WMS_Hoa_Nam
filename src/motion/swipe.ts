import { PointerEvent as ReactPointerEvent, useRef, useState } from "react";

const LOCK_PX = 8;
const SWIPE_DISTANCE = 56;
const SWIPE_VELOCITY = 0.42;
/** Khối chỉ nhích theo một phần quãng tay kéo, cho cảm giác đàn hồi. */
const ELASTIC = 0.22;

/** Vuốt đủ xa, hoặc ngắn mà nhanh, thì đổi trang: 1 là trang sau, −1 là trang trước, 0 là giữ nguyên. */
export const getSwipeStep = (dx: number, elapsedMs: number): -1 | 0 | 1 => {
  const quick = Math.abs(dx) > 20 && Math.abs(dx) / Math.max(1, elapsedMs) > SWIPE_VELOCITY;
  if (Math.abs(dx) < SWIPE_DISTANCE && !quick) return 0;
  return dx < 0 ? 1 : -1;
};

/**
 * Vuốt ngang để đổi trang, chỉ dùng sự kiện con trỏ và thuộc tính `translate`.
 * Thay cho tính năng kéo của Framer Motion: tính năng đó đo lại bố cục cả trang mỗi khi
 * banner hiện ra, làm khựng lúc chuyển tab. Khối nhận vuốt cần `touch-action: pan-y`.
 */
export const useSwipe = (enabled: boolean, onSwipe: (step: -1 | 1) => void) => {
  const start = useRef<{ x: number; y: number; at: number; locked: boolean; target: HTMLElement } | null>(null);
  /** Vừa vuốt xong: cú chạm này không được tính là bấm nút. */
  const swiped = useRef(false);
  const [dragging, setDragging] = useState(false);

  const release = (event: ReactPointerEvent<HTMLElement>, step: number) => {
    const from = start.current;
    start.current = null;
    if (!from?.locked) return;
    from.target.style.transition = "translate .32s cubic-bezier(.2, .8, .2, 1)";
    from.target.style.translate = "0 0";
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    setDragging(false);
    if (step) onSwipe(step as -1 | 1);
    window.setTimeout(() => { swiped.current = false; }, 0);
  };

  const handlers = {
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
      const target = event.currentTarget.lastElementChild as HTMLElement | null;
      if (!enabled || !event.isPrimary || event.button !== 0 || !target) return;
      start.current = { x: event.clientX, y: event.clientY, at: performance.now(), locked: false, target };
    },
    onPointerMove: (event: ReactPointerEvent<HTMLElement>) => {
      const from = start.current;
      if (!from) return;
      const dx = event.clientX - from.x;
      const dy = event.clientY - from.y;
      if (!from.locked) {
        if (Math.abs(dy) > LOCK_PX && Math.abs(dy) >= Math.abs(dx)) { start.current = null; return; }
        if (Math.abs(dx) < LOCK_PX) return;
        from.locked = true;
        swiped.current = true;
        from.target.style.transition = "none";
        event.currentTarget.setPointerCapture?.(event.pointerId);
        setDragging(true);
      }
      from.target.style.translate = `${(dx * ELASTIC).toFixed(1)}px 0`;
    },
    onPointerUp: (event: ReactPointerEvent<HTMLElement>) => {
      const from = start.current;
      release(event, from ? getSwipeStep(event.clientX - from.x, performance.now() - from.at) : 0);
    },
    onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => release(event, 0),
    onDragStart: (event: { preventDefault: () => void }) => event.preventDefault(),
  };
  return { handlers, dragging, swiped };
};
