import { PointerEvent, RefObject, useCallback, useEffect, useRef, useState } from "react";

import { prefersReducedMotion } from "@/motion/reduced-motion";

interface Point { x: number; y: number }
interface View extends Point { scale: number }

/** Ảnh nhỏ phóng quá sẽ vỡ hạt: mức cao nhất tính theo số điểm ảnh thật, trong khoảng này. */
const LOWEST_MAX_ZOOM = 2;
const HIGHEST_MAX_ZOOM = 4;
/** Một điểm ảnh thật trải tối đa chừng này điểm trên màn hình thì vẫn còn nét. */
const SHARP_STRETCH = 1.5;
const DOUBLE_TAP_ZOOM = 2.5;
const DOUBLE_TAP_MS = 300;
/** Ngón tay xê dịch dưới mức này vẫn là chạm. */
const TAP_SLOP_PX = 10;
const SWIPE_PX = 48;
const CLOSE_PX = 96;

const clamp = (value: number, room: number) => Math.min(room, Math.max(-room, value));

/** Mức phóng cao nhất: `fit` là số điểm màn hình cho mỗi điểm ảnh khi ảnh nằm vừa khung. */
export const getMaxZoom = (fit: number): number =>
  fit > 0 ? Math.min(HIGHEST_MAX_ZOOM, Math.max(LOWEST_MAX_ZOOM, SHARP_STRETCH / fit)) : LOWEST_MAX_ZOOM;

/** Phóng quanh đúng chỗ ngón tay: điểm ảnh dưới ngón tay đứng yên. `point` tính từ tâm khung. */
export const zoomAround = (view: View, scale: number, point: Point): View => ({
  scale,
  x: point.x - ((point.x - view.x) * scale) / view.scale,
  y: point.y - ((point.y - view.y) * scale) / view.scale,
});

/**
 * Xem ảnh lớn bằng tay: chụm hai ngón để phóng, chạm đúp để phóng hoặc thu lại, kéo để xem các góc.
 * Ảnh đang vừa khung thì vuốt ngang đổi ảnh, vuốt xuống để đóng.
 */
