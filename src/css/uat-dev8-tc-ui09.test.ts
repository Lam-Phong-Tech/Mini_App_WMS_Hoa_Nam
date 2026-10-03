import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync(new URL("../pages/product-list.tsx", import.meta.url), "utf8");
const style = readFileSync(new URL("./uat-dev8-tc-ui09.scss", import.meta.url), "utf8");

describe("UAT_Dev_v8 TC_UI_09 Home concrete collection", () => {
  it("keeps the approved Home title and six-item total separate from the API category total", () => {
    expect(page).toContain('getHomeCategoryTitle(query)');
    expect(page).toContain('getCategoryFilterLabel(query.category, categoryState.categories, results.loadedProducts)');
    expect(page).not.toContain('? "Sản phẩm trong danh mục"');
    expect(page).toContain('isHomeConcreteCollection ? 50 : PRODUCT_PAGE_LIMIT');
    expect(page).toContain('collectionProducts.length');
  });

  it("uses the approved rectangular chips and a distinct reset row", () => {
    expect(style).toMatch(/availability-filter\s*\{[\s\S]*?margin-bottom: -12px;/);
    expect(style).toMatch(/catalogue-screen--home-category[\s\S]*?min-height: 44px;/);
    expect(style).toMatch(/catalogue-active-filters__clear\s*\{[\s\S]*?width: 100%;/);
    expect(style).toMatch(/catalogue-active-filters__clear\s*\{[\s\S]*?min-height: 32px;/);
    expect(style).toMatch(/border-radius: 10px;/);
  });
});
