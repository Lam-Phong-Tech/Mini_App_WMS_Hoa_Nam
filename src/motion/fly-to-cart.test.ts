import { describe, expect, it } from "vitest";

import { getFlightDuration, getFlightFrames } from "./fly-to-cart";

const FROM = { x: 100, y: 300 };
const CART = { x: 240, y: 760 };

describe("flight into the cart", () => {
  const frames = getFlightFrames(FROM, CART, 200);

  it("lifts off from the photo itself and lands on the cart icon, small", () => {
    expect(frames[0]).toMatchObject({ x: 0, y: 0, scale: 1, rotate: 0, opacity: 1, offset: 0 });
    const last = frames[frames.length - 1];
    expect(last.offset).toBe(1);
    expect(last.x).toBeCloseTo(140, 5);
    expect(last.y).toBeCloseTo(460, 5);
    expect(last.scale * 200).toBeCloseTo(28, 5);
  });

  it("rises first, then falls in one smooth arc without a kink", () => {
    const top = Math.min(...frames.map((frame) => frame.y));
    expect(top).toBeLessThan(-12);
    const turn = frames.findIndex((frame) => frame.y === top);
    frames.slice(1, turn + 1).forEach((frame, index) => expect(frame.y).toBeLessThanOrEqual(frames[index].y));
    frames.slice(turn + 1).forEach((frame, index) => expect(frame.y).toBeGreaterThan(frames[turn + index].y));
    // Vận tốc giữa hai khung liền nhau không được nhảy bậc: chỗ gãy nhịp chính là điều khách chê ở bản cũ.
    const speed = frames.slice(1).map((frame, index) => Math.hypot(frame.x - frames[index].x, frame.y - frames[index].y));
    const jumps = speed.slice(1).map((value, index) => Math.abs(value - speed[index]));
    expect(Math.max(...jumps)).toBeLessThan(6);
  });

  it("stays visible until it drops into the icon", () => {
    expect(frames.filter((frame) => frame.offset <= 0.9).every((frame) => frame.opacity === 1)).toBe(true);
    expect(frames[frames.length - 1].opacity).toBeLessThan(0.2);
  });

  it("takes longer from further away, never long enough to wait for", () => {
    expect(getFlightDuration(CART, CART)).toBe(480);
    expect(getFlightDuration(FROM, CART)).toBeGreaterThan(560);
    expect(getFlightDuration({ x: 0, y: 0 }, { x: 1000, y: 1200 })).toBe(700);
  });
});
