import { describe, expect, it } from "vitest";

import {
  formatOrderDateTime,
  formatReceiveDate,
  formatRecentTime,
  formatTimeRange,
  getOrderSteps,
  isOrderOpen,
  MAX_ORDER_HISTORY,
  OrderHistoryEntry,
  parseOrderHistory,
  serializeOrderHistory,
  upsertOrderHistory,
} from "./order-history";

const entry = (code: string, createdAt: string): OrderHistoryEntry => ({
  code,
  created_at: createdAt,
  total: 120000,
  has_unpriced_items: false,
  item_count: 2,
  first_item: "Máy khoan",
  fulfillment_method: "DELIVERY",
  last_status: "NEW",
});

describe("order history on the device", () => {
  it("keeps the newest order first, replaces by code and caps the list", () => {
    let entries: OrderHistoryEntry[] = [];
    for (let i = 0; i < MAX_ORDER_HISTORY + 5; i += 1) {
      entries = upsertOrderHistory(entries, entry(`PV-${String(i).padStart(5, "0")}`, new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString()));
    }
    expect(entries).toHaveLength(MAX_ORDER_HISTORY);
    expect(entries[0].code).toBe(`PV-${String(MAX_ORDER_HISTORY + 4).padStart(5, "0")}`);
    const updated = upsertOrderHistory(entries, { ...entries[3], last_status: "DONE" });
    expect(updated).toHaveLength(MAX_ORDER_HISTORY);
    expect(updated.filter((item) => item.code === entries[3].code)).toEqual([{ ...entries[3], last_status: "DONE" }]);
  });

  it("round-trips and drops damaged or duplicated entries", () => {
    const good = entry("PV-00001", "2026-01-01T00:00:00.000Z");
    expect(parseOrderHistory(serializeOrderHistory([good]))).toEqual([good]);
    const raw = JSON.stringify({ version: 1, entries: [good, good, { ...good, code: "x" }, { ...good, code: "PV-2", total: -1 }, { ...good, code: "PV-3", last_status: "LOST" }, null] });
    // An unknown status falls back to NEW: the next lookup is authoritative.
    expect(parseOrderHistory(raw)).toEqual([good, { ...good, code: "PV-3", last_status: "NEW" }]);
    expect(parseOrderHistory("{not json")).toEqual([]);
    expect(parseOrderHistory(JSON.stringify({ version: 2, entries: [good] }))).toEqual([]);
    expect(parseOrderHistory(null)).toEqual([]);
  });

  it("uses READY for pickup and SHIPPING for delivery", () => {
    expect(getOrderSteps("DELIVERY")).toEqual(["NEW", "CONFIRMED", "PREPARING", "SHIPPING", "DONE"]);
    expect(getOrderSteps("PICKUP")).toEqual(["NEW", "CONFIRMED", "PREPARING", "READY", "DONE"]);
  });

  it("keeps the bought lines for Mua lại when a lookup refreshes the entry", () => {
    const lines = [{ slug: "may-khoan", sku_id: "sku-1", variant_id: null, quantity: 3 }];
    const placed = upsertOrderHistory([], { ...entry("PV-00009", "2026-01-01T00:00:00.000Z"), lines });
    const refreshed = upsertOrderHistory(placed, { ...entry("PV-00009", "2026-01-01T00:00:00.000Z"), last_status: "DONE" });
    expect(refreshed[0]).toMatchObject({ last_status: "DONE", lines });
    const parsed = parseOrderHistory(serializeOrderHistory(refreshed));
    expect(parsed[0].lines).toEqual(lines);
    const damaged = JSON.stringify({ version: 1, entries: [{ ...refreshed[0], lines: [{ slug: "", sku_id: "x", variant_id: null, quantity: 1 }, { slug: "a", sku_id: "b", variant_id: 5, quantity: 1 }] }] });
    expect(parseOrderHistory(damaged)[0].lines).toBeUndefined();
  });

  it("splits open and finished orders for the tabs", () => {
    expect(["NEW", "CONFIRMED", "PREPARING", "SHIPPING", "READY"].every((status) => isOrderOpen(status as never))).toBe(true);
    expect(isOrderOpen("DONE")).toBe(false);
    expect(isOrderOpen("CANCELLED")).toBe(false);
  });
});

describe("ngày giờ hiện cho khách", () => {
  it("luôn theo giờ Việt Nam, ngày trước giờ sau", () => {
    expect(formatOrderDateTime("2026-12-25T01:43:00Z")).toBe("25/12/2026, 08:43");
    // Gần nửa đêm: giờ quốc tế còn hôm trước, ở Việt Nam đã sang ngày mới.
    expect(formatOrderDateTime("2026-12-31T18:05:00Z")).toBe("01/01/2027, 01:05");
    expect(formatOrderDateTime("hôm qua")).toBe("");
  });

  it("ngày nhận hàng kèm thứ, khung giờ một kiểu gạch", () => {
    expect(formatReceiveDate("2026-12-26")).toBe("Thứ\u00a0Bảy\u00a026/12");
    expect(formatReceiveDate("2026-12-27")).toBe("Chủ\u00a0Nhật\u00a027/12");
    expect(["08:00 - 12:00", "08:00-12:00", "08:00–12:00"].map(formatTimeRange)).toEqual(Array(3).fill("08:00–12:00"));
    expect(formatTimeRange(null)).toBe("");
  });
});

describe("đơn đã lưu từ bản cũ", () => {
  const parse = (extra: object) => parseOrderHistory(JSON.stringify({ version: 1, entries: [{ ...entry("PV-000001", "2026-01-01T00:00:00.000Z"), ...extra }] }))[0];
  it("tách mã khỏi tên để cùng cách gọi với mọi màn khác", () => {
    expect(parse({ first_item: "Máy cưa xích dùng pin – DCMY125 (BM)" })).toMatchObject({ first_item: "Máy cưa xích dùng pin", first_code: "DCMY125" });
    expect(parse({ first_item: "Máy khoan" })).toMatchObject({ first_item: "Máy khoan" });
    expect(parse({ first_item: "Máy khoan - bản cũ", first_code: "D020501" })).toMatchObject({ first_item: "Máy khoan - bản cũ", first_code: "D020501" });
  });
  it("giữ giờ xem trạng thái, bỏ giờ hỏng", () => {
    expect(parse({ seen_at: "2026-01-02T00:00:00.000Z" }).seen_at).toBe("2026-01-02T00:00:00.000Z");
    expect(parse({ seen_at: "hôm qua" }).seen_at).toBeUndefined();
  });
  it("mốc trong hôm nay chỉ ghi giờ", () => {
    const now = Date.parse("2026-01-02T10:00:00+07:00");
    expect(formatRecentTime("2026-01-02T07:36:00+07:00", now)).toBe("07:36");
    expect(formatRecentTime("2026-01-01T07:36:00+07:00", now)).toContain("01/01");
  });
});
