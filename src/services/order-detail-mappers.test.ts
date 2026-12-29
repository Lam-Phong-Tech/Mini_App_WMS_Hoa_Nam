import { describe, expect, it } from "vitest";

import { mapBackendFulfillmentOptions, mapBackendLocations, mapBackendOrderDetail, mapBackendZaloPhone } from "./backend-public-mappers";

const detail = {
  order_id: "ord_1",
  code: "PV-00001",
  status: "CONFIRMED",
  fulfillment_method: "DELIVERY",
  requested_date: "2026-12-20",
  time_slot: "MORNING",
  time_slot_label: "Sáng (8:00 - 12:00)",
  subtotal: 240000,
  shipping_fee: 30000,
  total: 270000,
  has_unpriced_items: false,
  created_at: "2026-12-17T08:00:00+07:00",
  updated_at: "2026-12-17T08:02:00+07:00",
  payment_method: "COD",
  recipient_name: "N. V. An",
  recipient_phone: "0901***567",
  address: "*** Phường Bến Thành, Thành phố Hồ Chí Minh",
  province_name: "Thành phố Hồ Chí Minh",
  ward_name: "Phường Bến Thành",
  pickup_point: null,
  note: null,
  items: [{ product_id: "p1", name: "Máy khoan", code: "D020501", unit: "Chiếc", quantity: 2, unit_price: 120000, line_total: 240000, pack_size: 20 }],
  history: [
    { status: "CONFIRMED", at: "2026-12-17T08:02:00+07:00", note: null },
    { status: "NEW", at: "2026-12-17T08:00:00+07:00", note: null },
  ],
  can_cancel: true,
  cancel_reason: null,
};

describe("proposed P4/P5/P6/P7 mappers", () => {
  it("maps an order detail and sorts the status history", () => {
    const mapped = mapBackendOrderDetail(detail);
    expect(mapped?.items[0]).toMatchObject({ product_id: "p1", quantity: 2, pack_size: 20 });
    expect(mapped?.history.map((event) => event.status)).toEqual(["NEW", "CONFIRMED"]);
    expect(mapped?.can_cancel).toBe(true);
  });

  it("never offers cancel once the order is being prepared", () => {
    expect(mapBackendOrderDetail({ ...detail, status: "PREPARING", can_cancel: true })?.can_cancel).toBe(false);
  });

  it("rejects a detail without items, recipient or payment method", () => {
    expect(mapBackendOrderDetail({ ...detail, items: [] })).toBeNull();
    expect(mapBackendOrderDetail({ ...detail, recipient_phone: null })).toBeNull();
    expect(mapBackendOrderDetail({ ...detail, payment_method: "CARD" })).toBeNull();
  });

  it("de-duplicates locations and drops incomplete rows", () => {
    expect(mapBackendLocations([{ code: "01", name: "Thành phố Hà Nội" }, { code: "01", name: "x" }, { code: "79" }])).toEqual([{ code: "01", name: "Thành phố Hà Nội" }]);
    expect(mapBackendLocations({})).toBeNull();
  });

  it("keeps P1 limits only when both are positive integers", () => {
    const base = { methods: [{ code: "DELIVERY", enabled: true }], pickup_points: [], time_slots: [], shipping_fee: 0, free_shipping_from: null, date_from: "2026-12-18", date_to: "2026-12-25", privacy_version: "1" };
    const withLimits = mapBackendFulfillmentOptions({ ...base, limits: { max_items: 20, max_quantity: 9999 } });
    const broken = mapBackendFulfillmentOptions({ ...base, limits: { max_items: 0, max_quantity: 5 } });
    expect(withLimits?.limits).toEqual({ max_items: 20, max_quantity: 9999 });
    expect(broken?.limits ?? null).toBeNull();
  });

  it("reads the payment-call amount: a number, an explicit null for none, anything else means the app default", () => {
    const base = { methods: [{ code: "DELIVERY", enabled: true }], pickup_points: [], time_slots: [], shipping_fee: 0, free_shipping_from: null, date_from: "2026-12-18", date_to: "2026-12-25", privacy_version: "1" };
    const read = (extra: object) => mapBackendFulfillmentOptions({ ...base, ...extra })?.confirm_payment_from;
    expect(read({ confirm_payment_from: 80_000_000 })).toBe(80_000_000);
    expect(read({ confirm_payment_from: null })).toBeNull();
    expect([read({}), read({ confirm_payment_from: "50000000" }), read({ confirm_payment_from: -1 })]).toEqual([undefined, undefined, undefined]);
    expect(mapBackendOrderDetail({ ...detail, payment_to_confirm: true })?.payment_to_confirm).toBe(true);
    expect(mapBackendOrderDetail({ ...detail, payment_to_confirm: "yes" })).not.toHaveProperty("payment_to_confirm");
  });

  it("P8 accepts only a local 10-digit phone", () => {
    expect(mapBackendZaloPhone({ phone: "0901234567" })).toEqual({ phone: "0901234567" });
    expect(mapBackendZaloPhone({ phone: "+84901234567" })).toBeNull();
    expect(mapBackendZaloPhone({})).toBeNull();
  });
});
