import { describe, expect, it } from "vitest";

import { addCartLine, getLineTierSaving, parseStoredCart, serializeCart, updateCartQuantity } from "@/order/cart-model";
import { formatTierThreshold, getDiscountPercent, getNextTier, getTierPrice } from "@/order/pricing";
import { ProductCardDto } from "@/types/public-api";

const tiers = [{ min_quantity: 20, unit_price: 184_300 }, { min_quantity: 100, unit_price: 178_600 }];

const product: ProductCardDto = {
  product_id: "p1", slug: "p1", name: "Bộ đầu vít", model: "D020501", primary_code: "D020501",
  brand: { code: "B", display_name: "B" }, domain: "HAND_TOOLS",
  category: { code: "C", display_name: "C", domain: "HAND_TOOLS", parent_code: null, path: [], sort_order: 1 },
  summary: null, cover_media: null, availability: "IN_STOCK", updated_at: "",
  price: 190_000, unit: "Chiếc", pack_size: 20, list_price: 210_000, price_tiers: tiers,
};

describe("quantity tiers", () => {
  it("picks the best tier reached", () => {
    expect(getTierPrice(190_000, tiers, 19)).toBe(190_000);
    expect(getTierPrice(190_000, tiers, 20)).toBe(184_300);
    expect(getTierPrice(190_000, tiers, 150)).toBe(178_600);
    expect(getTierPrice(null, tiers, 50)).toBeNull();
  });

  it("names the next break and what it takes", () => {
    expect(getNextTier(190_000, tiers, 15)).toMatchObject({ missing: 5, tier: tiers[0] });
    expect(getNextTier(190_000, tiers, 20)).toMatchObject({ missing: 80, tier: tiers[1] });
    expect(getNextTier(190_000, tiers, 100)).toBeNull();
  });

  it("formats carton thresholds and honest percentages", () => {
    expect(formatTierThreshold(tiers[0], "Chiếc", 20)).toBe("Từ 1 thùng (20 chiếc)");
    expect(formatTierThreshold({ min_quantity: 30, unit_price: 1 }, "Chiếc", 20)).toBe("Từ 30 chiếc");
    expect(getDiscountPercent(1_290_000, 1_490_000)).toBe(13);
    expect(getDiscountPercent(100, 100)).toBeNull();
    expect(getDiscountPercent(100, null)).toBeNull();
  });

  it("re-prices cart lines when the quantity crosses a tier, and survives storage", () => {
    let lines = addCartLine([], product, 19);
    expect(lines[0]).toMatchObject({ unitPrice: 190_000, basePrice: 190_000 });
    lines = updateCartQuantity(lines, lines[0].key, 20);
    expect(lines[0].unitPrice).toBe(184_300);
    expect(getLineTierSaving(lines[0])).toBe(114_000);
    lines = addCartLine(lines, product, 80);
    expect(lines[0]).toMatchObject({ quantity: 100, unitPrice: 178_600 });
    expect(parseStoredCart(serializeCart(lines))).toEqual(lines);
  });

  it("keeps carts stored before tiers existed", () => {
    const old = JSON.stringify({ version: 1, lines: [{ skuId: "p1", quantity: 3, unitPrice: 190_000, unit: "Chiếc", variantId: null, variantName: null, product: { product_id: "p1", name: "x", slug: "p1" } }] });
    expect(parseStoredCart(old)[0]).toMatchObject({ unitPrice: 190_000, basePrice: 190_000 });
  });
});
