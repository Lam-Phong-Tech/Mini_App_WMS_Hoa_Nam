import { describe, expect, it } from "vitest";

import { orderingBuildAllowed, isOrderingLive } from "@/config/ordering";
import {
  addCartLine, formatPackConversion, getPackConversion, CartLine, getCartCount, getCartUnit, getMaxQuantity, getSellable, getStockLabel, isCartFull, isOverStock, MAX_CART_LINES, MAX_CART_QUANTITY,
  parseStoredCart, refreshCartLines, restoreCartLine, serializeCart, toOrderLines, updateCartQuantity,
} from "@/order/cart-model";
import { describeCartLimit } from "@/components/order-controls";
import { validateOrderDraft } from "@/services/order-service";
import { ProductCardDto, ProductDetailDto, PublicConfigDto, VariantDto } from "@/types/public-api";

const product = (id: string, extra: Partial<ProductCardDto> = {}): ProductCardDto => ({
  product_id: id, slug: id, name: `Sản phẩm ${id}`, primary_code: id.toUpperCase(), brand: { code: "T", display_name: "T" },
  domain: "POWER_TOOLS", category: { code: "C", display_name: "C", domain: "POWER_TOOLS", path: [], sort_order: 1 },
  availability: "IN_STOCK", updated_at: "", price: 100000, unit: "Chiếc", ...extra,
});
const variant = (id: string, extra: Partial<VariantDto> = {}): VariantDto => ({
  variant_id: id, variant_name: `Quy cách ${id}`, availability: "IN_STOCK", ...extra,
} as VariantDto);

describe("cart model", () => {
  it("resolves the SKU from the variant, else the product, and defaults the unit", () => {
    expect(getSellable(product("p1"))).toMatchObject({ skuId: "p1", variantId: null, unit: "Chiếc", unitPrice: 100000 });
    expect(getSellable(product("p1"), variant("v1", { price: 250000, unit: "Thùng" }))).toMatchObject({ skuId: "v1", unit: "Thùng", unitPrice: 250000 });
    expect(getSellable(product("p1", { unit: undefined, price: null }))).toMatchObject({ unit: "Chiếc", unitPrice: null });
  });

  it("adds only IN_STOCK SKUs, merges duplicates and caps quantity", () => {
    expect(addCartLine([], product("p1", { availability: "PREORDER" }))).toEqual([]);
    expect(addCartLine([], product("p1"), 0)).toEqual([]);
    let lines = addCartLine([], product("p1"), 2);
    lines = addCartLine(lines, product("P1"), 3);
    expect(lines).toHaveLength(1);
    expect(lines[0].quantity).toBe(5);
    lines = addCartLine(lines, product("p1"), MAX_CART_QUANTITY);
    expect(lines[0].quantity).toBe(MAX_CART_QUANTITY);
    expect(getCartCount(updateCartQuantity(lines, lines[0].key, 7))).toBe(7);
    expect(toOrderLines(lines)).toEqual([{ product_id: "p1", quantity: MAX_CART_QUANTITY, unit_price: 100000 }]);
  });

  it("refuses products whose stock status the backend did not confirm", () => {
    expect(addCartLine([], product("p1", { availability_confirmed: false }))).toEqual([]);
    expect(addCartLine([], product("p1"), 1, variant("v1", { availability_confirmed: false }))).toEqual([]);
    const lines = addCartLine([], product("p1"));
    expect(refreshCartLines(lines, { items: [product("p1", { availability_confirmed: false })], missing_ids: [] }).lines[0].unavailable).toBe(true);
  });

  it("refuses a new line once the cart holds the maximum", () => {
    let lines: CartLine[] = [];
    for (let index = 0; index < MAX_CART_LINES; index += 1) lines = addCartLine(lines, product(`p${index}`));
    expect(isCartFull(lines, "new")).toBe(true);
    expect(isCartFull(lines, "p0")).toBe(false);
    expect(addCartLine(lines, product("new"))).toHaveLength(MAX_CART_LINES);
  });

  it("round-trips storage and drops corrupted entries", () => {
    const lines = addCartLine(addCartLine([], product("p1"), 2), product("p2"), 1, variant("v2", { price: null }));
    expect(parseStoredCart(serializeCart(lines))).toEqual(lines);
    expect(parseStoredCart("{oops")).toEqual([]);
    expect(parseStoredCart(JSON.stringify({ version: 2, lines }))).toEqual([]);
    const junk = JSON.stringify({ version: 1, lines: [{ ...lines[0], quantity: -1 }, { ...lines[1], unitPrice: "1" }, lines[0], lines[0]] });
    expect(parseStoredCart(junk)).toEqual([lines[0]]);
    expect(serializeCart(lines)).not.toMatch(/phone|full_name|address/);
  });

  it("refreshes price and availability from the public lookup", () => {
    const lines = addCartLine(addCartLine(addCartLine([], product("p1")), product("p2")), product("p3"));
    const result = refreshCartLines(lines, {
      items: [product("p1", { price: 120000 }), product("p2", { availability: "PREORDER" })],
      missing_ids: ["P3"],
    });
    expect(result.priceChanged).toEqual(["p1"]);
    expect(result.priceBefore).toEqual({ p1: 100000 });
    expect(result.lines.map((line) => [line.unitPrice, Boolean(line.unavailable)])).toEqual([[120000, false], [100000, true], [100000, true]]);
  });
});

