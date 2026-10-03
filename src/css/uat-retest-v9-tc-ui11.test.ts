import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync(new URL("../pages/help.tsx", import.meta.url), "utf8");
const style = readFileSync(new URL("./uat-retest-v9-tc-ui11.scss", import.meta.url), "utf8");
const app = readFileSync(new URL("../app.ts", import.meta.url), "utf8");

describe("UAT_Retest_v9 TC_UI_11 help and hotline", () => {
  it("uses black closed FAQ titles and blue active FAQ titles", () => {
    expect(style).toMatch(/details:not\(\[open\]\) summary\s*\{[\s\S]*?color: var\(--hn-text-primary\);/);
    expect(style).toMatch(/details\[open\] summary\s*\{[\s\S]*?color: var\(--hn-primary\);/);
  });

  it("places the support copy below its standalone icon row", () => {
    expect(style).toMatch(/\.help-support\s*\{[\s\S]*?grid-template-columns: minmax\(0, 1fr\);/);
    expect(style).toMatch(/\.help-support__copy\s*\{[\s\S]*?display: grid;/);
  });

  it("opens the native dialer with the approved hotline instead of routing to Contact", () => {
    expect(page).toContain("getOfflineHotline(config)");
    expect(page).toContain("openDeviceDialer(hotline.tel, toTelHref(hotline.tel))");
    expect(page).not.toContain('help-support__hotline" onClick={() => navigate("/contact"');
  });

  it("loads after the previous UAT styles", () => {
    expect(app.indexOf("@/css/uat-retest-v9-tc-ui11.scss")).toBeGreaterThan(app.indexOf("@/css/uat-retest-v9-tc-ui10.scss"));
  });
});
