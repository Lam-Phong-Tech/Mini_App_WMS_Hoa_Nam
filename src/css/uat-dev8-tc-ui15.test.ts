import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const selection = readFileSync(new URL("../pages/product-selection.tsx", import.meta.url), "utf8");
const quote = readFileSync(new URL("../pages/quote-request.tsx", import.meta.url), "utf8");
const style = readFileSync(new URL("./uat-dev8-tc-ui15.scss", import.meta.url), "utf8");
const floatingSummary = readFileSync(new URL("./uat-dev8-request-summary.scss", import.meta.url), "utf8");

describe("UAT_Dev_v8 TC_UI_15 multi-product request", () => {
  it("uses the approved selection heading, saved control, and persistent request summary", () => {
    expect(selection).toContain("Yêu cầu nhiều sản phẩm");
    expect(selection).toContain('UiIcon name="heart"');
    expect(selection).toContain("Tiếp tục với {selectedItems.length} sản phẩm");
    expect(style).toMatch(/\.selection-summary\s*\{[\s\S]*?position: static;/);
    expect(floatingSummary).toMatch(/\.hn-page--selection \.selection-summary\s*\{[\s\S]*?position: static;/);
    expect(floatingSummary).toMatch(/\.hn-page--selection \.selection-list\s*\{[\s\S]*?overflow-y: auto;/);
  });

  it("keeps the quote form contract while rendering the reference privacy disclosure", () => {
    expect(quote).toContain("quote-privacy-notice");
    expect(quote).toContain("Xem cách sử dụng thông tin");
    expect(quote).not.toContain("Phiên bản chính sách");
    expect(quote).toContain("Chỉnh sửa danh sách sản phẩm");
    expect(quote).toContain("quote-form__selected-summary");
    expect(quote).toContain('UiIcon name="send"');
    expect(quote).toContain("<FieldCount value={form.note} max={INPUT_LIMITS.note} />");
    expect(quote).toContain("Nhu cầu sử dụng hoặc nội dung bạn muốn được tư vấn");
  });
});
