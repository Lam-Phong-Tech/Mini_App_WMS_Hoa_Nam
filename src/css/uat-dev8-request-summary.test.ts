import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync(new URL("../pages/product-selection.tsx", import.meta.url), "utf8");
const style = readFileSync(new URL("./uat-dev8-request-summary.scss", import.meta.url), "utf8");
const app = readFileSync(new URL("../app.ts", import.meta.url), "utf8");

describe("two-scroll request-summary layout", () => {
  it("keeps one action bar mounted for both empty and selected states", () => {
    expect(page).toContain('className="action-bar"');
    expect(page).not.toMatch(/selectedItems\.length \? <div className="action-bar"/);
    expect(page).toContain('disabled={!selectedItems.length}');
  });

  it("uses a bounded inner product-list scrollbar while the request card remains below it", () => {
    expect(style).toMatch(/\.hn-page--selection \.selection-list\s*\{[\s\S]*?max-height: 420px;[\s\S]*?overflow-y: auto;/);
    expect(style).toMatch(/grid-auto-rows: auto;/);
    expect(style).toMatch(/\.hn-page--selection \.selection-list \.selection-product\s*\{[\s\S]*?height: auto;/);
    expect(style).toMatch(/overscroll-behavior: contain;/);
    expect(style).toMatch(/scrollbar-gutter: stable;/);
    expect(style).toMatch(/\.hn-page--selection \.selection-summary\s*\{[\s\S]*?position: static;/);
  });

  it("does not reserve a second empty panel below the request card", () => {
    expect(style).toMatch(/\.hn-page--selection \.hn-content\s*\{[\s\S]*?padding-bottom: var\(--hn-safe-bottom\);/);
  });

  it("loads after the previous UAT request styles", () => {
    expect(app.indexOf("@/css/uat-dev8-request-summary.scss")).toBeGreaterThan(app.indexOf("@/css/uat-dev8-tc-ui25.scss"));
  });
});