export const useImageZoom = (frameRef: RefObject<HTMLElement>, resetKey: string, { onSwipe, onClose }: { onSwipe: (step: 1 | -1) => void; onClose?: () => void }) => {
  const [percent, setPercent] = useState(100);
  const [atMax, setAtMax] = useState(false);
  const view = useRef<View>({ scale: 1, x: 0, y: 0 });
  const pointers = useRef(new Map<number, Point>());
  const start = useRef<{ view: View; middle: Point; spread: number; moved: boolean; alone: boolean }>({ view: { scale: 1, x: 0, y: 0 }, middle: { x: 0, y: 0 }, spread: 0, moved: false, alone: true });
  const lastTap = useRef({ at: -Infinity, x: 0, y: 0 });

  const getImage = useCallback(() => frameRef.current?.querySelector<HTMLImageElement>("img") ?? null, [frameRef]);
  const paint = useCallback((offsetY: number, smooth: boolean) => {
    const image = getImage();
    if (!image) return;
    const { scale, x, y } = view.current;
    image.style.transition = smooth && !prefersReducedMotion() ? "transform .24s cubic-bezier(.22,.8,.24,1)" : "none";
    image.style.transform = `translate3d(${x}px, ${y + offsetY}px, 0) scale(${scale})`;
  }, [getImage]);
  const show = useCallback((next: View, smooth: boolean) => {
    const frame = frameRef.current;
    const image = getImage();
    if (!frame || !image) return;
    const { clientWidth, clientHeight } = frame;
    const fit = image.naturalWidth ? Math.min(clientWidth / image.naturalWidth, clientHeight / image.naturalHeight) : 0;
    const max = getMaxZoom(fit);
    const scale = Math.min(max, Math.max(1, next.scale));
    const room = (natural: number, size: number) => Math.max(0, (natural * fit * scale - size) / 2);
    view.current = { scale, x: clamp(next.x, room(image.naturalWidth, clientWidth)), y: clamp(next.y, room(image.naturalHeight, clientHeight)) };
    paint(0, smooth);
    setPercent(Math.round(scale * 100));
    setAtMax(scale >= max - 0.01);
  }, [frameRef, getImage, paint]);
  const reset = useCallback(() => show({ scale: 1, x: 0, y: 0 }, true), [show]);
  const zoomBy = (step: number) => {
    const { scale } = view.current;
    show(zoomAround(view.current, Math.round((scale + step) * 100) / 100, { x: 0, y: 0 }), true);
  };

  useEffect(() => { pointers.current.clear(); reset(); }, [reset, resetKey]);
  // Xoay máy lúc đang phóng to: giữ mức phóng, kẹp lại vị trí theo khung mới để không hở mép.
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(() => { if (!pointers.current.size) show(view.current, false); });
    observer.observe(frame);
    return () => observer.disconnect();
  }, [frameRef, show]);

  const toLocal = (point: Point): Point => {
    const box = frameRef.current!.getBoundingClientRect();
    return { x: point.x - box.left - box.width / 2, y: point.y - box.top - box.height / 2 };
  };
  const readPointers = () => {
    const [first, second] = [...pointers.current.values()];
    if (!first) return { middle: { x: 0, y: 0 }, spread: 0 };
    return second
      ? { middle: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 }, spread: Math.hypot(first.x - second.x, first.y - second.y) }
      : { middle: first, spread: 0 };
  };
  const begin = () => {
    const { moved, alone } = start.current;
    start.current = { ...readPointers(), view: view.current, moved: pointers.current.size > 1 || moved, alone: pointers.current.size < 2 && alone };
  };

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (!pointers.current.size) { start.current.moved = false; start.current.alone = true; }
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    event.currentTarget.setPointerCapture?.(event.pointerId);
    begin();
  };
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const { middle, spread } = readPointers();
    const from = start.current;
    const dx = middle.x - from.middle.x;
    const dy = middle.y - from.middle.y;
    if (Math.hypot(dx, dy) > TAP_SLOP_PX) from.moved = true;
    if (from.spread && spread) {
      const zoomed = zoomAround(from.view, Math.max(1, (from.view.scale * spread) / from.spread), toLocal(from.middle));
      show({ ...zoomed, x: zoomed.x + dx, y: zoomed.y + dy }, false);
    } else if (from.view.scale > 1) show({ ...from.view, x: from.view.x + dx, y: from.view.y + dy }, false);
    else if (from.moved && from.alone && onClose && dy > Math.abs(dx)) paint(dy, false);
  };
  const onPointerEnd = (event: PointerEvent<HTMLElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    const from = start.current;
    const { middle } = readPointers();
    pointers.current.delete(event.pointerId);
    if (pointers.current.size) { begin(); return; }
    if (event.type === "pointercancel") { paint(0, true); return; }
    if (!from.moved) {
      const now = performance.now();
      const again = now - lastTap.current.at < DOUBLE_TAP_MS && Math.hypot(middle.x - lastTap.current.x, middle.y - lastTap.current.y) < 40;
      lastTap.current = again ? { at: -Infinity, x: 0, y: 0 } : { at: now, ...middle };
      if (!again) return;
      if (view.current.scale > 1) reset();
      else show(zoomAround(view.current, DOUBLE_TAP_ZOOM, toLocal(middle)), true);
      return;
    }
    if (view.current.scale > 1) return;
    // Vừa chụm hai ngón: không phải vuốt hay đóng, đưa ảnh về giữa.
    if (!from.alone) { paint(0, true); return; }
    const dx = middle.x - from.middle.x;
    const dy = middle.y - from.middle.y;
    if (onClose && dy > CLOSE_PX && dy > Math.abs(dx)) { onClose(); return; }
    paint(0, true);
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) onSwipe(dx < 0 ? 1 : -1);
  };

  return {
    percent,
    atMax,
    reset,
    zoomBy,
    handlers: { onPointerDown, onPointerMove, onPointerUp: onPointerEnd, onPointerCancel: onPointerEnd },
  };
};
