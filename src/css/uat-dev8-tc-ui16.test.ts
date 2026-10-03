import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const shell = readFileSync(new URL("../components/app-shell.tsx", import.meta.url), "utf8");
const quote = readFileSync(new URL("../pages/quote-request.tsx", import.meta.url), "utf8");
const routes = readFileSync(new URL("../routes.ts", import.meta.url), "utf8");

describe("UAT_Dev_v8 TC_UI_16 header quote action", () => {
  it("opens the quote form directly from the plane action", () => {
    expect(shell).toMatch(/aria-label="Chọn sản phẩm để gửi yêu cầu tư vấn"[\s\S]*?navigate\("\/quote\?source=contact", \{ animate: false \}\)/);
    expect(shell).not.toMatch(/aria-label="Chọn sản phẩm để gửi yêu cầu tư vấn"[\s\S]*?navigate\("\/selection"/);
  });

  it("keeps the contact tab active on the direct quote route and renders an empty-product prompt", () => {
    expect(routes).toContain('pathname.startsWith("/contact") || pathname.startsWith("/quote")');
    expect(quote).toContain("Chọn sản phẩm để gửi cùng yêu cầu của bạn.");
    expect(quote).toContain("Gửi yêu cầu đặt hàng");
    expect(quote).toContain('disabled={submitting}');
    expect(quote).toContain("Vui lòng nhập họ và tên.");
  });
});
