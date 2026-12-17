import { afterEach, describe, expect, it, vi } from "vitest";

import {
  mapBackendFulfillmentOptions,
  mapBackendOrderAccepted,
  mapBackendProduct,
  mapBackendProductDetail,
  toPublicPrice,
} from "@/services/backend-public-mappers";
import { HttpPublicApiAdapter } from "@/services/public-api";

const p1 = {
  methods: [{ code: "DELIVERY", enabled: true }, { code: "PICKUP", enabled: true }],
  shipping_fee: 30000,
  free_shipping_from: 2000000,
  date_from: "2026-12-18",
  date_to: "2026-12-31",
  time_slots: [{ code: "08-12", label: "08:00 - 12:00" }],
  checkout_note: null,
  pickup_points: [{
    id: "uuid", code: "HN-CG", name: "Cửa hàng Cầu Giấy", address: "Cầu Giấy, Hà Nội", phone: "0240000000",
    open_days: "1111110", open_time: "08:00", close_time: "17:30", ready_after: "SAME_DAY_4H", maps_url: null,
  }],
  privacy_version: "1.0.0",
};

const p2 = {
  order_id: "uuid", code: "PV-2612-00001", status: "NEW", fulfillment_method: "DELIVERY",
  requested_date: "2026-12-19", time_slot: "08-12",
  subtotal: 2100000, shipping_fee: 0, total: 2100000, has_unpriced_items: false, created_at: "2026-12-17T10:00:00+07:00",
};

const product = {
  id: "00000000-0000-4000-8000-000000000001", slug: "may-van-vit", name: "Máy vặn vít", domain: "POWER_TOOLS",
  brand: { code: "HN", name: "Hoa Nam" }, category: { code: "DRILL", name: "Khoan" }, availability: "IN_STOCK",
};

describe("P1 fulfillment options mapper", () => {
  it("maps the documented example", () => {
    expect(mapBackendFulfillmentOptions(p1)).toMatchObject({
      methods: [{ code: "DELIVERY", enabled: true }, { code: "PICKUP", enabled: true }],
      shipping_fee: 30000, free_shipping_from: 2000000, date_from: "2026-12-18", date_to: "2026-12-31",
      time_slots: [{ code: "08-12", label: "08:00 - 12:00" }],
      pickup_points: [{ id: "uuid", open_days: "1111110", ready_after: "SAME_DAY_4H" }],
      privacy_version: "1.0.0",
    });
  });

  it("disables PICKUP when no pickup point is usable", () => {
    const mapped = mapBackendFulfillmentOptions({ ...p1, pickup_points: [{ id: "x" }] });
    expect(mapped?.methods.find((method) => method.code === "PICKUP")?.enabled).toBe(false);
  });

  it("refuses options that cannot drive a checkout", () => {
    expect(mapBackendFulfillmentOptions({ ...p1, date_from: "2026-12-31", date_to: "2026-12-18" })).toBeNull();
    expect(mapBackendFulfillmentOptions({ ...p1, date_from: "2026-02-30" })).toBeNull();
    expect(mapBackendFulfillmentOptions({ ...p1, shipping_fee: -1 })).toBeNull();
    expect(mapBackendFulfillmentOptions({ ...p1, privacy_version: "" })).toBeNull();
    expect(mapBackendFulfillmentOptions({ ...p1, methods: [{ code: "DRONE", enabled: true }] })).toBeNull();
  });

  it("keeps only https map links and treats a missing free-shipping threshold as never free", () => {
    const mapped = mapBackendFulfillmentOptions({ ...p1, free_shipping_from: null, pickup_points: [{ ...p1.pickup_points[0], maps_url: "javascript:alert(1)" }] });
    expect(mapped?.free_shipping_from).toBeNull();
    expect(mapped?.pickup_points[0].maps_url).toBeNull();
  });
});

describe("P2 order accepted mapper", () => {
  it("maps the documented example", () => {
    expect(mapBackendOrderAccepted(p2)).toEqual(p2);
  });
  it("rejects responses without server totals or a known status", () => {
    expect(mapBackendOrderAccepted({ ...p2, total: "2100000" })).toBeNull();
    expect(mapBackendOrderAccepted({ ...p2, status: "PAID" })).toBeNull();
    expect(mapBackendOrderAccepted({ ...p2, code: null })).toBeNull();
  });
});

describe("public App PV price", () => {
  it("accepts whole non-negative VND only", () => {
    expect(toPublicPrice(1290000)).toBe(1290000);
    expect(toPublicPrice(0)).toBe(0);
    expect(toPublicPrice(null)).toBeNull();
    expect(toPublicPrice(-1)).toBeNull();
    expect(toPublicPrice(12.5)).toBeNull();
    expect(toPublicPrice("1290000")).toBeNull();
  });

  it("is present only when the endpoint sends it, and never reads warehouse_price", () => {
    expect(mapBackendProduct(product)).not.toHaveProperty("price");
    expect(mapBackendProduct({ ...product, price: null })?.price).toBeNull();
    expect(mapBackendProduct({ ...product, price: 1290000, warehouse_price: 999 })?.price).toBe(1290000);
    expect(JSON.stringify(mapBackendProduct({ ...product, warehouse_price: 999 }))).not.toContain("999");
  });

  it("maps per-SKU price and unit on variants", () => {
    const detail = mapBackendProductDetail({ ...product, variants: [{ id: "sku-1", variant_label: "Thùng 10", unit: "Thùng", price: 12000000, availability: "IN_STOCK" }] });
    expect(detail?.variants?.[0]).toMatchObject({ variant_id: "sku-1", unit: "Thùng", price: 12000000 });
  });
});

describe("HTTP order endpoints", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("posts P2 with the Idempotency-Key and maps the response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: true, message: "OK", data: p2, meta: { request_id: "r1" }, error_code: null, errors: null,
    }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const api = new HttpPublicApiAdapter("https://api.example.test/");
    const result = await api.createOrder({
      items: [{ product_id: "sku", quantity: 1 }], full_name: "A", phone: "0912345678", fulfillment_method: "DELIVERY",
      pickup_point_id: null, address: "Địa chỉ", province_code: null, province_name: null, district_name: null,
      requested_date: "2026-12-19", time_slot: null, note: null, consent: true, privacy_version: "1.0.0",
    }, "pv-abcdefghijklmnop");
    expect(result.success && result.data.code).toBe("PV-2612-00001");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.example.test/api/v1/public/orders");
    expect(init.method).toBe("POST");
    expect(init.headers["Idempotency-Key"]).toBe("pv-abcdefghijklmnop");
  });

  it("passes server validation errors through unchanged", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: false, message: "Invalid", data: null, meta: {}, error_code: "VALIDATION_FAILED", errors: { requested_date: ["Sai ngày"] },
    }), { status: 422 })));
    const result = await new HttpPublicApiAdapter("https://api.example.test").getFulfillmentOptions();
    expect(!result.success && result.errors).toEqual({ requested_date: ["Sai ngày"] });
  });
});
