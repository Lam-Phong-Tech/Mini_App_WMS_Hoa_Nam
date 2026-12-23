import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(process.cwd(), "src/css/order-preview.scss"), "utf8");
const section = css.slice(css.indexOf("Máy tính bảng (27): rà"));

describe("Máy tính bảng (27)", () => {
  it("đặt sau đợt Rà lỗi nhỏ (26)", () => {
    expect(css.indexOf("Máy tính bảng (27): rà")).toBeGreaterThan(css.indexOf("Rà lỗi nhỏ (26): rà"));
  });

  it("bản trình duyệt dùng khung di động ở mọi bề rộng, giống Zalo thật", () => {
    expect(css).not.toMatch(/@media \(min-width: 701px\) and \(max-width: 1199px\) \{\s*\/\* Ẩn hàng menu kiểu máy tính/);
    expect(css).toMatch(/@media \(min-width: 701px\) \{\s*\/\* Ẩn hàng menu kiểu máy tính/);
  });

  it("lề nội dung dùng chung một biến cho băng cuộn, ô tìm và thanh dính", () => {
    expect(section).toContain("@media (min-width: 701px) { .hn-page { --hn-gutter: 32px; } }");
    expect(section).toContain("scroll-padding-inline: var(--hn-gutter)");
    expect(section).toContain(".hn-topbar-search { width: calc(100% - 2 * var(--hn-gutter)) !important;");
    expect(section).toContain(".detail-template__conversion { padding-inline: var(--hn-gutter) !important; }");
  });

  it("thẻ dính nằm dưới đầu trang và thẻ sản phẩm của form yêu cầu không dính", () => {
    expect(section).toContain(".order-summary { top: calc(var(--hn-header-h) + 16px); }");
    expect(section).toContain(".quote-screen .quote-context { position: static; }");
  });

  it("tấm lọc, kết quả tìm kiếm và mã giảm giá có bố cục riêng cho máy bảng", () => {
    expect(section).toContain(".zaui-sheet-content:has(> .filter-sheet__content)");
    expect(section).toContain("grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px;");
    expect(section).toContain(".order-summary .cart-vouchers ul { flex-wrap: wrap; overflow: visible; }");
  });
});
