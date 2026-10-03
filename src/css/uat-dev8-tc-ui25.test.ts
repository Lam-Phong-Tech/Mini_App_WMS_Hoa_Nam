import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const app = readFileSync(new URL("../app.ts", import.meta.url), "utf8");
const detail = readFileSync(new URL("../pages/product-detail.tsx", import.meta.url), "utf8");
const routes = readFileSync(new URL("../routes.ts", import.meta.url), "utf8");
const style = readFileSync(new URL("./uat-dev8-tc-ui25.scss", import.meta.url), "utf8");

describe("UAT_Dev_v8 TC_UI_25 product request review", () => {
  it("reviews exactly the current product and variant before the quote form", () => {
    expect(detail).toContain("setSelectedItems([{ product_id: product.product_id, variant_id: variantId ?? null");
    expect(detail).toContain('navigate("/selection", { animate: false })');
    expect(detail).not.toContain("addSelectedItem({ product_id: product.product_id");
  });

  it("keeps the one-product context clean and gives editing to the contact form", () => {
    expect(style).toMatch(/\.quote-context__count,[\s\S]*?display: none;/);
    expect(style).toContain(".quote-context .quote-edit-selection");
    expect(style).toMatch(/\.quote-form__product-picker > button\s*\{[\s\S]*?min-height: 50px;/);
  });

  it("retains the full-width contact submission CTA after the selected product", () => {
    expect(style).toMatch(/\.quote-form \.quote-submit\s*\{[\s\S]*?width: 100%;[\s\S]*?background: var\(--hn-gradient-primary\);/);
  });

  it("keeps the Contact tab active for a quote nested below Product Detail", () => {
    expect(routes).toContain('^\\/products\\/[^/]+\\/quote(?:\\/|$)');
  });

  it("loads after the prior UAT reference layers", () => {
    expect(app.indexOf("@/css/uat-dev8-tc-ui25.scss")).toBeGreaterThan(app.indexOf("@/css/uat-dev8-tc-ui24.scss"));
  });
});
