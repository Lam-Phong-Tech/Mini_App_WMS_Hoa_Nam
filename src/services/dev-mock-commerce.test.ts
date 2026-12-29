import { describe, expect, it } from "vitest";

import { DEV_PROVINCES, DEV_WARDS } from "@/services/dev-locations";
import { DEV_DEMO_LOOKUPS, DEV_ZALO_PHONE_TOKEN_PREFIX, DEV_ZALO_PROFILE, DevCommerceServer, maskName, maskPhone, memoryStorage } from "@/services/dev-mock-commerce";
import { devFulfillmentOptions, getDevPreviewProductDetails } from "@/services/public-api";
import { PublicOrderInput } from "@/types/public-api";

const SKU = "00000000-0000-4000-8000-000000000001"; // DCPL2045, 1.290.000đ

const setup = () => {
  let now = new Date("2026-12-17T08:00:00.000Z");
  const clock = { advance: (minutes: number) => { now = new Date(now.getTime() + minutes * 60_000); } };
  const server = new DevCommerceServer({
    products: getDevPreviewProductDetails(),
    options: () => devFulfillmentOptions("2026-12-17"),
    quotePrivacyVersion: "DEV-1",
    provinces: DEV_PROVINCES,
    wards: DEV_WARDS,
    storage: memoryStorage(),
    now: () => now,
  });
  return { server, clock };
};

const order = (overrides: Partial<PublicOrderInput> = {}): PublicOrderInput => ({
  items: [{ product_id: SKU, quantity: 2 }],
  full_name: "Nguyễn Văn An",
  phone: "0912345678",
  fulfillment_method: "DELIVERY",
  pickup_point_id: null,
  address: "12 Lê Lợi, Phường Bến Thành, Thành phố Hồ Chí Minh",
  province_code: "79",
  province_name: "Thành phố Hồ Chí Minh",
  district_name: null,
  ward_name: "Phường Bến Thành",
  requested_date: "2026-12-18",
  time_slot: "08-12",
  note: null,
  consent: true,
  privacy_version: "DEV-1",
  ...overrides,
});