describe("cart lines with a variant", () => {
  const line = addCartLine([], product("p1"), 2, variant("v1", { price: 100000 }));
  const lookup = { items: [product("p1")], missing_ids: [] };
  const detail = (variants: VariantDto[]) => [{ ...product("p1"), variants } as unknown as ProductDetailDto];

  it("takes the new price and stock of its own variant", () => {
    const dearer = refreshCartLines(line, lookup, detail([variant("v1", { price: 130000 })]));
    expect(dearer.lines[0]).toMatchObject({ unitPrice: 130000, unavailable: false });
    expect(dearer.priceBefore).toEqual({ v1: 100000 });
    const out = refreshCartLines(line, lookup, detail([variant("v1", { price: 100000, availability: "PREORDER" })])).lines[0];
    expect([out.unavailable, out.product.availability]).toEqual([true, "PREORDER"]);
  });
  it("stops a variant that is gone, and keeps the line when the detail could not be read", () => {
    expect(refreshCartLines(line, lookup, detail([variant("v2")])).lines[0].unavailable).toBe(true);
    expect(refreshCartLines(line, lookup).lines[0]).toMatchObject({ unitPrice: 100000, unavailable: undefined });
    expect(refreshCartLines(line, { items: [product("p1", { availability: "PREORDER" })], missing_ids: [] }).lines[0].unavailable).toBe(true);
  });
});

describe("carton conversion (orders in pieces, warehouse ships cartons)", () => {
  it("splits pieces into full cartons and loose pieces", () => {
    expect(getPackConversion(52, 24)).toEqual({ packs: 2, loose: 4, packSize: 24 });
    expect(formatPackConversion(52, 24, "Chiếc")).toBe("2\u00a0thùng và 4\u00a0chiếc\u00a0lẻ");
    expect(formatPackConversion(48, 24, "Chiếc")).toBe("2\u00a0thùng");
    expect(formatPackConversion(5, 24, "Chiếc")).toBeNull();
  });
  it("shows nothing when the pack size is unknown or invalid", () => {
    expect(formatPackConversion(10, null, "Chiếc")).toBeNull();
    expect(formatPackConversion(10, 1, "Chiếc")).toBeNull();
  });
  it("keeps the order quantity in pieces and carries the pack size through storage and refresh", () => {
    const lines = addCartLine([], product("p1", { pack_size: 24 }), 52);
    expect(toOrderLines(lines)).toEqual([{ product_id: "p1", quantity: 52, unit_price: 100000 }]);
    expect(parseStoredCart(serializeCart(lines))[0].packSize).toBe(24);
    expect(parseStoredCart(serializeCart([{ ...lines[0], packSize: 0 }]))[0].packSize).toBeNull();
    expect(refreshCartLines(lines, { items: [product("p1", { pack_size: 12 })], missing_ids: [] }).lines[0].packSize).toBe(12);
  });
});

