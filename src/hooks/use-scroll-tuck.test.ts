import { describe, expect, it } from "vitest";
import { nextTucked } from "@/hooks/use-scroll-tuck";

describe("floating support scroll tuck", () => {
  it("always shows the control near the top of the page", () => {
    expect(nextTucked(400, 20, true)).toEqual({ tucked: false, anchorTop: 20 });
  });
  it("tucks while scrolling down and returns on scroll up", () => {
    expect(nextTucked(100, 300, false).tucked).toBe(true);
    expect(nextTucked(300, 200, true).tucked).toBe(false);
  });
  it("ignores small jitters below the threshold", () => {
    expect(nextTucked(300, 305, true)).toEqual({ tucked: true, anchorTop: 300 });
    expect(nextTucked(300, 295, false)).toEqual({ tucked: false, anchorTop: 300 });
  });
});
