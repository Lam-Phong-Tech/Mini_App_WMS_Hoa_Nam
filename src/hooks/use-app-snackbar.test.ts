import { describe, expect, it } from "vitest";
import { BOTTOM_BAR_SELECTOR, TOAST_EDGE_PX, TOAST_GAP_PX, getToastBottom } from "./use-app-snackbar";

describe("toast clearance above the bottom bars", () => {
  it("sits just above the tallest visible bar", () => {
    // Màn 827px: thanh tab bắt đầu ở 763, thanh "Tiếp tục" của giỏ ở 641.
    expect(getToastBottom(827, [763])).toBe(827 - 763 + TOAST_GAP_PX);
    expect(getToastBottom(827, [763, 641])).toBe(827 - 641 + TOAST_GAP_PX);
  });

  it("falls back to the screen edge when no bar is showing", () => {
    expect(getToastBottom(827, [])).toBe(TOAST_EDGE_PX);
    expect(getToastBottom(827, [900])).toBe(TOAST_EDGE_PX);
  });

  it("ignores the product buy bar while it is tucked away", () => {
    expect(BOTTOM_BAR_SELECTOR).toContain(".detail-template__conversion:not(.is-tucked)");
    expect(BOTTOM_BAR_SELECTOR).toContain(".order-sticky-bar");
    expect(BOTTOM_BAR_SELECTOR).toContain(".hn-bottom-navigation");
  });
});
