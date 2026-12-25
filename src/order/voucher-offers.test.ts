import { describe, expect, it } from "vitest";

import { buildVoucherOffers, getOfferBadge, getVoucherSaving, isShippingVoucher, isShortBadge, type VoucherCheck } from "@/order/voucher-offers";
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
    expect(usable.map((offer) => [offer.code, offer.badge])).toEqual([["NAM", "−5%"], ["SHIP", "Miễn phí ship"]]);
    expect(blocked).toMatchObject([{ code: "LON", reason: "Áp dụng cho đơn từ 5.000.000 ₫ (tạm tính)." }]);
  });
  it("chưa hỏi được máy chủ thì không ghi là mã không dùng được", () => {
    const { usable, blocked, failed } = buildVoucherOffers([promotion("NAM", "-5%"), promotion("LON", "-300K")], new Map<string, VoucherCheck>([
      ["NAM", { reason: "Chưa kiểm tra được mã.", failed: true }],
      ["LON", { reason: "Áp dụng cho đơn từ 5.000.000 ₫." }],
    ]));
    expect([usable.length, blocked.map((offer) => offer.code), failed]).toEqual([0, ["LON"], true]);
    expect(buildVoucherOffers([], new Map()).failed).toBe(false);
  });
  it("nhận ra mã chỉ miễn phí giao: đơn đã miễn phí giao thì không cần mã, không chặn đặt hàng", () => {
    expect([quote("SHIP", 0, 30_000), quote("NAM", 64_000), quote("CA_HAI", 10_000, 30_000)].map((item) => isShippingVoucher(item))).toEqual([true, false, false]);
    // Chọn mã ở trang chủ, chưa tính thử lần nào: dựa vào lý do máy chủ trả về.
    expect(["Đơn của bạn đã được miễn phí giao hàng.", "Mã này chỉ áp dụng khi giao hàng tận nơi.", "Mua thêm 100.000 ₫ để dùng mã này."].map((reason) => isShippingVoucher(null, reason))).toEqual([true, true, false]);
  });
  it("counts waived shipping and still lists a typed code that is not a public promotion", () => {
    expect(getVoucherSaving(quote("A", 10_000, 30_000))).toBe(40_000);
    expect(buildVoucherOffers([], new Map([["RIENG", { quote: quote("RIENG", 5_000) }]])).usable[0]).toMatchObject({ code: "RIENG", badge: "Mã" });
  });
});

describe("chữ trên cuống vé", () => {
  it("viết một kiểu bằng tiếng Việt, thiếu nhãn thì dùng chữ thay thế", () => {
    expect(["-5%", " Freeship ", "FREE SHIPPING", "Quà tặng"].map((badge) => getOfferBadge(badge, "Mã"))).toEqual(["−5%", "Miễn phí ship", "Miễn phí ship", "Quà tặng"]);
    expect(getOfferBadge(null, "Mã")).toBe("Mã");
    expect(getOfferBadge("  ", "Mã")).toBe("Mã");
  });

  it("chỉ nhãn ngắn mới in cỡ lớn, nhãn chữ in cỡ thường cho vừa cuống", () => {
    expect(["−5%", "−10%", "Mã"].every(isShortBadge)).toBe(true);
    expect(["−300K", "Miễn phí ship"].some(isShortBadge)).toBe(false);
  });
});
