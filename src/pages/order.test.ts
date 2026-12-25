import { createElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { addCartLine } from "@/order/cart-model";
import { getDateOptions, OrderCartPage, reconcileDraft } from "@/pages/order";
import { devFulfillmentOptions } from "@/services/public-api";
import { createCheckoutSession, EMPTY_CHECKOUT_DRAFT } from "@/state/order-context";
import { ProductCardDto } from "@/types/public-api";

const { cart, params } = vi.hoisted(() => ({ cart: vi.fn(), params: vi.fn() }));
vi.mock("@/state/order-context", async (importOriginal) => ({ ...(await importOriginal<object>()), useOrderCart: cart }));
vi.mock("@/state/app-context", () => ({ useAppContext: () => ({ api: { getFulfillmentOptions: vi.fn(() => new Promise(() => undefined)) }, phase: "ready", systemState: null, config: { feature_flags: {} }, refresh: vi.fn() }) }));
vi.mock("@/state/product-library-context", () => ({ useProductLibrary: () => ({ recentIds: [], savedIds: [], reconcileMissing: vi.fn(), toggleSaved: vi.fn() }) }));
vi.mock("@/state/quote-workflow-context", () => ({ useQuoteWorkflow: () => ({ setSelectedItems: vi.fn(), rememberSelectedProducts: vi.fn() }) }));
vi.mock("@/components/app-shell", () => ({ AppShell: ({ children }: { children: ReactNode }) => createElement("main", null, children) }));
vi.mock("zmp-ui", () => ({ useNavigate: () => vi.fn(), useParams: params, useSnackbar: () => ({ openSnackbar: vi.fn() }) }));

const product: ProductCardDto = {
  product_id: "ui-test", slug: "ui-test", name: "Khoan thử nghiệm", primary_code: "DCZC02-26", brand: { code: "TEST", display_name: "Test" },
  domain: "POWER_TOOLS", category: { code: "TEST", display_name: "Test", domain: "POWER_TOOLS", path: [], sort_order: 1 },
  availability: "IN_STOCK", updated_at: "", price: 2490000, unit: "Chiếc",
};
const unpriced: ProductCardDto = { ...product, product_id: "no-price", slug: "no-price", primary_code: "NP-1", price: null };
const lines = addCartLine(addCartLine([], product, 2), unpriced, 1);
const cartValue = (extra: object = {}) => ({
  lines, count: 3, mockMode: false, add: vi.fn(), updateQuantity: vi.fn(), remove: vi.fn(), refresh: vi.fn(async () => []),
  draft: EMPTY_CHECKOUT_DRAFT, setDraft: vi.fn(), receipts: [], complete: vi.fn(),
  getCheckoutSession: createCheckoutSession, ...extra,
});

describe("order screens", () => {
  beforeEach(() => { params.mockReturnValue({}); cart.mockReturnValue(cartValue()); });

  it("shows a consultation fallback when ordering is off", () => {
    cart.mockReturnValue(null);
    const html = renderToStaticMarkup(createElement(OrderCartPage));
    expect(html).toContain("Đặt\u00a0hàng trực\u00a0tuyến chưa\u00a0mở");
    expect(html).toContain("Gửi yêu cầu tư vấn");
    expect(html).not.toContain('name="phone"');
  });

  it("lists unit prices, quantity controls and an estimate that flags unpriced items", () => {
    const html = renderToStaticMarkup(createElement(OrderCartPage));
    expect(html).toContain("₫/chiếc");
    expect(html).toContain("<strong>Chờ báo giá</strong>");
    expect(html).toContain("4.980.000");
    expect(html).toContain('aria-label="Số lượng DCZC02-26"');
    expect(html).toContain("Chưa gồm sản phẩm chờ báo giá. Hoa\u00a0Nam sẽ báo giá khi xác nhận đơn.");
    // Chưa có tên và số điện thoại thì nút nói thẳng việc cần làm và bấm được ngay, không chờ tải xong cách nhận hàng.
    expect(html).toMatch(/order-place" aria-disabled="false" aria-busy="false"><span>Điền thông tin nhận hàng<\/span>/);
    expect(html).not.toContain("DỮ LIỆU MẪU DEV");
  });

  it("blocks checkout while a line is no longer sellable", () => {
    cart.mockReturnValue(cartValue({ lines: [{ ...lines[0], unavailable: true }], mockMode: true }));
    const html = renderToStaticMarkup(createElement(OrderCartPage));
    expect(html).toContain("Sản phẩm này đã ngừng bán.");
    expect(html).toContain("Bỏ sản phẩm ngừng bán khỏi giỏ để đặt hàng.");
    // Không còn dòng nào bán được thì không bày tổng tiền chỉ có phí giao hàng.
    expect(html).not.toContain("Tổng tiền");
    expect(html).toMatch(/class="order-button order-place" aria-disabled="true"/);
    expect(html).not.toContain("DỮ LIỆU MẪU DEV");
  });

  it("offers a preorder on the line itself when the product just ran out", () => {
    cart.mockReturnValue(cartValue({ lines: [{ ...lines[0], unavailable: true, product: { ...product, availability: "PREORDER" } }] }));
    const html = renderToStaticMarkup(createElement(OrderCartPage));
    expect(html).toContain("Sản phẩm vừa hết hàng.");
    expect(html).toContain("Bỏ sản phẩm hết hàng khỏi giỏ để đặt hàng.");
    expect(html).toContain(">Đặt trước</button>");
  });

  it("waits for a quote instead of adding up zeros when nothing has a price yet", () => {
    cart.mockReturnValue(cartValue({ lines: lines.filter((line) => line.unitPrice === null) }));
    const html = renderToStaticMarkup(createElement(OrderCartPage));
    expect(html).toContain("<dt>Tổng tiền</dt><dd>Chờ báo giá</dd>");
    expect(html).toContain("Hoa\u00a0Nam sẽ báo giá");
    expect(html).not.toMatch(/>0\s*₫</);
    expect(html).not.toContain("Tiền hàng");
  });

  it("renders an empty cart without a checkout action", () => {
    cart.mockReturnValue(cartValue({ lines: [], count: 0 }));
    const html = renderToStaticMarkup(createElement(OrderCartPage));
    expect(html).toContain("Giỏ hàng đang trống");
    expect(html).not.toContain("order-place");
  });

  it("waits for fulfillment options before showing the form", () => {
    const html = renderToStaticMarkup(createElement(OrderCartPage));
    expect(html).toContain("Đang tải cách nhận hàng");
    expect(html).not.toContain('name="phone"');
    cart.mockReturnValue(cartValue({ draft: { ...EMPTY_CHECKOUT_DRAFT, full_name: "Nguyễn Văn An", phone: "0901234567" } }));
    expect(renderToStaticMarkup(createElement(OrderCartPage))).toMatch(/order-place" aria-disabled="true" aria-busy="false"><span>Đặt hàng/);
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
  it("moves a closed day to the next open one and gives the chosen day back when delivery is chosen again", () => {
    const sunday = "2026-12-20", evening = "18-20";
    const late = { ...options, time_slots: [...options.time_slots, { code: evening, label: "18:00 - 20:00" }] };
    const chosen = { ...EMPTY_CHECKOUT_DRAFT, requested_date: sunday, time_slot: evening };
    const wanted = { date: sunday, slot: evening };
    const pickup = reconcileDraft({ ...chosen, fulfillment_method: "PICKUP" }, late, wanted);
    expect([pickup.requested_date, pickup.time_slot]).toEqual(["2026-12-21", options.time_slots[0].code]);
    const delivery = reconcileDraft({ ...pickup, fulfillment_method: "DELIVERY" }, late, wanted);
    expect([delivery.requested_date, delivery.time_slot]).toEqual([sunday, evening]);
    // Ngày đã qua (để app mở qua đêm) thì lấy ngày gần nhất còn nhận được.
    expect(reconcileDraft({ ...chosen, requested_date: "2026-12-01" }, options).requested_date).toBe(options.date_from);
  });
});
