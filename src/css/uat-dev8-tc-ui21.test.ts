import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getActiveCatalogueFilterCount } from "@/catalogue/catalogue-filter-utils";

const productList = readFileSync(new URL("../pages/product-list.tsx", import.meta.url), "utf8");
const sheet = readFileSync(new URL("../components/catalogue/filter-sheet.tsx", import.meta.url), "utf8");
const style = readFileSync(new URL("./uat-dev8-tc-ui21.scss", import.meta.url), "utf8");

describe("UAT_Dev_v8 TC_UI_21 catalogue filtering", () => {
  it("includes stock availability in the toolbar count without adding a duplicate active chip", () => {
    expect(productList).toContain('getActiveCatalogueFilterCount(query, availability)');
    expect(getActiveCatalogueFilterCount({ domain: "POWER_TOOLS" }, "ALL")).toBe(1);
    expect(getActiveCatalogueFilterCount({ domain: "POWER_TOOLS" }, "PREORDER")).toBe(2);
    expect(productList).toContain('Number((query.sort ?? "featured") !== "featured")');
    expect(productList).not.toContain('availability === "Sẵn hàng"');
  });

  it("renders the approved filter title, close action, outline reset, and apply CTA", () => {
    // Tiêu đề và nút đóng do tấm trượt dùng chung vẽ; hai nút ở chân tấm: viền là xóa, đặc là áp dụng.
    expect(sheet).toContain('<BottomSheet className="filter-sheet" title="Lọc và sắp xếp"');
    expect(sheet).toContain('className="order-button order-button--secondary filter-sheet__clear"');
    expect(sheet).toContain('className="order-button filter-sheet__apply"');
    expect(sheet).toContain("Xóa bộ lọc</button>");
    expect(sheet).toContain('"Áp dụng"');
  });

  it("uses the large rounded sheet geometry and framed reset action", () => {
    expect(style).toMatch(/\.catalogue-filter-sheet \.zaui-sheet-content\s*\{[\s\S]*?border-radius: 24px 24px 0 0;/);
    expect(style).toMatch(/\.filter-sheet__heading > button\s*\{[\s\S]*?width: 48px;/);
    expect(style).toMatch(/\.filter-sheet__clear\s*\{[\s\S]*?border: 1px solid var\(--hn-primary\);/);
    expect(style).toMatch(/\.filter-sheet__apply\s*\{[\s\S]*?background: var\(--hn-gradient-primary\);/);
  });
});
