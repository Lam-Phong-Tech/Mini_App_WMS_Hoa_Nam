import { describe, expect, it } from "vitest";

import { navDepth, navDirection } from "./nav";
import { shouldDismissSheet } from "./sheet-drag";

describe("kéo tấm chọn để đóng", () => {
  it("closes on a long drag or a quick flick, springs back otherwise", () => {
    expect(shouldDismissSheet(140, 600)).toBe(true);
    expect(shouldDismissSheet(60, 80)).toBe(true);
    expect(shouldDismissSheet(60, 600)).toBe(false);
    expect(shouldDismissSheet(10, 5)).toBe(false);
  });
});

describe("hướng chuyển trang", () => {
  it("slides forward when going deeper and back when returning", () => {
    expect(navDirection("/products", "/products/khoan-pin?from=home")).toBe("forward");
    expect(navDirection("/products/khoan-pin", "/products")).toBe("back");
    expect(navDirection("/orders/PV-000001", -1)).toBe("back");
  });
  it("only fades between tabs and treats checkout as a step after the cart", () => {
    expect(navDirection("/home", "/cart")).toBe("fade");
    expect(navDirection("/categories", "/home")).toBe("fade");
    expect(navDirection("/cart", "/checkout")).toBe("forward");
    expect(navDirection("/checkout", "/cart")).toBe("back");
    expect(navDepth("/products/")).toBe(1);
  });
});
