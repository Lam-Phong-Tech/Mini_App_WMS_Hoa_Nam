import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const selection = readFileSync(new URL("./product-selection.tsx", import.meta.url), "utf8");

describe("persistent request summary", () => {
  it("renders the request summary panel even before a product is selected", () => {
    expect(selection).toContain('className={`selection-summary${selectedItems.length ? "" : " selection-summary--empty"}`}');
    expect(selection).not.toContain('{selectedItems.length ? <section className="selection-summary"');
  });

  it("shows the empty instruction and keeps Continue unavailable until selection", () => {
    expect(selection).toContain("Chọn ít nhất một sản phẩm từ danh sách.");
    expect(selection).toContain('disabled={!selectedItems.length}');
    expect(selection).toContain('Tiếp tục với {selectedItems.length} sản phẩm');
  });

  it("reuses the same panel for the selected-item review list", () => {
    expect(selection).toContain('{selectedItems.length ? <ul>');
    expect(selection).toContain('selectedProductSummaries.map');
  });
});