describe("DEV commerce mock", () => {
  it("masks personal data in lookups", () => {
    expect(maskName("Nguyễn Văn An")).toBe("N. V. An");
    expect(maskPhone("0912345678")).toBe("0912***678");
  });

  it("finds an order only with the matching phone and moves it through the business statuses", () => {
    const { server, clock } = setup();
    const created = server.createOrder(order(), "key-aaaaaaaaaaaaaaaa");
    expect(created.success).toBe(true);
    const code = created.success ? created.data.code : "";
    expect(server.lookupOrder({ code, phone: "0999999999" }).error_code).toBe("ORDER_NOT_FOUND");
    const found = server.lookupOrder({ code: code.toLowerCase(), phone: "+84912345678" });
    expect(found.success && found.data).toMatchObject({ status: "NEW", recipient_name: "N. V. An", recipient_phone: "0912***678", address: "***, Phường Bến Thành, Thành phố Hồ Chí Minh", can_cancel: true, payment_method: "COD" });
    clock.advance(11);
    const later = server.lookupOrder({ code, phone: "0912345678" });
    expect(later.success && later.data.history.map((event) => event.status)).toEqual(["NEW", "CONFIRMED", "PREPARING", "SHIPPING"]);
    expect(later.success && later.data.can_cancel).toBe(false);
  });

  it("uses READY instead of SHIPPING for store pickup", () => {
    const { server, clock } = setup();
    const pickup = devFulfillmentOptions("2026-12-17").pickup_points[0];
    const created = server.createOrder(order({ fulfillment_method: "PICKUP", pickup_point_id: pickup.id, address: null, province_code: null, province_name: null, ward_name: null }), "key-bbbbbbbbbbbbbbbb");
    clock.advance(10);
    const found = created.success ? server.lookupOrder({ code: created.data.code, phone: "0912345678" }) : null;
    expect(found?.success && found.data.status).toBe("READY");
    expect(found?.success && found.data.payment_method).toBe("AT_STORE");
  });

  it("cancels early orders idempotently and refuses late ones", () => {
    const { server, clock } = setup();
    const created = server.createOrder(order(), "key-cccccccccccccccc");
    const code = created.success ? created.data.code : "";
    const input = { phone: "0912345678", reason_code: "CHANGED_MIND" as const };
    const cancelled = server.cancelOrder(code, input, "cancel-key-00000001");
    expect(cancelled.success && cancelled.data).toMatchObject({ status: "CANCELLED", can_cancel: false, cancel_reason: "Không còn nhu cầu" });
    expect(server.cancelOrder(code, input, "cancel-key-00000001").meta.idempotent_replay).toBe(true);
    clock.advance(30);
    const stillCancelled = server.lookupOrder({ code, phone: "0912345678" });
    expect(stillCancelled.success && stillCancelled.data.status).toBe("CANCELLED");

    const late = server.createOrder(order(), "key-dddddddddddddddd");
    clock.advance(6);
    expect(late.success && server.cancelOrder(late.data.code, input, "cancel-key-00000002").error_code).toBe("ORDER_NOT_CANCELLABLE");
  });

  it("still accepts an order of fifty million, marked for a payment call", () => {
    const { server } = setup();
    // 48 × 1.290.000 = 61.920.000 ₫, hết số còn trong kho mẫu.
    const big = server.createOrder(order({ items: [{ product_id: SKU, quantity: 48 }] }), "key-big-aaaaaaaaaaaaa");
    expect(big.success && big.data).toMatchObject({ subtotal: 61_920_000, payment_to_confirm: true, status: "NEW" });
    const small = server.createOrder(order(), "key-big-bbbbbbbbbbbbb");
    expect(small.success && small.data.payment_to_confirm).toBe(false);
    const tooMany = server.createOrder(order({ items: Array.from({ length: 51 }, () => ({ product_id: SKU, quantity: 1 })) }), "key-big-ccccccccccccc");
    expect(tooMany.errors?.items).toEqual(["Đơn có từ 1 đến 50 dòng sản phẩm."]);
  });

  it("rate-limits repeated failed lookups", () => {
    const { server } = setup();
    for (let index = 0; index < 5; index += 1) server.lookupOrder({ code: "PV-NONE-0001", phone: "0912345678" });
    const limited = server.lookupOrder({ code: "PV-NONE-0001", phone: "0912345678" });
    expect(limited.error_code).toBe("RATE_LIMITED");
    expect(limited.meta.retry_after_seconds).toBeGreaterThan(0);
  });

  it("validates province codes and seeds demo orders for lookup", () => {
    const { server } = setup();
    const invalid = server.createOrder(order({ province_code: "HN" }), "key-eeeeeeeeeeeeeeee");
    expect(invalid.errors?.province_code).toBeTruthy();
    const demo = DEV_DEMO_LOOKUPS[0];
    expect(server.lookupOrder({ code: demo.code, phone: demo.phone }).success).toBe(true);
    expect(server.getProvinces().data).toHaveLength(34);
    expect(server.getWards("79").data?.length).toBeGreaterThan(0);
    expect(server.getWards("XX").error_code).toBe("RESOURCE_NOT_FOUND");
  });

  it("accepts quote/preorder requests with P3 rules", () => {
    const { server } = setup();
    const input = { items: [{ product_id: SKU, variant_id: null, quantity: null }], full_name: "An", phone: "0912345678", note: "[ĐẶT TRƯỚC: DCMY125]", consent: true as const, privacy_version: "DEV-1" };
    const first = server.createQuoteRequest(input, "quote-key-0000001");
    expect(first.success && first.data.status).toBe("RECEIVED");
    expect(server.createQuoteRequest(input, "quote-key-0000001").meta.idempotent_replay).toBe(true);
    expect(server.createQuoteRequest({ ...input, note: "khác" }, "quote-key-0000001").error_code).toBe("IDEMPOTENCY_CONFLICT");
    expect(server.createQuoteRequest({ ...input, privacy_version: "OLD" }, "quote-key-0000002").error_code).toBe("PRIVACY_VERSION_MISMATCH");
  });

  it("P8 resolves a Zalo phone token once and rejects anything else", () => {
    const { server } = setup();
    const token = `${DEV_ZALO_PHONE_TOKEN_PREFIX}1`;
    expect(server.resolveZaloPhone(token)).toMatchObject({ success: true, data: { phone: DEV_ZALO_PROFILE.phone } });
    expect(server.resolveZaloPhone(token)).toMatchObject({ success: false, error_code: "ZALO_TOKEN_INVALID" });
    expect(server.resolveZaloPhone("forged")).toMatchObject({ success: false, error_code: "ZALO_TOKEN_INVALID" });
  });

  describe("Đợt 3 pricing (P10/P11, tiers, voucher on P2)", () => {
    const SCREWDRIVER_SET = "00000000-0000-4000-8000-000000000010"; // D020501, 190.000đ, 20/thùng

    it("charges the carton tier price from one carton", () => {
      const { server } = setup();
      const created = server.createOrder(order({ items: [{ product_id: SCREWDRIVER_SET, quantity: 20 }] }), "key-tier-aaaaaaaaaaaa");
      expect(created.success && created.data).toMatchObject({ subtotal: 3_686_000, shipping_fee: 0, total: 3_686_000 });
      const small = server.createOrder(order({ items: [{ product_id: SCREWDRIVER_SET, quantity: 19 }] }), "key-tier-bbbbbbbbbbbb");
      expect(small.success && small.data.subtotal).toBe(3_610_000);
    });

    it("prices vouchers with the same rules as the order", () => {
      const { server } = setup();
      const items = [{ product_id: SKU, quantity: 1 }];
      expect(server.quoteVoucher({ code: "hoanam5", items, fulfillment_method: "DELIVERY" })).toMatchObject({ success: true, data: { code: "HOANAM5", discount: 64_000, shipping_discount: 0 } });
      expect(server.quoteVoucher({ code: "FREESHIP", items, fulfillment_method: "DELIVERY" })).toMatchObject({ success: true, data: { discount: 0, shipping_discount: 30_000 } });
      expect(server.quoteVoucher({ code: "FREESHIP", items, fulfillment_method: "PICKUP" }).error_code).toBe("VOUCHER_NOT_APPLICABLE");
      expect(server.quoteVoucher({ code: "HOANAM5", items: [{ product_id: SCREWDRIVER_SET, quantity: 1 }], fulfillment_method: "DELIVERY" }).error_code).toBe("VOUCHER_NOT_APPLICABLE");
      expect(server.quoteVoucher({ code: "THANG8", items, fulfillment_method: "DELIVERY" }).error_code).toBe("VOUCHER_INVALID");
      expect(server.quoteVoucher({ code: "NOPE", items, fulfillment_method: "DELIVERY" }).error_code).toBe("VOUCHER_INVALID");
    });

    it("applies the voucher on P2 and refuses one that no longer fits", () => {
      const { server } = setup();
      const created = server.createOrder(order({ items: [{ product_id: SKU, quantity: 1 }], voucher_code: "HOANAM5" }), "key-vou-aaaaaaaaaaaaa");
      expect(created.success && created.data).toMatchObject({ subtotal: 1_290_000, discount: 64_000, shipping_fee: 30_000, total: 1_256_000, voucher_code: "HOANAM5" });
      const shipping = server.createOrder(order({ items: [{ product_id: SKU, quantity: 1 }], voucher_code: "FREESHIP" }), "key-vou-bbbbbbbbbbbbb");
      expect(shipping.success && shipping.data).toMatchObject({ shipping_fee: 0, total: 1_290_000 });
      const refused = server.createOrder(order({ items: [{ product_id: SCREWDRIVER_SET, quantity: 1 }], voucher_code: "HOANAM5" }), "key-vou-ccccccccccccc");
      expect(refused).toMatchObject({ success: false, error_code: "VOUCHER_NOT_APPLICABLE" });
      // Nói số tiền còn thiếu thay vì mức tối thiểu: khách khỏi phải tự trừ.
      expect(refused.errors?.voucher_code?.[0]).toBe("Mua thêm 810.000 ₫ để dùng mã này.");
    });

    it("lists only running promotions, with their real end date", () => {
      const { server } = setup();
      const response = server.getPromotions();
      expect(response.success && response.data.map((promotion) => promotion.voucher_code)).toEqual(["HOANAM5", null, "FREESHIP"]);
      expect(response.success && response.data.every((promotion) => !promotion.ends_at || Date.parse(promotion.ends_at) > Date.parse("2026-12-17T08:00:00.000Z"))).toBe(true);
    });
  });
});
