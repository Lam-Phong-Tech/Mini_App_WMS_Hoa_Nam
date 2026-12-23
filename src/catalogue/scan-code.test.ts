import { describe, expect, it } from "vitest";

import { getScanDestination } from "@/catalogue/scan-code";
import { splitSpecValue } from "@/components/catalogue/spec-value";

describe("scan code destination", () => {
  it("opens a product link, searches a code and refuses foreign links", () => {
    expect(getScanDestination("https://hoanam.example/products/may-khoan-dcpl2045?x=1")).toBe("/products/may-khoan-dcpl2045");
    expect(getScanDestination(" DCPL2045 ")).toBe("/search?q=DCPL2045");
    expect(getScanDestination("8936012345678")).toBe("/search?q=8936012345678");
    expect(getScanDestination("https://example.com/promo")).toBeNull();
    expect(getScanDestination("   ")).toBeNull();
  });
});

describe("spec value", () => {
  it("separates the number from its unit and leaves other values alone", () => {
    expect(splitSpecValue("45 N.m")).toEqual(["45", "N.m"]);
    expect(splitSpecValue("20V")).toEqual(["20", "V"]);
    expect(splitSpecValue("Ø26 mm")).toEqual(["Ø26", "mm"]);
    expect(splitSpecValue("0-450 v/p")).toEqual(["0-450", "v/p"]);
    expect(splitSpecValue("Loại 2")).toEqual(["Loại 2", ""]);
  });
});
