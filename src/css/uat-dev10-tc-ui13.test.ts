import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const app = readFileSync(new URL("../app.ts", import.meta.url), "utf8");
const style = readFileSync(new URL("./uat-dev10-tc-ui13.scss", import.meta.url), "utf8");

describe("UAT_Dev_v10 TC_UI_13 neutral availability frames", () => {
  it("keeps a white rectangular frame with aligned icon and black label", () => {
    expect(style).toMatch(/min-height: 0;[\s\S]*?align-items: center;[\s\S]*?gap: 4px;[\s\S]*?border-radius: 6.4px;/);
    expect(style).toContain("font-size: 14px;");
    expect(style).toContain("color: var(--hn-text-primary);");
    expect(style).toContain("background: var(--hn-surface);");
  });

  it("keeps status colour on the icon while the frame stays neutral", () => {
    expect(style).toMatch(/> svg[\s\S]*?color: #28c76f;/);
    expect(style).toMatch(/border: 1px solid var\(--hn-border\);/);
    expect(style).toMatch(/availability-chip--preorder > svg[\s\S]*?color: #ff9f43;/);
    expect(style).toContain(".hn-theme .compare-card .compare-stock");
    expect(style).toContain(".detail-template__classification .detail-template__availability");
    expect(style).toContain(".hn-page--selection .selection-product em");
    expect(style).toContain(".quote-selected-item__copy em");
  });

  it("loads after the prior availability styling", () => {
    expect(app.indexOf("@/css/uat-dev10-tc-ui13.scss")).toBeGreaterThan(app.indexOf("@/css/uat-dev9-tc-ui16.scss"));
  });
});
