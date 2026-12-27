import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const app = readFileSync(new URL("../app.ts", import.meta.url), "utf8");
const searchList = readFileSync(new URL("../components/catalogue/search-result-list.tsx", import.meta.url), "utf8");
const card = readFileSync(new URL("../components/catalogue/product-card.tsx", import.meta.url), "utf8");
const style = readFileSync(new URL("./uat-retest-v9-tc-ui13.scss", import.meta.url), "utf8");

describe("UAT_Retest_v9 TC_UI_13 availability status frames", () => {
  it("uses the same public availability line in search and catalogue cards", () => {
    expect(searchList).toContain('availability-chip ${isPreorder ? "availability-chip--preorder" : ""}');
    expect(searchList).toContain("<OrderStock product={product} />");
    expect(card).toContain("<OrderStock product={product} />");
  });

  it("renders compact rectangular chips with aligned icon and label", () => {
    expect(style).toMatch(/min-height: 26px;/);
    expect(style).toMatch(/align-items: center;/);
    expect(style).toMatch(/gap: 4px;/);
    expect(style).toMatch(/border-radius: 7px;/);
    expect(style).toMatch(/width: 12px;/);
  });

  it("uses distinct green in-stock and orange preorder framing", () => {
    expect(style).toMatch(/border: 1px solid #c7edda;/);
    expect(style).toMatch(/availability-chip--preorder[\s\S]*?border-color: #ffd38b;/);
    expect(style).toMatch(/availability-chip--preorder > svg[\s\S]*?color: #ef941d;/);
  });

  it("keeps selected availability filters balanced with the reference gradient", () => {
    expect(style).toMatch(/availability-filter__options > button[\s\S]*?min-height: 40px;/);
    expect(style).toMatch(/availability-filter__options > button\.is-active[\s\S]*?background: var\(--hn-gradient-primary\);/);
  });

  it("loads after the other Retest v9 visual layers", () => {
    expect(app.indexOf("@/css/uat-retest-v9-tc-ui13.scss")).toBeGreaterThan(app.indexOf("@/css/uat-retest-v9-tc-ui12.scss"));
  });
});
