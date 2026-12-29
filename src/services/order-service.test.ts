import { describe, expect, it, vi } from "vitest";

import { hashOrder, parseOpenOrder } from "@/order/open-order";
import {
  classifyOrderFailure,
  getLineErrors,
  getOrderFingerprint,
  createOrderIdempotencyKeyTracker,
  createOrderSubmission,
  DEFAULT_ORDER_LIMITS,
  estimateOrderTotals,
  generateOrderIdempotencyKey,
  getOrderUnit,
  getPurchaseMode,
  getTimeSlots,
  isPickupOpenOn,
  needsPaymentCall,
  ORDER_IDEMPOTENCY_KEY,
  OrderDraft,
  toOrderPhone,
  validateOrderDraft,
} from "@/services/order-service";
import { createSafeFailure } from "@/services/api-client";
import { DevMockPublicApiAdapter, devFulfillmentOptions, PublicApiAdapter } from "@/services/public-api";
import { ApiEnvelope, PublicOrderAcceptedDto } from "@/types/public-api";
import { PHONE_ERROR } from "@/validation/text-input";

const options = devFulfillmentOptions("2026-12-17");
const pickup = options.pickup_points[0];
const SKU = "00000000-0000-4000-8000-000000000001"; // DCPL2045, 1.290.000đ
const UNPRICED_SKU = "00000000-0000-4000-8000-000000000012"; // D211508, no price

const draft = (overrides: Partial<OrderDraft> = {}): OrderDraft => ({
  lines: [{ product_id: SKU, quantity: 2, unit_price: 1290000 }],
  full_name: "Nguyễn Văn A",
  phone: "0912 345 678",
  fulfillment_method: "DELIVERY",
  address: "25 Lý Thường Kiệt, Hoàn Kiếm, Hà Nội",
  province_code: "01",
  province_name: "Thành phố Hà Nội",
  requested_date: "2026-12-19",
  time_slot: "08-12",
  note: "  Gọi trước khi giao  ",
  consent: true,
  ...overrides,
});

describe("order idempotency key", () => {
  it("only uses characters P2 accepts, never `~`", () => {
    for (let index = 0; index < 2_000; index += 1) {
      const key = generateOrderIdempotencyKey();
      expect(key).toMatch(ORDER_IDEMPOTENCY_KEY);
      expect(key).not.toContain("~");
    }
  });

  it("reuses one key for the same order and issues a new one after forget", () => {
    let sequence = 0;
    const tracker = createOrderIdempotencyKeyTracker(() => `key-${String(++sequence).padStart(16, "0")}`);
    const payload = validateOrderDraft(draft(), options).value!;
    const reordered = { ...payload, items: [...payload.items].reverse() };
    const first = tracker.getAttempt(payload);
    // Cùng khóa thì phải cùng nội dung: xếp lại hàng trong giỏ vẫn gửi đúng bản đã gửi.
    expect(tracker.getAttempt(reordered)).toEqual(first);
    expect(tracker.getAttempt({ ...payload, note: "khác" }).key).not.toBe(first.key);
    tracker.forget(payload);
    expect(tracker.getAttempt(payload).key).not.toBe(first.key);
  });

  it("resends an order left open by a closed app under its old key and item order", () => {
    const payload = validateOrderDraft(draft(), options).value!;
    const sent = { ...payload, items: [{ product_id: "b", quantity: 1 }, { product_id: "a", quantity: 2 }] };
    const stored = { key: generateOrderIdempotencyKey(), hash: hashOrder(getOrderFingerprint(sent)), items: ["b", "a"], sent_at: 1_000 };
    const recall = (fingerprint: string) => {
      const open = parseOpenOrder(JSON.stringify(stored), 2_000);
      return open?.hash === hashOrder(fingerprint) ? open : null;
    };
    const again = createOrderIdempotencyKeyTracker(undefined, recall).getAttempt({ ...sent, items: [...sent.items].reverse() });
    expect(again).toEqual({ key: stored.key, payload: sent });
    expect(createOrderIdempotencyKeyTracker(undefined, recall).getAttempt({ ...sent, note: "khác" }).key).not.toBe(stored.key);
    expect(JSON.stringify(stored)).not.toContain(payload.phone);
    // Quá 24 giờ hoặc hỏng thì bỏ.
    expect(parseOpenOrder(JSON.stringify(stored), 1_000 + 25 * 3_600_000)).toBeNull();
    expect(parseOpenOrder("{hỏng")).toBeNull();
    expect(parseOpenOrder(JSON.stringify({ ...stored, key: "ngắn" }), 2_000)).toBeNull();
  });
});

