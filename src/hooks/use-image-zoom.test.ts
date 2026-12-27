import { describe, expect, it, vi } from "vitest";

vi.mock("@/motion/reduced-motion", () => ({ prefersReducedMotion: () => false }));

import { getMaxZoom, zoomAround } from "@/hooks/use-image-zoom";

describe("xem ảnh lớn", () => {
  it("mức phóng cao nhất theo số điểm ảnh thật: ảnh nhỏ không phóng tới vỡ hạt", () => {
    // Ảnh 800px trong khung 400 điểm: còn nhiều chi tiết. Ảnh 300px: phóng nữa là vỡ.
    expect(getMaxZoom(400 / 800)).toBe(3);
    expect(getMaxZoom(400 / 300)).toBe(2);
    expect(getMaxZoom(400 / 4000)).toBe(4);
    expect(getMaxZoom(0)).toBe(2);
  });

  it("phóng quanh ngón tay: điểm ảnh dưới ngón tay đứng yên", () => {
    const before = { scale: 1.5, x: 20, y: -10 };
    const finger = { x: 80, y: 40 };
    const after = zoomAround(before, 3, finger);
    const pointOnImage = (view: typeof before) => ({ x: (finger.x - view.x) / view.scale, y: (finger.y - view.y) / view.scale });
    expect(pointOnImage(after).x).toBeCloseTo(pointOnImage(before).x);
    expect(pointOnImage(after).y).toBeCloseTo(pointOnImage(before).y);
  });
});
