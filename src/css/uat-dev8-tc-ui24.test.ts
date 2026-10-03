import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const app = readFileSync(new URL("../app.ts", import.meta.url), "utf8");
const detail = readFileSync(new URL("../components/catalogue/product-detail-template.tsx", import.meta.url), "utf8");
const style = readFileSync(new URL("./uat-dev8-tc-ui24.scss", import.meta.url), "utf8");

describe("UAT_Dev_v8 TC_UI_24 detail conversion bar", () => {
  it("keeps the call and chat actions as the intentional compact pair", () => {
    expect(detail).toContain('compact showUnavailable className="detail-template__contact-actions"');
    expect(style).toMatch(/grid-template-columns: repeat\(2, 44px\);/);
    expect(style).toMatch(/width: 95\.2px;/);
    expect(style).toMatch(/gap: 7\.2px;/);
  });

  it("gives the request button the full remaining grid column", () => {
    expect(style).toMatch(/grid-template-columns: 95\.2px minmax\(0, 1fr\);/);
    expect(style).toMatch(/\.detail-template__request\s*\{[\s\S]*?grid-column: 2;[\s\S]*?width: 100%;/);
    expect(style).toMatch(/min-height: 48px;/);
  });

  it("loads after the prior UAT visual layers", () => {
    expect(app.indexOf("@/css/uat-dev8-tc-ui24.scss")).toBeGreaterThan(app.indexOf("@/css/uat-dev8-tc-ui23.scss"));
  });
});
