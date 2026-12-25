import { describe, expect, it } from "vitest";

import { parseCartChoices, serializeCartChoices } from "@/order/cart-choices";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 25);
const choices = { voucher_code: "HOANAM5", fulfillment_method: "PICKUP" as const, pickup_point_id: "HN-01" };

describe("lựa chọn đi kèm giỏ hàng", () => {
  it("mở lại app thì mã giảm giá, cách nhận và điểm nhận còn nguyên", () => {
    expect(parseCartChoices(serializeCartChoices(choices, NOW), NOW + DAY)).toEqual(choices);
  });

  it("quá bảy ngày thì bỏ: mã thường đã hết hạn", () => {
    expect(parseCartChoices(serializeCartChoices(choices, NOW), NOW + 8 * DAY)).toEqual({});
  });

  it("dữ liệu hỏng hoặc bị sửa tay thì bỏ từng phần, không làm hỏng giỏ", () => {
    expect(parseCartChoices(null, NOW)).toEqual({});
    expect(parseCartChoices("{hỏng", NOW)).toEqual({});
    expect(parseCartChoices("null", NOW)).toEqual({});
    expect(parseCartChoices(JSON.stringify({ version: 1, saved_at: NOW, voucher_code: 5, fulfillment_method: "DRONE", pickup_point_id: "x".repeat(101) }), NOW)).toEqual({});
  });

  it("không lưu gì về người mua", () => {
    const raw = serializeCartChoices({ ...choices, full_name: "Nguyễn Văn An", phone: "0901234567" } as never, NOW);
    expect(Object.keys(parseCartChoices(raw, NOW))).toEqual(["voucher_code", "fulfillment_method", "pickup_point_id"]);
  });
});
