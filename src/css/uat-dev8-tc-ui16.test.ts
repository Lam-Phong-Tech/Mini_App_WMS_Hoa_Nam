import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const shell = readFileSync(new URL("../components/app-shell.tsx", import.meta.url), "utf8");
const quote = readFileSync(new URL("../pages/quote-request.tsx", import.meta.url), "utf8");
const routes = readFileSync(new URL("../routes.ts", import.meta.url), "utf8");
const support = readFileSync(new URL("../services/floating-support-config.ts", import.meta.url), "utf8");

describe("UAT_Dev_v8 TC_UI_16 header quote action", () => {
  it("moves the direct quote entry from the header into floating support", () => {
    expect(shell).not.toContain("hn-header-action--quote");
    expect(support).toContain('route: "/quote?source=contact"');
  });

  it("keeps the contact tab active on the direct quote route and renders an empty-product prompt", () => {
    expect(routes).toContain('pathname.startsWith("/contact") || pathname.startsWith("/quote")');
    expect(quote).toContain("Chọn sản phẩm để gửi cùng yêu cầu của bạn.");
    expect(quote).toContain("Gửi yêu cầu đặt hàng");
    expect(quote).toContain('disabled={submitting}');
    expect(quote).toContain("Vui lòng nhập họ và tên.");
  });
});
