import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const support = readFileSync(new URL("../services/floating-support-config.ts", import.meta.url), "utf8");
const hub = readFileSync(new URL("../components/support-hub.tsx", import.meta.url), "utf8");
const selection = readFileSync(new URL("./product-selection.tsx", import.meta.url), "utf8");
const quote = readFileSync(new URL("./quote-request.tsx", import.meta.url), "utf8");

describe("direct contact quote routing exceptions", () => {
  it("opens the contact CTA and floating support directly on the quote form", () => {
    expect(support).toContain('route: "/quote?source=contact"');
    // Nút "Gửi yêu cầu" của trang Hỗ trợ / Liên hệ mở đúng kênh này, không có đường dẫn riêng.
    expect(hub).toContain("getFloatingSupportActions(config, false)");
    expect(hub).toContain('channel("request")');
  });

  it("starts a direct contact request with no residual product selection", () => {
    expect(quote).toContain('get("source") === "contact"');
    // Chỉ lần mở đầu tiên mới bắt đầu trống: từ trang chọn sản phẩm quay lại thì giữ những gì vừa chọn.
    expect(quote).toContain("const startsClean = isDirectContactQuote && cleanVisit !== location.key;");
    expect(quote).toContain("const quoteItems = startsClean ? [] : selectedItems;");
  });

  it("continues from product selection to the form and returns to review", () => {
    expect(selection).toContain('navigate("/quote", { animate: false })');
    expect(quote).toContain('navigate("/selection", { animate: false, state: { toForm: true } })');
    expect(selection).toContain("if (fromForm) goBack();");
  });
});