describe("order draft validation", () => {
  it("builds the exact P2 body for delivery", () => {
    const result = validateOrderDraft(draft(), options);
    expect(result.errors).toEqual({});
    expect(result.value).toEqual({
      items: [{ product_id: SKU, quantity: 2 }],
      full_name: "Nguyễn Văn A",
      phone: "0912345678",
      fulfillment_method: "DELIVERY",
      pickup_point_id: null,
      address: "25 Lý Thường Kiệt, Hoàn Kiếm, Hà Nội",
      province_code: "01",
      province_name: "Thành phố Hà Nội",
      district_name: null,
      requested_date: "2026-12-19",
      time_slot: "08-12",
      note: "Gọi trước khi giao",
      consent: true,
      privacy_version: "DEV-1",
    });
  });

  it("drops delivery-only fields for pickup and requires an open pickup day", () => {
    const value = validateOrderDraft(draft({ fulfillment_method: "PICKUP", pickup_point_id: pickup.id }), options).value!;
    expect(value).toMatchObject({ pickup_point_id: pickup.id, address: null, province_code: null });
    // 2026-12-20 is a Sunday; the DEV point is open Monday–Saturday.
    expect(validateOrderDraft(draft({ fulfillment_method: "PICKUP", pickup_point_id: pickup.id, requested_date: "2026-12-20" }), options).errors.requested_date).toBeDefined();
    expect(validateOrderDraft(draft({ fulfillment_method: "PICKUP", pickup_point_id: "unknown" }), options).errors.pickup_point_id).toBeDefined();
  });

  it("rejects dates, slots, methods and quantities outside the P1 options", () => {
    const disabled = { ...options, methods: options.methods.map((method) => ({ ...method, enabled: method.code !== "DELIVERY" })) };
    const errors = validateOrderDraft(draft({
      requested_date: "2026-12-17",
      time_slot: "20-22",
      lines: [{ product_id: SKU, quantity: 0, unit_price: 1 }, { product_id: SKU, quantity: 1, unit_price: 1 }],
      consent: false,
      address: "ngắn",
    }), disabled).errors;
    expect(Object.keys(errors).sort()).toEqual([
      "address", "consent", "fulfillment_method", "items", "items.0.quantity", "requested_date", "time_slot",
    ]);
  });

  it("offers pickup only while the store is open, delivery at every slot", () => {
    const late = { ...options, time_slots: [...options.time_slots, { code: "18-20", label: "18:00 - 20:00" }, { code: "ANY", label: "Cả ngày" }] };
    expect(getTimeSlots(late, "DELIVERY", pickup.id).map((slot) => slot.code)).toEqual(["08-12", "13-17", "18-20", "ANY"]);
    expect(getTimeSlots(late, "PICKUP", pickup.id).map((slot) => slot.code)).toEqual(["08-12", "13-17", "ANY"]);
    // Cửa hàng chưa khai giờ mở cửa, hoặc không còn khung nào khớp: để nguyên danh sách, không khóa khách.
    expect(getTimeSlots({ ...late, pickup_points: [{ ...pickup, open_time: null }] }, "PICKUP", pickup.id)).toHaveLength(4);
    expect(getTimeSlots({ ...options, pickup_points: [{ ...pickup, open_time: "20:00", close_time: "22:00" }] }, "PICKUP", pickup.id)).toHaveLength(2);
    const closed = validateOrderDraft(draft({ fulfillment_method: "PICKUP", pickup_point_id: pickup.id, time_slot: "18-20" }), late).errors;
    expect(closed).toEqual({ time_slot: ["Cửa hàng không mở cửa vào giờ này."] });
  });

  it("says how many lines or pieces are over the limit of the store", () => {
    const limits = { maxItems: 1, maxQuantity: 500 };
    const twoLines = [{ product_id: SKU, quantity: 1, unit_price: 1 }, { product_id: UNPRICED_SKU, quantity: 1, unit_price: null }];
    expect(validateOrderDraft(draft({ lines: twoLines }), options, limits).errors.items).toEqual(["Mỗi đơn có tối đa 1 sản phẩm. Vui lòng bỏ bớt 1 sản phẩm."]);
    expect(validateOrderDraft(draft({ lines: [{ product_id: SKU, quantity: 600, unit_price: 1 }] }), options, limits).errors).toEqual({ "items.0.quantity": ["Số lượng tối đa là 500."] });
  });

  it("takes fifty different products in one order and refuses the fifty-first", () => {
    const many = (count: number) => Array.from({ length: count }, (_, index) => ({ product_id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`, quantity: 1, unit_price: 1000 }));
    expect(DEFAULT_ORDER_LIMITS.maxItems).toBe(50);
    expect(validateOrderDraft(draft({ lines: many(50) }), options).valid).toBe(true);
    expect(validateOrderDraft(draft({ lines: many(51) }), options).errors.items).toEqual(["Mỗi đơn có tối đa 50 sản phẩm. Vui lòng bỏ bớt 1 sản phẩm."]);
  });

  it("asks for a payment call from fifty million of goods, after discount and before shipping", () => {
    const total = (unit_price: number | null, quantity = 1, voucher?: { discount: number; shipping_discount: number }) =>
      estimateOrderTotals([{ unit_price, quantity }, { unit_price: null, quantity: 3 }], "DELIVERY", { shipping_fee: 30_000, free_shipping_from: null }, voucher);
    expect(needsPaymentCall(total(49_999_999))).toBe(false); // phí giao đẩy tổng qua 50 triệu cũng không tính
    expect(needsPaymentCall(total(50_000_000))).toBe(true);
    expect(needsPaymentCall(total(25_000_000, 3))).toBe(true);
    expect(needsPaymentCall(total(50_000_000, 1, { discount: 1000, shipping_discount: 0 }))).toBe(false);
    expect(needsPaymentCall(total(50_000_000, 1, { discount: 0, shipping_discount: 30_000 }))).toBe(true);
    expect(needsPaymentCall(total(null, 9999))).toBe(false);
    // Mức của máy chủ thay mức mặc định; `null` là không áp dụng.
    expect(needsPaymentCall(total(20_000_000), 20_000_000)).toBe(true);
    expect(needsPaymentCall(total(900_000_000), null)).toBe(false);
  });

  it("composes a structured delivery address and sends the ward separately", () => {
    const structured = { structured_address: true, address: "25 Lý Thường Kiệt", ward_name: "Phường Hoàn Kiếm" };
    const value = validateOrderDraft(draft(structured), options).value!;
    expect(value.address).toBe("25 Lý Thường Kiệt, Phường Hoàn Kiếm, Thành phố Hà Nội");
    expect(value.ward_name).toBe("Phường Hoàn Kiếm");
    const errors = validateOrderDraft(draft({ ...structured, province_code: "", province_name: "", ward_name: "" }), options).errors;
    // Chưa chọn tỉnh thì ô phường còn khóa: chỉ báo lỗi ở ô tỉnh, không báo ở ô khách chưa thể bấm.
    expect(errors.province_code).toEqual(["Vui lòng chọn tỉnh, thành phố."]);
    expect(errors.ward_name).toBeUndefined();
    const wardMissing = validateOrderDraft(draft({ ...structured, ward_name: "" }), options).errors;
    expect(wardMissing.province_code).toBeUndefined();
    expect(wardMissing.ward_name).toEqual(["Vui lòng chọn phường, xã."]);
  });

  it("words required-field errors as a request, with an example for the phone number", () => {
    const errors = validateOrderDraft(draft({ full_name: "", phone: "", address: "" }), options).errors;
    expect(errors.full_name).toEqual(["Vui lòng nhập họ và tên."]);
    expect(errors.phone).toEqual(["Vui lòng nhập số điện thoại."]);
    expect(validateOrderDraft(draft({ phone: "0901" }), options).errors.phone).toEqual([PHONE_ERROR]);
  });

  it("uses the privacy version from P1, not from the app config", () => {
    expect(validateOrderDraft(draft(), { ...options, privacy_version: "2.0.0" }).value?.privacy_version).toBe("2.0.0");
  });

  it("sends the phone in local form", () => {
    expect(toOrderPhone("+84 912 345 678")).toBe("0912345678");
    expect(toOrderPhone("0912.345.678")).toBe("0912345678");
  });
});

describe("pickup opening days", () => {
  it("reads open_days Monday first", () => {
    expect(isPickupOpenOn(pickup, "2026-12-21")).toBe(true); // Monday
    expect(isPickupOpenOn(pickup, "2026-12-26")).toBe(true); // Saturday
    expect(isPickupOpenOn(pickup, "2026-12-27")).toBe(false); // Sunday
  });
});

describe("order estimate", () => {
  it("charges delivery below the free-shipping threshold only", () => {
    expect(estimateOrderTotals([{ quantity: 1, unit_price: 1290000 }], "DELIVERY", options)).toMatchObject({ subtotal: 1290000, shippingFee: 30000, total: 1320000 });
    expect(estimateOrderTotals([{ quantity: 2, unit_price: 1290000 }], "DELIVERY", options)).toMatchObject({ shippingFee: 0, total: 2580000 });
    expect(estimateOrderTotals([{ quantity: 1, unit_price: 1290000 }], "PICKUP", options).shippingFee).toBe(0);
    expect(estimateOrderTotals([], "DELIVERY", options).shippingFee).toBe(0);
  });

  it("flags unpriced lines instead of counting them as zero silently", () => {
    expect(estimateOrderTotals([{ quantity: 1, unit_price: null }], "PICKUP", options)).toMatchObject({ subtotal: 0, hasUnpricedItems: true, isEstimate: true });
  });
});

describe("purchase mode and unit", () => {
  it("routes out-of-stock (PREORDER) items to the quote request", () => {
    expect(getPurchaseMode("IN_STOCK")).toBe("order");
    expect(getPurchaseMode("PREORDER")).toBe("preorder");
  });
  it("defaults the selling unit to Chiếc", () => {
    expect(getOrderUnit(null)).toBe("Chiếc");
    expect(getOrderUnit(" Thùng 10 chiếc ")).toBe("Thùng 10 chiếc");
  });
});

describe("order submission", () => {
  it("creates an order once and replays it for the same key and body", async () => {
    const api = new DevMockPublicApiAdapter();
    const live = (await api.getFulfillmentOptions()).data!;
    const submission = createOrderSubmission();
    const key = generateOrderIdempotencyKey();
    const order = draft({ requested_date: live.date_from });
    const first = await submission.submit(api, order, live, key);
    const replay = await submission.submit(api, order, live, key);
    expect(first.success && replay.success).toBe(true);
    if (!first.success || !replay.success) return;
    expect(replay.data.code).toBe(first.data.code);
    expect(replay.meta.idempotent_replay).toBe(true);
    expect(first.data).toMatchObject({ subtotal: 2580000, shipping_fee: 0, total: 2580000, has_unpriced_items: false });
  });

  it("returns IDEMPOTENCY_CONFLICT when the same key carries a different order", async () => {
    const api = new DevMockPublicApiAdapter();
    const live = (await api.getFulfillmentOptions()).data!;
    const submission = createOrderSubmission();
    const key = generateOrderIdempotencyKey();
    await submission.submit(api, draft({ requested_date: live.date_from }), live, key);
    const changed = await submission.submit(api, draft({ requested_date: live.date_from, note: "khác" }), live, key);
    expect(!changed.success && classifyOrderFailure(changed).kind).toBe("conflict");
  });

  it("marks unpriced items and lets the server compute the total", async () => {
    const api = new DevMockPublicApiAdapter();
    const live = (await api.getFulfillmentOptions()).data!;
    const result = await createOrderSubmission().submit(api, draft({
      requested_date: live.date_from,
      lines: [{ product_id: UNPRICED_SKU, quantity: 1, unit_price: null }],
    }), live, generateOrderIdempotencyKey());
    expect(result.success && result.data).toMatchObject({ subtotal: 0, shipping_fee: 30000, has_unpriced_items: true });
  });

  it("does not send an invalid draft or an invalid key", async () => {
    const createOrder = vi.fn();
    const api = { createOrder } as unknown as PublicApiAdapter;
    const submission = createOrderSubmission();
    const invalid = await submission.submit(api, draft({ consent: false }), options, generateOrderIdempotencyKey());
    expect(!invalid.success && invalid.errors?.consent).toBeDefined();
    const payload = validateOrderDraft(draft(), options).value!;
    const badKey = await submission.retry(api, payload, "short~key");
    expect(badKey.success).toBe(false);
    expect(createOrder).not.toHaveBeenCalled();
  });

  it("shares one in-flight request between double taps and retries with the same key", async () => {
    let resolve!: (value: ApiEnvelope<PublicOrderAcceptedDto>) => void;
    const createOrder = vi.fn()
      .mockImplementationOnce(() => new Promise<ApiEnvelope<PublicOrderAcceptedDto>>((done) => { resolve = done; }))
      .mockResolvedValueOnce(createSafeFailure("INTERNAL_ERROR"));
    const api = { createOrder } as unknown as PublicApiAdapter;
    const submission = createOrderSubmission();
    const payload = validateOrderDraft(draft(), options).value!;
    const key = generateOrderIdempotencyKey();
    const first = submission.retry(api, payload, key);
    const second = submission.retry(api, payload, key);
    expect(first).toBe(second);
    resolve(createSafeFailure("UPSTREAM_UNAVAILABLE", { transport_error: true }));
    const failure = await first;
    expect(!failure.success && classifyOrderFailure(failure).kind).toBe("network");
    await submission.retry(api, payload, key);
    expect(createOrder).toHaveBeenNthCalledWith(2, payload, key);
  });

  it("turns a thrown transport error into a retryable network failure", async () => {
    const api = { createOrder: vi.fn().mockRejectedValue(new Error("offline")) } as unknown as PublicApiAdapter;
    const payload = validateOrderDraft(draft(), options).value!;
    const result = await createOrderSubmission().retry(api, payload, generateOrderIdempotencyKey());
    expect(!result.success && classifyOrderFailure(result).kind).toBe("network");
  });
});

describe("order failure classification", () => {
  it.each([
    ["VALIDATION_FAILED", "fields"],
    ["PRODUCT_NOT_AVAILABLE", "fields"],
    ["CONSENT_REQUIRED", "consent"],
    ["PRIVACY_VERSION_MISMATCH", "consent"],
    ["IDEMPOTENCY_CONFLICT", "conflict"],
    ["FEATURE_DISABLED", "disabled"],
    ["RATE_LIMITED", "rate-limited"],
    ["UPSTREAM_UNAVAILABLE", "network"],
    ["INTERNAL_ERROR", "unknown"],
  ] as const)("%s → %s", (code, kind) => {
    expect(classifyOrderFailure(createSafeFailure(code)).kind).toBe(kind);
  });

  it("keeps server field errors and Retry-After", () => {
    expect(classifyOrderFailure(createSafeFailure("VALIDATION_FAILED", {}, { "items.0.product_id": ["Hết hàng"] })).fieldErrors)
      .toEqual({ "items.0.product_id": ["Hết hàng"] });
    expect(classifyOrderFailure(createSafeFailure("RATE_LIMITED", { retry_after_seconds: 30 })).retryAfterSeconds).toBe(30);
  });

  it("states one waiting time, never two that disagree", () => {
    expect(classifyOrderFailure(createSafeFailure("RATE_LIMITED", { retry_after_seconds: 40 })).message).toBe("Bạn thao tác hơi nhanh. Vui lòng thử lại sau khoảng 40 giây.");
    expect(classifyOrderFailure(createSafeFailure("RATE_LIMITED", { retry_after_seconds: 90 })).message).toBe("Bạn thao tác hơi nhanh. Vui lòng thử lại sau khoảng 2 phút.");
    expect(classifyOrderFailure(createSafeFailure("RATE_LIMITED")).message).toBe("Bạn thao tác hơi nhanh. Vui lòng thử lại sau ít phút.");
  });

  it("points at the goods when a line can no longer be sold, at the red fields otherwise", () => {
    expect(classifyOrderFailure(createSafeFailure("PRODUCT_NOT_AVAILABLE")).message).toContain("xem lại giỏ");
    expect(classifyOrderFailure(createSafeFailure("VALIDATION_FAILED", {}, { "items.1.product_id": ["Hết hàng"] })).message).toContain("xem lại giỏ");
    expect(classifyOrderFailure(createSafeFailure("VALIDATION_FAILED", {}, { "items.1.quantity": ["Tối đa 100."] })).message).toContain("báo đỏ");
    expect(classifyOrderFailure(createSafeFailure("VALIDATION_FAILED", {}, { phone: ["Sai số"] })).message).toContain("báo đỏ");
  });

  it("moves server errors from line numbers to the lines themselves", () => {
    expect(getLineErrors({ "items.1.product_id": ["Hết hàng"], "items.1.quantity": ["Quá nhiều"], "items.9.quantity": ["Lạc dòng"], items: ["Trống"], phone: ["Sai"] }, ["a", "b"]))
      .toEqual({ b: "Hết hàng" });
  });
});
