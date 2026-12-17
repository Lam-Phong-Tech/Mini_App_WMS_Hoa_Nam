import { describe, expect, it } from "vitest";
import { addOrderLine, createPreviewOrder, DEMO_DELIVERY_FEE, getDemoUnitPrice, getOrderTotals, MAX_ORDER_LINES, MAX_ORDER_QUANTITY, orderPreviewAllowed, PreviewShipping, updateOrderQuantity, validatePreviewShipping } from "@/order-preview/order-model";
import { ProductCardDto } from "@/types/public-api";

const product: ProductCardDto = {
  product_id: "preview-test-product", slug: "preview-test-drill", name: "Sản phẩm kiểm thử", primary_code: "DCZC02-26", model: null,
  brand: { code: "TEST", display_name: "Test" }, domain: "POWER_TOOLS", category: { code: "TEST", display_name: "Test", domain: "POWER_TOOLS", path: [], sort_order: 1 }, availability: "IN_STOCK", updated_at: "",
};
const shipping: PreviewShipping = { fullName: "Người kiểm thử", phone: "0901234567", delivery: "delivery", address: "Địa chỉ minh họa 123, phường thử nghiệm, Hà Nội", note: "Không giao hàng thật" };

describe("DEV-only order model", () => {
  it("requires an explicit flag and rejects UAT and Production even with the flag", () => {
    expect(orderPreviewAllowed("DEV", "true")).toBe(true);
    expect(orderPreviewAllowed("DEV", undefined)).toBe(false);
    expect(orderPreviewAllowed("DEV", "false")).toBe(false);
    expect(orderPreviewAllowed("UAT", "true")).toBe(false);
    expect(orderPreviewAllowed("PRODUCTION", "true")).toBe(false);
  });
  it("keeps illustrative prices independent from unapproved backend price fields", () => {
    expect(getDemoUnitPrice(product)).toBe(2490000);
    expect(getDemoUnitPrice({ ...product, primary_code: "UNKNOWN", model: "UNKNOWN", price: 1 } as ProductCardDto)).toBe(890000);
  });
  it("adds and merges identical products but keeps variants separate", () => {
    let lines = addOrderLine([], product, 2);
    lines = addOrderLine(lines, product, 3);
    expect(lines).toHaveLength(1);
    expect(lines[0].quantity).toBe(5);
    lines = addOrderLine(lines, product, 1, "variant-2", "Phiên bản 2");
    expect(lines).toHaveLength(2);
    expect(lines[1].variantName).toBe("Phiên bản 2");
  });
  it("rejects non-integers, empty, negative, infinite and excessive quantities", () => {
    const lines = addOrderLine([], product);
    for (const quantity of [0, -1, 1.5, NaN, Infinity, 100]) {
      expect(updateOrderQuantity(lines, lines[0].key, quantity)).toBe(lines);
      expect(addOrderLine(lines, product, quantity)).toBe(lines);
    }
    expect(addOrderLine(addOrderLine([], product, 98), product, 2)[0].quantity).toBe(MAX_ORDER_QUANTITY);
  });
  it("limits cart lines without silently replacing existing products", () => {
    let lines = addOrderLine([], product);
    for (let i = 1; i < MAX_ORDER_LINES; i++) lines = addOrderLine(lines, { ...product, product_id: `product-${i}` });
    expect(addOrderLine(lines, { ...product, product_id: "overflow" })).toBe(lines);
    expect(addOrderLine(lines, product)[0].quantity).toBe(2);
  });
  it("recalculates exact VND totals for quantity changes and delivery/pickup", () => {
    const lines = addOrderLine([], product, 3);
    expect(getOrderTotals(lines, "delivery")).toEqual({ subtotal: 7470000, deliveryFee: DEMO_DELIVERY_FEE, total: 7500000 });
    expect(getOrderTotals(lines, "pickup").total).toBe(7470000);
    expect(getOrderTotals([], "delivery").total).toBe(0);
  });
  it("requires a recipient, valid mobile number and full delivery address", () => {
    expect(validatePreviewShipping(shipping)).toEqual({});
    expect(validatePreviewShipping({ ...shipping, fullName: " ", phone: "123", address: "" })).toHaveProperty("fullName");
    expect(validatePreviewShipping({ ...shipping, phone: "123" })).toHaveProperty("phone");
    expect(validatePreviewShipping({ ...shipping, address: "" })).toHaveProperty("address");
    expect(validatePreviewShipping({ ...shipping, phone: "+84901234567" })).toEqual({});
    expect(validatePreviewShipping({ ...shipping, note: "x".repeat(1001) })).toHaveProperty("note");
  });
  it("does not require or retain an address for pickup", () => {
    expect(validatePreviewShipping({ ...shipping, delivery: "pickup", address: "" })).toEqual({});
    const result = createPreviewOrder(addOrderLine([], product), { ...shipping, delivery: "pickup" }, "DEMO-PICKUP", "2026-12-16T00:00:00Z");
    expect(result?.shipping.address).toBe("");
    expect(result?.deliveryFee).toBe(0);
  });
  it("refuses empty or invalid confirmations and snapshots a clearly simulated order", () => {
    const lines = addOrderLine([], product, 2);
    expect(createPreviewOrder([], shipping, "DEMO-X", "")).toBeNull();
    expect(createPreviewOrder(lines, { ...shipping, phone: "" }, "DEMO-X", "")).toBeNull();
    expect(createPreviewOrder(lines, shipping, "REAL-ID", "")).toBeNull();
    expect(createPreviewOrder([{ ...lines[0], unitPrice: -1 }], shipping, "DEMO-X", "")).toBeNull();
    const result = createPreviewOrder(lines, shipping, "DEMO-X", "2026-12-16T00:00:00Z");
    expect(result).toMatchObject({ simulation: true, id: "DEMO-X", subtotal: 4980000, deliveryFee: 30000, total: 5010000 });
    lines[0].quantity = 99;
    expect(result?.lines[0].quantity).toBe(2);
    expect(result?.shipping).not.toBe(shipping);
  });
});
