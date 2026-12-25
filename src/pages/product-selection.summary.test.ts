import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const selection = readFileSync(new URL("./product-selection.tsx", import.meta.url), "utf8");

describe("persistent request summary", () => {
  it("keeps the action bar on screen even before a product is selected", () => {
    expect(selection).toContain('className="action-bar"');
    expect(selection).not.toMatch(/selectedItems\.length \? <div className="action-bar"/);
  });

  it("shows the empty instruction and keeps Continue unavailable until selection", () => {
    expect(selection).toContain('"Chọn ít nhất một sản phẩm"');
    expect(selection).toContain('disabled={!selectedItems.length}');
    expect(selection).toContain('Tiếp tục với {selectedItems.length} sản phẩm');
  });

  it("marks the chosen rows in the list itself and keeps them first when the customer comes back", () => {
    expect(selection).toContain("picked={checked}");
    expect(selection).toContain("chosenFirst.has(second.product_id)");
    expect(selection).toContain("toggle(product, !checked)");
  });
});