describe("ordering switches", () => {
  const config = (orders: boolean | undefined) => ({ feature_flags: orders === undefined ? {} : { orders } }) as unknown as PublicConfigDto;
  it("allows the preview flag only in DEV and the orders flag anywhere", () => {
    expect(orderingBuildAllowed("DEV", undefined, "true")).toBe(true);
    expect(orderingBuildAllowed("PROD", undefined, "true")).toBe(false);
    expect(orderingBuildAllowed("PROD", "true", undefined)).toBe(true);
    expect(orderingBuildAllowed("DEV", "false", "false")).toBe(false);
  });
  it("needs the runtime flag from public config", () => {
    expect(isOrderingLive(config(true), true)).toBe(true);
    expect(isOrderingLive(config(false), true)).toBe(false);
    expect(isOrderingLive(config(undefined), true)).toBe(false);
    expect(isOrderingLive(null, true)).toBe(false);
    expect(isOrderingLive(config(true), false)).toBe(false);
  });
});

describe("free shipping nudge", () => {
  it("counts down to the P1 threshold and stops at free", async () => {
    const { getFreeShippingProgress } = await import("@/order/cart-model");
    expect(getFreeShippingProgress(1_290_000, 2_000_000)).toEqual({ threshold: 2_000_000, remaining: 710_000, ratio: 0.645 });
    expect(getFreeShippingProgress(2_500_000, 2_000_000)).toMatchObject({ remaining: 0, ratio: 1 });
    expect(getFreeShippingProgress(500_000, null)).toBeNull();
    expect(getFreeShippingProgress(500_000, 0)).toBeNull();
  });
});

describe("restoreCartLine (Hoàn tác)", () => {
  const item = (key: string) => ({ key } as unknown as CartLine);
  it("puts a removed line back at its place and never twice", () => {
    const rest = [item("a"), item("c")];
    const restored = restoreCartLine(rest, item("b"), 1);
    expect(restored.map((line) => line.key)).toEqual(["a", "b", "c"]);
    expect(restoreCartLine(restored, item("b"), 0)).toBe(restored);
  });
});

describe("sibling SKUs (each one a catalogue product of its own)", () => {
  const opened = product("a", { price: 1000000, pack_size: 10, availability: "PREORDER" });
  const sibling = variant("b", { is_sibling: true, availability_confirmed: false, price: undefined });
  it("never borrow the price, carton or status of the opened product", () => {
    expect(getSellable(opened, sibling)).toMatchObject({ skuId: "b", unitPrice: null, packSize: null, stock: null, availability: "IN_STOCK", confirmed: false });
    expect(getSellable(opened, variant("a", { price: undefined }))).toMatchObject({ unitPrice: 1000000, availability: "PREORDER" });
  });
  it("follow their own card, and stay as they were while the status is unknown", () => {
    const lines = addCartLine([], product("a"), 2, variant("b", { is_sibling: true, price: 70000 }));
    const detail = [{ ...product("a"), variants: [sibling] } as unknown as ProductDetailDto];
    expect(refreshCartLines(lines, { items: [product("a")], missing_ids: ["b"] }, detail).lines[0]).toBe(lines[0]);
    const own = refreshCartLines(lines, { items: [product("a"), product("b", { price: 80000, stock_quantity: 5 })], missing_ids: [] }, detail).lines[0];
    expect(own).toMatchObject({ key: "b", unitPrice: 80000, stock: 5, unavailable: false, product: { product_id: "b" } });
  });
});

