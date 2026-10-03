import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync(new URL("../pages/compare.tsx", import.meta.url), "utf8");
const style = readFileSync(new URL("./uat-dev6-tc-ui06.scss", import.meta.url), "utf8");

describe("UAT_Dev_v6 TC_UI_06 empty comparison flow", () => {
  it("lets the customer choose a category and a first model instead of showing a dead-end empty state", () => {
    expect(page).toContain("Danh mục so sánh");
    expect(page).toContain("Chọn model đầu tiên");
    expect(page).toContain("Danh sách model có thể so sánh");
    expect(page).not.toContain('aria-label="Chưa chọn sản phẩm để so sánh"');
  });

  it("keeps the compact first-model controls and bottom CTA visible on a phone", () => {
    expect(style).toMatch(/\.compare-screen\s*\{\s*width: min\(100%, 960px\);\s*max-width: 960px;/);
    expect(style).toMatch(/\.compare-picker__list > button\s*\{[^}]*min-height: 88px;[^}]*grid-template-columns: 68px minmax\(0, 1fr\) 28px;/);
    expect(style).toMatch(/\.hn-page--compare \.hn-content\s*\{[^}]*padding: 12px 16px calc\(96px \+ var\(--hn-safe-bottom\)\)/);
    expect(style).toMatch(/\.compare-picker__list > button\s*\{[^}]*min-height: 102px;[^}]*grid-template-columns: 60px minmax\(0, 1fr\) 24px;/);
    expect(style).toMatch(/\.compare-picker__list \.public-image\s*\{[^}]*width: 60px;[^}]*height: 50px;/);
  });

  it("uses the approved list-plus affordance for adding comparison models", () => {
    expect(page).toContain('name="listPlus" size={22}');
    expect(page).toContain('name="listPlus" size={20}');
  });

  it("keeps the second-model selection in an accessible comparison dialog", () => {
    expect(page).toContain("Thêm sản phẩm so sánh");
    expect(page).toContain('role="dialog"');
    expect(page).toContain("compare-add-modal__list");
    expect(page).not.toContain("navigate(addModelPath");
    expect(style).toContain(".compare-add-modal");
  });

  it("waits for two models before rendering comparison facts and their CTA", () => {
    expect(page).toMatch(/products\.length >= 2 \? \(\s*<div className="compare-features">/);
    expect(page).toMatch(/products\.length >= 1 \? \(\s*<div className="compare-actions">/);
  });

  it("keeps the one-model note and consultation CTA below the add-model control", () => {
    const addControl = page.indexOf('className="compare-add"');
    const note = page.indexOf('className="compare-selection-note"');
    const consultation = page.indexOf('className="compare-actions"');
    expect(addControl).toBeGreaterThan(-1);
    expect(note).toBeGreaterThan(addControl);
    expect(consultation).toBeGreaterThan(note);
    expect(page).toContain("Tư vấn {products.length} sản phẩm");
  });

  it("routes comparison consultation through product selection before the quote form", () => {
    expect(page).toMatch(/const requestConsultation[\s\S]*?setSelectedItems[\s\S]*?rememberSelectedProducts[\s\S]*?navigate\("\/selection", \{ animate: false \}\)/);
    expect(page).not.toMatch(/const requestConsultation[\s\S]*?navigate\("\/quote", \{ animate: false \}\)/);
  });

  it("uses the measured 520px Preview rhythm for the one-model comparison state", () => {
    expect(style).toMatch(/\.hn-page--compare \.hn-content\s*\{[^}]*padding: 12px 16px calc\(96px \+ var\(--hn-safe-bottom\)\)/);
    expect(style).toMatch(/\.compare-heading h1\s*\{[^}]*font-size: 25px;[^}]*line-height: 1\.25;/);
    expect(style).toMatch(/\.compare-heading p:not\(\.info-card__eyebrow\)\s*\{[^}]*font-size: 14px;[^}]*line-height: 1\.65;/);
    expect(style).toMatch(/\.compare-card\s*\{[^}]*min-height: 143px;/);
    expect(style).toMatch(/\.compare-actions\s*\{[^}]*margin-top: 8px;/);
    expect(style).toMatch(/\.compare-add-modal__dialog\s*\{[^}]*width: min\(100%, 488px\);/);
  });
});
