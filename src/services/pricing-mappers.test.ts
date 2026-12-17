import { describe, expect, it } from "vitest";

import { mapBackendOrderAccepted, mapBackendPromotions, mapBackendVoucherQuote, toListPrice, toPriceTiers } from "./backend-public-mappers";

describe("proposed pricing mappers (list price, tiers, P10, P11)", () => {
  it("keeps a list price only when it is above the price", () => {
    expect(toListPrice(1_490_000, 1_290_000)).toBe(1_490_000);
    expect(toListPrice(1_290_000, 1_290_000)).toBeNull();
    expect(toListPrice(1_490_000, null)).toBeNull();
    expect(toListPrice("1490000", 1_290_000)).toBeNull();
  });

  it("keeps only real, sorted price breaks", () => {
    expect(toPriceTiers([
      { min_quantity: 100, unit_price: 178_600 },
      { min_quantity: 20, unit_price: 184_300 },
      { min_quantity: 1, unit_price: 100 },
      { min_quantity: 50, unit_price: 200_000 },
      { min_quantity: 200, unit_price: 180_000 },
      { min_quantity: 20.5, unit_price: 1 },
      "x",
    ], 190_000)).toEqual([{ min_quantity: 20, unit_price: 184_300 }, { min_quantity: 100, unit_price: 178_600 }]);
    expect(toPriceTiers([{ min_quantity: 20, unit_price: 1 }], null)).toEqual([]);
  });

  it("drops promotions that ended or have not started, and unsafe codes", () => {
    const now = new Date("2026-12-17T08:00:00Z");
    const result = mapBackendPromotions([
      { id: 1, title: "Giảm 5%", voucher_code: "HOANAM5", ends_at: "2026-12-31T16:59:59Z", tone: "warm", link: { domain: "HAND_TOOLS" } },
      { id: 2, title: "Đã hết", ends_at: "2026-12-01T00:00:00Z" },
      { id: 3, title: "Sắp có", starts_at: "2027-01-01T00:00:00Z" },
      { id: 4, title: "Mã lạ", voucher_code: "<b>x</b>", tone: "neon" },
      { id: 1, title: "Trùng" },
      { title: "Thiếu id" },
    ], now);
    expect(result?.map((promotion) => promotion.id)).toEqual(["1", "4"]);
    expect(result?.[0]).toMatchObject({ voucher_code: "HOANAM5", tone: "warm", link: { domain: "HAND_TOOLS" } });
    expect(result?.[1]).toMatchObject({ voucher_code: null, tone: "primary", link: null });
    expect(mapBackendPromotions({})).toBeNull();
  });

  it("maps a voucher quote and the discount on P2", () => {
    expect(mapBackendVoucherQuote({ code: "HOANAM5", title: "Giảm 5%", discount: 64_000, shipping_discount: 0 })).toMatchObject({ discount: 64_000, shipping_discount: 0, min_subtotal: null });
    expect(mapBackendVoucherQuote({ code: "X", title: "Không giảm", discount: 0 })).toBeNull();
    expect(mapBackendVoucherQuote({ code: "X", title: "Âm", discount: -5 })).toBeNull();
    const accepted = { order_id: "o", code: "PV-1", status: "NEW", fulfillment_method: "DELIVERY", requested_date: "2026-12-18", subtotal: 1_290_000, shipping_fee: 30_000, discount: 64_000, voucher_code: "HOANAM5", total: 1_256_000 };
    expect(mapBackendOrderAccepted(accepted)).toMatchObject({ discount: 64_000, voucher_code: "HOANAM5" });
    expect(mapBackendOrderAccepted({ ...accepted, discount: 9_999_999 })).not.toHaveProperty("discount");
  });
});
