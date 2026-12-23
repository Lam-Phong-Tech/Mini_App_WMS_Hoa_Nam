import { describe, expect, it } from "vitest";

import { getSwipeStep } from "@/motion/swipe";

describe("vuốt đổi trang", () => {
  it.each([
    [-80, 600, 1], [80, 600, -1], // đủ xa
    [-30, 50, 1], [30, 50, -1], // ngắn nhưng nhanh
    [-30, 600, 0], [10, 5, 0], [0, 0, 0], // chạm nhẹ hoặc kéo dở
  ])("kéo %spx trong %sms → %s", (dx, ms, step) => expect(getSwipeStep(dx, ms)).toBe(step));
});
