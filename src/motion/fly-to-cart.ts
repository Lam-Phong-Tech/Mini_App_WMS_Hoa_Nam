import { useEffect, useRef, useState } from "react";

import { prefersReducedMotion } from "./reduced-motion";

/**
 * "Bay vào giỏ": ảnh máy tự nhấc lên khỏi chỗ của nó, đi một đường cong liền mạch rồi rơi gọn vào biểu tượng giỏ; đúng lúc
 * chạm thì giỏ nhún xuống và số trên giỏ mới đổi. Chỉ là hiệu ứng trang trí, không ảnh hưởng thao tác thêm vào giỏ.
 * Cả chặng là một hoạt ảnh duy nhất trên `transform`, `opacity` (Web Animations), không tải thư viện nên bay ngay khi bấm.
 */

export interface FlightPoint { x: number; y: number }
export interface FlightFrame extends FlightPoint { scale: number; rotate: number; opacity: number; offset: number }

const FRAMES = 28;
/** Ảnh nhỏ dần còn chừng này lúc lọt vào giỏ, vừa lòng biểu tượng. */
const LANDING_PX = 28;
/** Máy tách nền giữ đúng cỡ đang thấy; ảnh nền trắng bay thành hình tròn nên không cần lớn. */
const MAX_CUTOUT_PX = 240;
const MAX_PHOTO_PX = 96;
/** Bay từ nút bấm (ảnh máy đã cuộn khỏi màn). */
const FROM_BUTTON_PX = 64;
/** Bấm liên tiếp thì chỉ bấy nhiêu ảnh cùng bay, các lần sau vẫn cộng vào giỏ. */
const MAX_FLIGHTS = 3;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const smooth = (value: number) => value * value * (3 - 2 * value);

/** Càng xa bay càng lâu, nhưng không bao giờ bắt khách chờ. */
export const getFlightDuration = (from: FlightPoint, to: FlightPoint): number =>
  Math.round(clamp(440 + Math.hypot(to.x - from.x, to.y - from.y) * 0.32, 480, 700));

/**
 * Đường bay tính sẵn từng điểm: nhấc lên chậm, lượn qua đỉnh rồi rơi nhanh dần. Các điểm nằm trên một đường cong bậc hai nên
 * không có chỗ gãy nhịp. `x`, `y` là độ lệch so với chỗ xuất phát.
 */
export const getFlightFrames = (from: FlightPoint, to: FlightPoint, size: number): FlightFrame[] => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const lift = clamp(Math.hypot(dx, dy) * 0.22, 36, 96);
  // Điểm uốn: nhích về phía giỏ và cao hơn chỗ xuất phát.
  const bend = { x: dx * 0.42, y: Math.min(0, dy) - lift * 2 };
  const end = LANDING_PX / size;
  const lean = clamp(dx / 14, -14, 14);
  return Array.from({ length: FRAMES + 1 }, (_, index) => {
    const offset = index / FRAMES;
    const t = 0.35 * smooth(offset) + 0.65 * offset ** 1.8;
    const rise = Math.sin(Math.PI * Math.min(1, offset / 0.3)) * 0.05;
    return {
      offset,
      x: 2 * (1 - t) * t * bend.x + t * t * dx,
      y: 2 * (1 - t) * t * bend.y + t * t * dy,
      scale: 1 + (end - 1) * smooth(Math.min(1, t * 1.04)) + rise,
      rotate: lean * Math.sin(Math.PI * t),
      opacity: offset < 0.93 ? 1 : 1 - (offset - 0.93) / 0.07 * 0.9,
    };
  });
};

let flights = 0;
const landings = new Set<() => void>();

/** Số trên biểu tượng giỏ đổi đúng lúc ảnh máy rơi vào giỏ. Không có ảnh nào đang bay thì đổi ngay. */
export const useLandedCount = (count: number): number => {
  const shown = useRef(count);
  const [, refresh] = useState(0);
  const waiting = flights > 0 && count > shown.current;
  useEffect(() => {
    if (!waiting) { shown.current = count; return undefined; }
    const land = () => { shown.current = count; refresh((value) => value + 1); };
    landings.add(land);
    return () => { landings.delete(land); };
  }, [count, waiting]);
  return waiting ? shown.current : count;
};

