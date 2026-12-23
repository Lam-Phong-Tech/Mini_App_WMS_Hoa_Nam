import { describe, expect, it } from "vitest";

import { formatCount, formatQuantity } from "@/components/count-badge";

describe("số đếm", () => {
  it.each([[0, "0"], [-3, "0"], [NaN, "0"], [1, "1"], [9, "9"], [99, "99"], [100, "99+"], [199_980, "99+"]])("%s → %s", (count, text) => expect(formatCount(count)).toBe(text));
  it("chỗ hẹp dùng mức 9", () => { expect(formatCount(9, 9)).toBe("9"); expect(formatCount(10, 9)).toBe("9+"); });
  it("trong câu chữ viết đủ số", () => expect(formatQuantity(79_992)).toBe("79.992"));
});
