import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync(new URL("./product-library.tsx", import.meta.url), "utf8");
const style = readFileSync(new URL("../css/uat-retest-v9-tc-ui10.scss", import.meta.url), "utf8");

describe("saved-products request action", () => {
  it("shows the approved device-local storage notice for saved products", () => {
    expect(page).toContain('className="library-foot"');
    expect(page).toContain("Danh sách chỉ lưu trên máy này");
  });

  it("sends all saved products to review before the quote form", () => {
    expect(page).toContain("requestSavedProducts");
    expect(page).toContain("setSelectedItems(library.products.map");
    expect(page).toContain("Gửi yêu cầu cho danh sách");
    expect(page).toContain('navigate("/selection", { animate: false })');
  });

  it("renders a count/CTA row and the saved-library progress line", () => {
    expect(page).toContain("<output>{library.products.length} sản phẩm</output>");
    expect(page).toContain('className="library-head"');
    expect(page).toContain("Đã hiển thị {library.products.length} / {library.products.length} sản phẩm");
    expect(style).toMatch(/\.hn-page--saved \.library-saved-request\s*\{[\s\S]*?display: flex;/);
    expect(style).toMatch(/background: var\(--hn-gradient-primary\);/);
  });

  it("uses the approved compact empty state for a saved library with no products", () => {
    expect(page).toContain('className="hn-empty"');
    expect(page).toContain("Bạn chưa lưu sản phẩm nào");
    // Nút lưu trên thẻ là hình trái tim, không có chữ "Lưu", nên câu chỉ dẫn gọi đúng thứ khách nhìn thấy.
    expect(page).toContain("Chạm hình trái tim trên sản phẩm để lưu lại.");
    expect(page).toContain("Khám phá sản phẩm");
    expect(page).not.toContain("<EmptyCatalogue");
    expect(style).toMatch(/\.hn-page--saved \.library-empty--saved\s*\{[\s\S]*?border-radius: 16px;/);
    expect(style).toMatch(/\.hn-page--saved \.library-empty--saved button\s*\{[\s\S]*?background: var\(--hn-gradient-primary\);/);
  });
});
