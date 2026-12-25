import { describe, expect, it } from "vitest";

import { estimateRowHeight, rememberRowHeight } from "@/catalogue/row-heights";

describe("chiều cao hàng đã đo của danh sách dài", () => {
  it("trả đúng số đo cho hàng đã hiện, hàng chưa hiện thì theo trung bình", () => {
    expect(estimateRowHeight("luoi-2-384", "a", 340)).toBe(340);
    ["a", "b", "c"].forEach((row, index) => rememberRowHeight("luoi-2-384", row, 330 + index * 10));
    // Mới ba hàng thì chưa đoán theo trung bình.
    expect(estimateRowHeight("luoi-2-384", "z", 300)).toBe(300);
    rememberRowHeight("luoi-2-384", "d", 360);
    expect(estimateRowHeight("luoi-2-384", "b", 300)).toBe(340);
    expect(estimateRowHeight("luoi-2-384", "z", 300)).toBe(345);
  });

  it("đo lại một hàng thì không cộng dồn, và không lẫn giữa hai bề rộng", () => {
    rememberRowHeight("luoi-2-384", "a", 370);
    expect(estimateRowHeight("luoi-2-384", "a", 300)).toBe(370);
    expect(estimateRowHeight("luoi-2-384", "z", 300)).toBe(355);
    expect(estimateRowHeight("luoi-3-800", "a", 400)).toBe(400);
    rememberRowHeight("luoi-3-800", "a", 0);
    expect(estimateRowHeight("luoi-3-800", "a", 400)).toBe(400);
  });
});
