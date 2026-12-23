import { describe, expect, it } from "vitest";

import { buildVoucherOffers, getVoucherSaving, type VoucherCheck } from "@/order/voucher-offers";
import type { PromotionDto, VoucherQuoteDto } from "@/types/public-api";

const promotion = (code: string, badge: string): PromotionDto => ({ id: code, title: `Mã ${code}`, subtitle: null, badge, starts_at: null, ends_at: null, voucher_code: code, link: null, tone: "primary" });
const quote = (code: string, discount: number, shipping_discount = 0): VoucherQuoteDto => ({ code, title: code, discount, shipping_discount, min_subtotal: null, ends_at: null });

describe("voucher offers", () => {
  it("puts the biggest real saving first and keeps the refusal reason of the rest", () => {
    const checks = new Map<string, VoucherCheck>([
      ["SHIP", { quote: quote("SHIP", 0, 30_000) }],
      ["LON", { reason: "Áp dụng cho đơn từ 5.000.000 ₫ (tạm tính)." }],
      ["NAM", { quote: quote("NAM", 64_000) }],
    ]);
    const { usable, blocked } = buildVoucherOffers([promotion("NAM", "-5%"), promotion("SHIP", "Freeship"), promotion("LON", "-300K")], checks);
    expect(usable.map((offer) => [offer.code, offer.badge])).toEqual([["NAM", "-5%"], ["SHIP", "Ship"]]);
    expect(blocked).toMatchObject([{ code: "LON", reason: "Áp dụng cho đơn từ 5.000.000 ₫ (tạm tính)." }]);
  });
  it("counts waived shipping and still lists a typed code that is not a public promotion", () => {
    expect(getVoucherSaving(quote("A", 10_000, 30_000))).toBe(40_000);
    expect(buildVoucherOffers([], new Map([["RIENG", { quote: quote("RIENG", 5_000) }]])).usable[0]).toMatchObject({ code: "RIENG", badge: "Mã" });
  });
});
