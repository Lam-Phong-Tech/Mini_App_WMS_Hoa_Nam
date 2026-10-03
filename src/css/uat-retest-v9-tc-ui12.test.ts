import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const app = readFileSync(new URL("../app.ts", import.meta.url), "utf8");
const page = readFileSync(new URL("../pages/product-library.tsx", import.meta.url), "utf8");
const style = readFileSync(new URL("./uat-retest-v9-tc-ui12.scss", import.meta.url), "utf8");

describe("UAT_Retest_v9 TC_UI_12 recent-history confirmation", () => {
  it("keeps the clear action behind an explicit in-app confirmation", () => {
    expect(page).toContain("clearConfirmOpen");
    expect(page).toContain("Xóa lịch sử xem?");
    expect(page).toContain("Giữ lại");
    expect(page).toContain("Xóa lịch sử xem");
  });

  it("centers the dialog over its blurred library backdrop", () => {
    expect(style).toMatch(/\.library-clear-dialog\s*\{[\s\S]*?display: grid;[\s\S]*?place-items: center;/);
    expect(style).toMatch(/\.library-clear-dialog__backdrop\s*\{[\s\S]*?backdrop-filter: blur\(6px\);/);
    expect(style).toMatch(/\.library-clear-dialog__card\s*\{[\s\S]*?border-radius: 24px;/);
  });

  it("uses the two correctly proportioned confirmation actions", () => {
    expect(style).toMatch(/grid-template-columns: minmax\(0, \.65fr\) minmax\(0, 1fr\);/);
    expect(style).toMatch(/\.library-clear-dialog__card > div > button\s*\{[\s\S]*?min-height: 50px;/);
  });

  it("loads after the prior Retest v9 component layers", () => {
    expect(app.indexOf("@/css/uat-retest-v9-tc-ui12.scss")).toBeGreaterThan(app.indexOf("@/css/uat-retest-v9-tc-ui11.scss"));
  });
});
