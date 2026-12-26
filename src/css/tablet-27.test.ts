import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(process.cwd(), "src/css/order-preview.scss"), "utf8");
const page = (name: string) => readFileSync(new URL(`../pages/${name}.tsx`, import.meta.url), "utf8");

/** Mọi luật nằm trong `@media (min-width: 701px)`, kể cả khi còn thêm điều kiện chiều cao. */
const tablet = [...css.matchAll(/@media \(min-width: 701px\)([^{]*)\{/g)].map((match) => {
  let depth = 1;
  let end = match.index + match[0].length;
  while (depth && end < css.length) { if (css[end] === "{") depth += 1; if (css[end] === "}") depth -= 1; end += 1; }
  return css.slice(match.index, end);
}).join("\n");

describe("Máy tính bảng", () => {
  it("không có khung máy tính riêng: Zalo thật luôn là khung di động ở mọi bề rộng", () => {
    expect(css).not.toContain("hn-desktop-navigation");
    expect(css).not.toMatch(/data-host="browser"/);
  });

  it("lề nội dung là một biến: 12px ở máy rất hẹp, 16px trên điện thoại, 32px trên máy tính bảng", () => {
    expect(css).toMatch(/\.hn-page \{[^}]*--hn-gutter: 16px;/);
    expect(css).toContain("@media (max-width: 359px) { .hn-page { --hn-gutter: 12px; } }");
    expect(css).toContain("@media (min-width: 701px) { .hn-page { --hn-gutter: 32px; } }");
    // Hàng trượt ngang, thanh dính và đầu trang đều tính từ biến này, không đóng cứng 16px.
    expect(css).toContain("scroll-padding-inline: var(--hn-gutter)");
    expect(css).toMatch(/\.order-sticky-bar \{[^}]*var\(--hn-gutter\)/);
    expect(css).toMatch(/\.action-bar \{[^}]*var\(--hn-gutter\)/);
  });

  it("một mốc điện thoại và máy tính bảng: 700px và 701px", () => {
    const widths = [...css.matchAll(/\((?:min|max)-width: (\d+)px\)/g)].map((match) => Number(match[1]));
    // 600 và 1000 chỉ đổi số cột của lưới sản phẩm; 359 là máy rất hẹp.
    expect([...new Set(widths)].sort((a, b) => a - b)).toEqual([359, 600, 700, 701, 1000]);
    expect(css).toContain("--grid-cols: 3;");
    expect(css).toContain("--grid-cols: 4;");
  });

  it("giỏ và chi tiết đơn chia hai cột, tóm tắt dính ngay dưới đầu trang khi màn đủ cao", () => {
    expect(tablet).toMatch(/:is\(\.order-screen--cart, \.order-screen--detail\) \.order-layout \{ grid-template-columns: minmax\(328px, 1fr\) minmax\(270px, 350px\)/);
    expect(css).toMatch(/@media \(min-width: 701px\) and \(min-height: 821px\) \{[^}]*\.order-summary \{ position: sticky; top: calc\(var\(--hn-header-h, 60px\) \+ 16px\)/);
    // Gợi ý thêm đứng ngoài khung hai cột, chiếm trọn hàng ở mọi cỡ máy.
    expect(page("order")).toMatch(/<\/aside>\s*<\/div>[^<]*<CartSuggestions/);
  });

  it("dùng cột thay vì kéo giãn bố cục điện thoại", () => {
    expect(tablet).toMatch(/\.detail-template__layout \{ display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
    expect(tablet).toMatch(/\.pd-stage \{ position: sticky; top: calc\(var\(--hn-header-h, 53px\) \+ 8px\)/);
    expect(tablet).toMatch(/\.order-timeline \{[^}]*grid-auto-flow: column/);
    expect(tablet).toMatch(/\.result-list:not\(\.result-list--virtual\)[^{]*\{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  });

  it("ô nhập đủ 16px: nhỏ hơn thì iPhone tự phóng to màn khi chạm", () => {
    expect(css).toMatch(/select, textarea\) \{ font-size: 16px !important; \}/);
  });
});