describe("stock of both warehouses", () => {
  const seven = product("p7", { stock_quantity: 7 });

  it("shows the count, falls back to a plain promise, and says preorder when sold out", () => {
    expect(getStockLabel(seven)).toBe("Còn 7\u00a0chiếc");
    expect(getStockLabel(product("p", { stock_quantity: 1250, unit: "Bộ" }))).toBe("Còn 1.250\u00a0bộ");
    expect(getStockLabel(product("p"))).toBe("Sẵn hàng");
    expect(getStockLabel(product("p", { availability: "PREORDER" }))).toBe("Đặt trước");
    expect(getStockLabel(product("p", { availability_confirmed: false }))).toBe("Hỏi tình trạng hàng");
  });

  it("treats the server's cái as chiếc, keeps bộ, and names a mixed cart by products", () => {
    expect(getSellable(product("p", { unit: "cái" })).unit).toBe("Chiếc");
    expect(getSellable(product("p", { unit: "bộ" })).unit).toBe("bộ");
    expect(getCartUnit([{ unit: "Chiếc" }, { unit: "cái" }])).toBe("chiếc");
    expect(getCartUnit([{ unit: "Bộ" }])).toBe("bộ");
    expect(getCartUnit([{ unit: "Bộ" }, { unit: "Chiếc" }])).toBe("sản phẩm");
    expect(getCartUnit([])).toBe("chiếc");
  });

  it("never lets the cart pass the stock, and explains why", () => {
    expect(getMaxQuantity(7)).toBe(7);
    expect(getMaxQuantity(undefined)).toBe(MAX_CART_QUANTITY);
    expect(addCartLine(addCartLine([], seven, 5), seven, 5)[0].quantity).toBe(7);
    expect(describeCartLimit(0, 7, "Chiếc", 7)).toBeNull();
    expect(describeCartLimit(0, 8, "Chiếc", 7)).toBe("Kho chỉ còn 7 chiếc.");
    expect(describeCartLimit(5, 3, "Chiếc", 7)).toBe("Kho còn 7 chiếc, giỏ đang có 5 chiếc, chỉ thêm được tối đa 2 chiếc nữa.");
    expect(describeCartLimit(7, 1, "Chiếc", 7)).toBe("Kho còn 7 chiếc, giỏ của bạn đã có đủ.");
    expect(describeCartLimit(MAX_CART_QUANTITY, 1, "Chiếc", null)).toBe("Giỏ đã đủ 9.999 chiếc cho sản phẩm này.");
  });

  it("keeps the customer's number when stock drops, flags the line and stops the order", () => {
    const lines = addCartLine([], seven, 6);
    const [line] = refreshCartLines(lines, { items: [product("p7", { stock_quantity: 4 })], missing_ids: [] }).lines;
    expect(line).toMatchObject({ quantity: 6, stock: 4, unavailable: false });
    expect(isOverStock(line)).toBe(true);
    const checked = validateOrderDraft({ lines: toOrderLines([line]), full_name: "", phone: "", address: "", note: "", requested_date: "", fulfillment_method: "PICKUP" } as Parameters<typeof validateOrderDraft>[0], { methods: [], time_slots: [], pickup_points: [] } as unknown as Parameters<typeof validateOrderDraft>[1]);
    expect(checked.errors["items.0.quantity"]).toEqual(["Kho chỉ còn 4 chiếc."]);
    expect(parseStoredCart(serializeCart([line]))[0].stock).toBe(4);
  });

  it("refreshes a line of the product's own SKU without reading the detail page", () => {
    const own = variant("p7", { stock_quantity: 7 });
    const lines = addCartLine([], seven, 2, own);
    expect(lines[0]).toMatchObject({ key: "p7", variantId: "p7", stock: 7 });
    expect(refreshCartLines(lines, { items: [product("p7", { stock_quantity: 3, price: 90000 })], missing_ids: [] }).lines[0]).toMatchObject({ stock: 3, unitPrice: 90000, unavailable: false });
  });
});