/** Giỏ "đón" máy: lún xuống theo sức rơi rồi bật lại, kèm một vòng sáng mảnh. */
const catchInCart = (target: Element, at: FlightPoint) => {
  const icon = target.querySelector<SVGElement>("svg") ?? target as HTMLElement;
  icon.getAnimations?.().forEach((running) => { if (running.id === "cart-catch") running.cancel(); });
  const bounce = icon.animate([
    { transform: "translateY(0) scale(1, 1)", easing: "cubic-bezier(.2, .7, .4, 1)" },
    { transform: "translateY(3px) scale(1.16, .82)", offset: 0.22, easing: "cubic-bezier(.3, 0, .3, 1)" },
    { transform: "translateY(-4px) scale(.95, 1.1)", offset: 0.54, easing: "cubic-bezier(.4, 0, .5, 1)" },
    { transform: "translateY(0) scale(1.04, .97)", offset: 0.8, easing: "ease-out" },
    { transform: "translateY(0) scale(1, 1)" },
  ], { duration: 420 });
  bounce.id = "cart-catch";
  const ring = document.createElement("i");
  ring.className = "fly-to-cart-ring";
  ring.setAttribute("aria-hidden", "true");
  Object.assign(ring.style, { left: `${at.x}px`, top: `${at.y}px` });
  document.body.appendChild(ring);
  const glow = ring.animate([{ transform: "scale(.45)", opacity: 0.55 }, { transform: "scale(1.25)", opacity: 0 }], { duration: 380, easing: "cubic-bezier(.2, .7, .3, 1)" });
  glow.onfinish = glow.oncancel = () => ring.remove();
};

const isOnScreen = (rect: DOMRect): boolean => {
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  return rect.width > 0 && x > 0 && x < window.innerWidth && y > 0 && y < window.innerHeight;
};

/** `button`: nơi vừa bấm, dùng làm chỗ xuất phát khi ảnh máy đã cuộn khỏi màn hình. */
export const flyToCart = (source: Element | null | undefined, button?: Element | null): void => {
  const target = document.querySelector<HTMLElement>("[data-cart-target]");
  const image = source instanceof HTMLImageElement ? source : source?.querySelector("img");
  if (!target || !image || flights >= MAX_FLIGHTS || prefersReducedMotion() || typeof image.animate !== "function") return;

  const photo = image.getBoundingClientRect();
  const visible = isOnScreen(photo);
  const origin = visible ? photo : button?.getBoundingClientRect();
  const icon = (target.querySelector("svg") ?? target).getBoundingClientRect();
  if (!origin?.width || !icon.width) return;

  const cutout = Boolean(image.closest(".public-image--cutout"));
  const size = visible ? Math.min(photo.width, photo.height, cutout ? MAX_CUTOUT_PX : MAX_PHOTO_PX) : FROM_BUTTON_PX;
  const from = { x: origin.left + origin.width / 2, y: origin.top + origin.height / 2 };
  const to = { x: icon.left + icon.width / 2, y: icon.top + icon.height / 2 };

  const ghost = document.createElement("div");
  ghost.className = `fly-to-cart${cutout ? "" : " fly-to-cart--photo"}`;
  ghost.setAttribute("aria-hidden", "true");
  Object.assign(ghost.style, { left: `${from.x - size / 2}px`, top: `${from.y - size / 2}px`, width: `${size}px`, height: `${size}px` });
  const clone = document.createElement("img");
  clone.src = image.currentSrc || image.src;
  clone.alt = "";
  ghost.appendChild(clone);
  document.body.appendChild(ghost);

  const duration = getFlightDuration(from, to);
  flights += 1;
  let landed = false;
  const land = (caught: boolean) => {
    if (landed) return;
    landed = true;
    window.clearTimeout(safety);
    flights -= 1;
    ghost.remove();
    [...landings].forEach((notify) => notify());
    if (caught && target.isConnected) catchInCart(target, to);
  };
  // App bị đưa xuống nền giữa chừng thì hoạt ảnh đứng lại: số trên giỏ vẫn phải đúng.
  const safety = window.setTimeout(() => land(false), duration + 400);
  const flight = ghost.animate(getFlightFrames(from, to, size).map(({ offset, x, y, scale, rotate, opacity }) => ({
    offset, opacity, transform: `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotate(${rotate.toFixed(2)}deg) scale(${scale.toFixed(4)})`,
  })), { duration, easing: "linear", fill: "forwards" });
  flight.onfinish = () => land(true);
  flight.oncancel = () => land(false);
};
