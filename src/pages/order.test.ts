import { createElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { addCartLine } from "@/order/cart-model";
import { getDateOptions, OrderCartPage, OrderCheckoutPage, OrderResultPage, reconcileDraft } from "@/pages/order";
import { devFulfillmentOptions } from "@/services/public-api";
import { EMPTY_CHECKOUT_DRAFT, OrderReceipt } from "@/state/order-context";
import { ProductCardDto } from "@/types/public-api";

const { cart, params } = vi.hoisted(() => ({ cart: vi.fn(), params: vi.fn() }));
vi.mock("@/state/order-context", async (importOriginal) => ({ ...(await importOriginal<object>()), useOrderCart: cart }));
vi.mock("@/state/app-context", () => ({ useAppContext: () => ({ api: { getFulfillmentOptions: vi.fn(() => new Promise(() => undefined)) }, config: null }) }));
vi.mock("@/state/quote-workflow-context", () => ({ useQuoteWorkflow: () => ({ setSelectedItems: vi.fn(), rememberSelectedProducts: vi.fn() }) }));
vi.mock("@/components/app-shell", () => ({ AppShell: ({ children }: { children: ReactNode }) => createElement("main", null, children) }));
vi.mock("zmp-ui", () => ({ useNavigate: () => vi.fn(), useParams: params }));

const product: ProductCardDto = {
  product_id: "ui-test", slug: "ui-test", name: "Khoan thử nghiệm", primary_code: "DCZC02-26", brand: { code: "TEST", display_name: "Test" },
  domain: "POWER_TOOLS", category: { code: "TEST", display_name: "Test", domain: "POWER_TOOLS", path: [], sort_order: 1 },
  availability: "IN_STOCK", updated_at: "", price: 2490000, unit: "Chiếc",
};
const unpriced: ProductCardDto = { ...product, product_id: "no-price", slug: "no-price", primary_code: "NP-1", price: null };
const lines = addCartLine(addCartLine([], product, 2), unpriced, 1);
const cartValue = (extra: object = {}) => ({
  lines, count: 3, mockMode: false, add: vi.fn(), updateQuantity: vi.fn(), remove: vi.fn(), refresh: vi.fn(async () => []),
  draft: EMPTY_CHECKOUT_DRAFT, setDraft: vi.fn(), receipts: [], complete: vi.fn(), ...extra,
});

describe("order screens", () => {
  beforeEach(() => { params.mockReturnValue({}); cart.mockReturnValue(cartValue()); });

  it("shows a consultation fallback when ordering is off", () => {
    cart.mockReturnValue(null);
    for (const page of [OrderCartPage, OrderCheckoutPage, OrderResultPage]) {
      const html = renderToStaticMarkup(createElement(page));
      expect(html).toContain("Đặt hàng trực tuyến chưa mở");
      expect(html).toContain("Gửi yêu cầu tư vấn");
      expect(html).not.toContain('name="phone"');
    }
  });

  it("lists unit prices, quantity controls and an estimate that flags unpriced items", () => {
    const html = renderToStaticMarkup(createElement(OrderCartPage));
    expect(html).toContain("/ chiếc");
    expect(html).toContain("Liên hệ báo giá");
    expect(html).toContain("4.980.000");
    expect(html).toContain('aria-label="Số lượng DCZC02-26"');
    expect(html).toContain("chưa công bố giá");
    expect(html).toContain("Tiếp tục nhận hàng");
    expect(html).not.toContain("DỮ LIỆU MẪU DEV");
  });

  it("blocks checkout while a line is no longer sellable", () => {
    cart.mockReturnValue(cartValue({ lines: [{ ...lines[0], unavailable: true }], mockMode: true }));
    const html = renderToStaticMarkup(createElement(OrderCartPage));
    expect(html).toContain("đăng ký đặt trước");
    expect(html).toMatch(/<button type="button" class="order-button" disabled="">Tiếp tục nhận hàng/);
    expect(html).toContain("DỮ LIỆU MẪU DEV");
  });

  it("renders an empty cart without a checkout action", () => {
    cart.mockReturnValue(cartValue({ lines: [], count: 0 }));
    const html = renderToStaticMarkup(createElement(OrderCartPage));
    expect(html).toContain("Giỏ hàng đang trống");
    expect(html).not.toContain("Tiếp tục nhận hàng");
  });

  it("waits for fulfillment options before showing the form", () => {
    const html = renderToStaticMarkup(createElement(OrderCheckoutPage));
    expect(html).toContain("Đang tải cách nhận hàng");
    expect(html).not.toContain('name="phone"');
  });

  it("shows server totals on the receipt, not the app estimate", () => {
    const receipt: OrderReceipt = {
      order: { order_id: "o1", code: "PV-0001", status: "NEW", fulfillment_method: "DELIVERY", requested_date: "2026-12-18", time_slot: "08-12", subtotal: 4980000, shipping_fee: 30000, total: 5010000, has_unpriced_items: true, created_at: "2026-12-17T08:00:00Z" },
      lines, recipient: { full_name: "Người nhận", phone: "0901234567", place: "Địa chỉ mẫu", slotLabel: "08:00 – 12:00" },
    };
    params.mockReturnValue({ code: "PV-0001" });
    cart.mockReturnValue(cartValue({ lines: [], receipts: [receipt] }));
    const html = renderToStaticMarkup(createElement(OrderResultPage));
    expect(html).toContain("PV-0001");
    expect(html).toContain("5.010.000");
    expect(html).toContain("Hoa Nam sẽ báo giá phần này");
    expect(html).toContain("Người nhận");
  });

  it("tells the customer when a receipt is no longer in memory", () => {
    params.mockReturnValue({ code: "PV-9999" });
    const html = renderToStaticMarkup(createElement(OrderResultPage));
    expect(html).toContain("Đơn PV-9999 không còn hiển thị");
  });
});

describe("checkout helpers", () => {
  const options = devFulfillmentOptions("2026-12-14"); // Monday
  it("skips days a pickup point is closed", () => {
    const pickup = options.pickup_points[0];
    const all = getDateOptions(options, { fulfillment_method: "DELIVERY", pickup_point_id: "" });
    const open = getDateOptions(options, { fulfillment_method: "PICKUP", pickup_point_id: pickup.id });
    expect(all[0]).toBe(options.date_from);
    expect(all.at(-1)).toBe(options.date_to);
    expect(open.length).toBeLessThan(all.length);
    expect(open).not.toContain("2026-12-20"); // Sunday, open_days "1111110"
  });
  it("fills sensible defaults from the options", () => {
    const draft = reconcileDraft({ ...EMPTY_CHECKOUT_DRAFT, time_slot: "bogus" }, options);
    expect(draft.requested_date).toBe(options.date_from);
    expect(draft.time_slot).toBe(options.time_slots[0].code);
    expect(draft.pickup_point_id).toBe(options.pickup_points[0].id);
    const disabled = { ...options, methods: options.methods.map((method) => ({ ...method, enabled: method.code === "PICKUP" })) };
    expect(reconcileDraft(EMPTY_CHECKOUT_DRAFT, disabled).fulfillment_method).toBe("PICKUP");
  });
});
