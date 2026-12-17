import { createElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { addOrderLine, createPreviewOrder, PreviewShipping } from "@/order-preview/order-model";
import { OrderCartPage, OrderCheckoutPage, OrderPreviewResultPage } from "@/pages/order-preview";
import { ProductCardDto } from "@/types/public-api";

const { workflow, params } = vi.hoisted(() => ({ workflow: vi.fn(), params: vi.fn() }));
vi.mock("@/state/order-preview-context", () => ({ useOrderPreview: workflow }));
vi.mock("@/components/app-shell", () => ({ AppShell: ({ children }: { children: ReactNode }) => createElement("main", null, children) }));
vi.mock("zmp-ui", () => ({ useNavigate: () => vi.fn(), useParams: params }));

const product: ProductCardDto = {
  product_id: "ui-test", slug: "ui-test", name: "Khoan thử nghiệm", primary_code: "DCZC02-26", brand: { code: "TEST", display_name: "Test" },
  domain: "POWER_TOOLS", category: { code: "TEST", display_name: "Test", domain: "POWER_TOOLS", path: [], sort_order: 1 }, availability: "IN_STOCK", updated_at: "",
};
const shipping: PreviewShipping = { fullName: "Người kiểm thử", phone: "0901234567", delivery: "delivery", address: "Địa chỉ mẫu dài để kiểm thử", note: "Không giao hàng" };
const lines = addOrderLine([], product, 2);

describe("order preview screens", () => {
  beforeEach(() => {
    params.mockReturnValue({});
    workflow.mockReturnValue({ lines, shipping, orders: [], count: 2, add: vi.fn(), updateQuantity: vi.fn(), remove: vi.fn(), setShipping: vi.fn(), confirm: vi.fn() });
  });
  it("does not expose checkout when the preview provider is disabled", () => {
    workflow.mockReturnValue(null);
    const html = renderToStaticMarkup(createElement(OrderCheckoutPage));
    expect(html).toContain("Chế độ đặt hàng chưa được bật");
    expect(html).not.toContain("Xác nhận đơn mô phỏng");
    expect(html).not.toContain('name="phone"');
  });
  it("shows quantities, illustrative prices and the calculated cart subtotal", () => {
    const html = renderToStaticMarkup(createElement(OrderCartPage));
    expect(html).toContain("Giá minh họa · DEV");
    expect(html).toContain("4.980.000");
    expect(html).toContain('aria-label="Số lượng DCZC02-26"');
    expect(html).toContain("Tiếp tục nhận hàng");
  });
  it("renders an empty state instead of allowing an empty cart to proceed", () => {
    workflow.mockReturnValue({ lines: [], shipping, orders: [], count: 0 });
    const html = renderToStaticMarkup(createElement(OrderCartPage));
    expect(html).toContain("Giỏ hàng đang trống");
    expect(html).not.toContain("Tiếp tục nhận hàng");
  });
  it("labels recipient inputs and discloses that no data or payment is sent", () => {
    const html = renderToStaticMarkup(createElement(OrderCheckoutPage));
    expect(html).toContain('for="order-name"');
    expect(html).toContain('for="order-phone"');
    expect(html).toContain('for="order-address"');
    expect(html).toContain("Không gửi dữ liệu lên máy chủ.");
    expect(html).toContain("Không thu tiền, không kết nối cổng thanh toán.");
    expect(html).toContain("5.010.000");
  });
  it("shows a DEMO receipt without claiming the merchant accepted a real order", () => {
    const order = createPreviewOrder(lines, shipping, "DEMO-UI", "2026-12-16T00:00:00Z");
    params.mockReturnValue({ orderId: "DEMO-UI" });
    workflow.mockReturnValue({ lines: [], shipping, orders: [order], count: 0 });
    const html = renderToStaticMarkup(createElement(OrderPreviewResultPage));
    expect(html).toContain("Đã tạo đơn mô phỏng");
    expect(html).toContain("DEMO-UI");
    expect(html).toContain("Không gửi đơn đến Hoa Nam và không thu tiền.");
    expect(html).toContain("5.010.000");
    expect(html).toContain(shipping.address);
    expect(html).not.toContain("Đã tiếp nhận");
  });
});
