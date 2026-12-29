import { describe, expect, it } from "vitest";

import { describePayment } from "@/pages/orders";
import { PublicOrderDetailDto } from "@/types/public-api";

const order = (extra: Partial<PublicOrderDetailDto>) => ({ status: "NEW", payment_method: "COD", subtotal: 1_290_000, ...extra }) as PublicOrderDetailDto;

describe("payment line of an order", () => {
  it("keeps the usual wording below fifty million", () => {
    expect(describePayment(order({}))).toBe("Thanh toán khi nhận hàng.");
    expect(describePayment(order({ payment_method: "AT_STORE", subtotal: 49_999_999 }))).toBe("Thanh toán tại cửa hàng.");
    expect(describePayment(order({ subtotal: 50_100_000, discount: 200_000 }))).toBe("Thanh toán khi nhận hàng.");
  });

  it("says Hoa Nam calls from fifty million, then that it was agreed, then nothing once cancelled", () => {
    expect(describePayment(order({ subtotal: 50_000_000 }))).toBe("Hoa\u00a0Nam sẽ gọi để chốt thanh toán.");
    expect(describePayment(order({ subtotal: 50_000_000, status: "SHIPPING" }))).toBe("Thanh toán theo thỏa thuận với Hoa\u00a0Nam.");
    expect(describePayment(order({ subtotal: 50_000_000, status: "CANCELLED" }))).toBeNull();
  });

  it("follows the server when it says so", () => {
    expect(describePayment(order({ payment_to_confirm: true }))).toBe("Hoa\u00a0Nam sẽ gọi để chốt thanh toán.");
    expect(describePayment(order({ subtotal: 90_000_000, payment_to_confirm: false }))).toBe("Thanh toán khi nhận hàng.");
  });
});
