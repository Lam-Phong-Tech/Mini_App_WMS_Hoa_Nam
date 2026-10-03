import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const searchPage = readFileSync(new URL("../pages/search.tsx", import.meta.url), "utf8");
const resultList = readFileSync(new URL("../components/catalogue/search-result-list.tsx", import.meta.url), "utf8");
const style = readFileSync(new URL("./uat-dev8-tc-ui13.scss", import.meta.url), "utf8");

describe("UAT_Dev_v8 TC_UI_13 search frame", () => {
  it("counts a selected availability state in the filter button", () => {
    expect(searchPage).toContain('Number(availability !== "ALL")');
    expect(searchPage).toContain('availability === "ALL"');
    expect(searchPage).toContain(': visibleProducts.length;');
  });

  it("shows the public product code without appending the category label", () => {
    expect(resultList).toContain('visibleText(product.primary_code) ?? visibleText(product.model)');
    expect(resultList).not.toContain('const category = visibleText(product.category.display_name)');
    expect(resultList).not.toContain('` · ${detail}`');
  });

  it("locks the reference one-column result frame at mobile width", () => {
    expect(style).toMatch(/search-suggestion-results__list > button\s*\{[\s\S]*?min-height: 104px;/);
    expect(style).toMatch(/search-suggestion-results__image\s*\{[\s\S]*?width: 68px;/);
    expect(style).toContain('color: var(--hn-text-muted);');
  });
});
