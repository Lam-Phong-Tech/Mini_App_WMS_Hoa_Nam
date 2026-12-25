import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync(new URL("../pages/compare.tsx", import.meta.url), "utf8");
const sheet = readFileSync(new URL("../components/bottom-sheet.tsx", import.meta.url), "utf8");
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
    // Một nút duy nhất trong lưới thẻ: ô trống cạnh máy đầu tiên, hoặc một hàng dưới hai máy.
    expect(page.match(/<UiIcon name="listPlus" size=\{\d+\} \/>\{addLabel\}/g)).toHaveLength(1);
  });

  it("keeps the second-model selection in an accessible comparison dialog", () => {
    expect(page).toContain("Thêm sản phẩm so sánh");
    // Hộp thoại nay là tấm trượt dùng chung: vai trò "dialog", giữ tiêu điểm, đóng bằng Esc và nút Back.
    expect(page).toContain('<BottomSheet title="Thêm sản phẩm so sánh"');
    expect(sheet).toContain('role="dialog"');
    expect(sheet).toContain('aria-modal="true"');
    expect(page).toContain('aria-label="Model có thể thêm vào so sánh"');
    expect(page).not.toContain("navigate(addModelPath");
    expect(style).toContain(".compare-add-modal");
  });

  it("waits for two models before rendering comparison facts and their CTA", () => {
    expect(page).toMatch(/products\.length >= 2 \? \(\s*<div className="versus__facts">/);
    expect(page).toMatch(/products\.length >= 2 \? \(\s*<div className="action-bar">/);
  });

  it("keeps the one-model note and consultation CTA below the add-model control", () => {
    const addControl = page.indexOf("versus__add--tile");
    const note = page.indexOf("Chọn thêm một model cùng danh mục để đối chiếu.");
    const consultation = page.indexOf('className="action-bar"');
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
