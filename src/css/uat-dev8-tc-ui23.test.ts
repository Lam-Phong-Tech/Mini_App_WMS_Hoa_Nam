import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const app = readFileSync(new URL("../app.ts", import.meta.url), "utf8");
const detail = readFileSync(new URL("../pages/product-detail.tsx", import.meta.url), "utf8");
const gallery = readFileSync(new URL("../components/catalogue/product-gallery.tsx", import.meta.url), "utf8");
const style = readFileSync(new URL("./uat-dev8-tc-ui23.scss", import.meta.url), "utf8");

describe("UAT_Dev_v8 TC_UI_23 product image and related actions", () => {
  it("opens the large image as an accessible modal over the current detail page", () => {
    expect(detail).toContain('setGalleryVariantId(variantId ?? "")');
    expect(gallery).toContain('className="product-gallery-modal"');
    expect(gallery).toContain('role="dialog"');
    expect(gallery).toContain('aria-label="Đóng ảnh sản phẩm"');
  });

  it("uses the approved modal surface with a blurred background and icon zoom controls", () => {
    expect(style).toMatch(/\.product-gallery-modal__backdrop\s*\{[\s\S]*?backdrop-filter: blur\(9px\);/);
    expect(style).toMatch(/\.product-gallery-modal \.product-gallery--full\s*\{[\s\S]*?border-radius: 20px;/);
    expect(gallery).toContain('name="zoomOut"');
    expect(gallery).toContain("Vừa màn hình");
  });

  it("removes the legacy separator between related save and compare actions", () => {
    expect(style).toMatch(/\.detail-template__related \.product-card__actions > button \+ button\s*\{\s*border-left: 0;/);
  });

  it("loads TC_UI_23 after the prior UAT visual layers", () => {
    expect(app.indexOf("@/css/uat-dev8-tc-ui23.scss")).toBeGreaterThan(app.indexOf("@/css/uat-dev8-tc-ui21.scss"));
  });
});
