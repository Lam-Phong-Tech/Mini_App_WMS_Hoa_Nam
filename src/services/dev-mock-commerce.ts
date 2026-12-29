/**
 * DEV-only stand-in for the Hoa Nam commerce backend (P1–P7).
 *
 * It applies the server rules written in docs/orders/API_CONTRACT_PV_ORDERS.md
 * and docs/orders/API_BO_SUNG_MOCK.md so the UI can be built before the real
 * endpoints exist: server-side totals, idempotency, validation, order status
 * progression, lookup by code + phone, cancellation and rate limiting.
 *
 * Data lives in this device's localStorage under a DEV key and never leaves
 * the device. It is not used by any non-mock build.
 */
import { CANCEL_REASON_LABELS } from "@/order/order-history";
import { getTierPrice } from "@/order/pricing";
import { createSafeFailure } from "@/services/api-client";
import { needsPaymentCall } from "@/services/order-service";
import {
  ApiEnvelope,
  ApiMeta,
  ApiSuccess,
  FulfillmentOptionsDto,
  LocationDto,
  OrderCancelInput,
  OrderCancelReason,
  OrderLookupInput,
  OrderStatusEventDto,
  ProductDetailDto,
  PublicOrderAcceptedDto,
  PublicOrderDetailDto,
  PublicOrderInput,
  PublicOrderLineDto,
  PublicOrderStatus,
  FulfillmentMethodCode,
  PromotionDto,
  QuoteAcceptedDto,
  QuoteRequestInput,
  VoucherQuoteDto,
  VoucherQuoteInput,
  VariantDto,
  ZaloPhoneDto,
} from "@/types/public-api";

export const DEV_SERVER_STORAGE_KEY = "hn-dev-mock-commerce-v1";

/** Accelerated business clock: minutes after creation for each step. */
export const DEV_STATUS_SCHEDULE: { status: PublicOrderStatus; afterMinutes: number; note: string }[] = [
  { status: "CONFIRMED", afterMinutes: 2, note: "Hoa\u00a0Nam đã gọi xác nhận đơn." },
  { status: "PREPARING", afterMinutes: 5, note: "Kho đang soạn hàng." },
  { status: "SHIPPING", afterMinutes: 10, note: "Đơn đã giao cho đơn vị vận chuyển." },
  { status: "DONE", afterMinutes: 20, note: "Đơn hàng đã hoàn tất." },
];
const PICKUP_SCHEDULE_STATUS: Record<string, PublicOrderStatus> = { SHIPPING: "READY" };
const PICKUP_NOTES: Partial<Record<PublicOrderStatus, string>> = { READY: "Hàng đã sẵn sàng tại điểm nhận." };


const LOOKUP_FAILURE_LIMIT = 5;
const LOOKUP_WINDOW_MS = 60_000;

interface StoredOrder {
  accepted: PublicOrderAcceptedDto;
  /** Raw, unmasked; this record stands in for the server database. */
  full_name: string;
  phone: string;
  address: string | null;
  province_name: string | null;
  ward_name: string | null;
  pickup_point_id: string | null;
  note: string | null;
  items: PublicOrderLineDto[];
  cancelled?: { at: string; reason: string };
}

interface StoredQuote {
  request_id: string;
  intent: "PREORDER" | "CONSULT";
  item_count: number;
  created_at: string;
}

interface ServerState {
  version: 1;
  sequence: number;
  orders: StoredOrder[];
  /** Idempotency-Key → request body fingerprint + response reference. */
  orderKeys: Record<string, { body: string; code: string }>;
  cancelKeys: Record<string, { body: string; code: string }>;
  quoteKeys: Record<string, { body: string; request_id: string }>;
  quotes: StoredQuote[];
}

const emptyState = (): ServerState => ({ version: 1, sequence: 0, orders: [], orderKeys: {}, cancelKeys: {}, quoteKeys: {}, quotes: [] });

export interface DevCommerceStorage {
  read(): string | null;
  write(value: string): void;
}

const browserStorage: DevCommerceStorage = {
  read: () => {
    try { return typeof window === "undefined" ? null : window.localStorage.getItem(DEV_SERVER_STORAGE_KEY); } catch { return null; }
  },
  write: (value) => {
    try { if (typeof window !== "undefined") window.localStorage.setItem(DEV_SERVER_STORAGE_KEY, value); } catch { /* storage full or blocked */ }
  },
};

const hasLocalStorage = (): boolean => {
  try { return typeof window !== "undefined" && Boolean(window.localStorage); } catch { return false; }
};

export const memoryStorage = (): DevCommerceStorage => {
  let value: string | null = null;
  return { read: () => value, write: (next) => { value = next; } };
};

const success = <T>(data: T, meta: ApiMeta = {}): ApiSuccess<T> => ({
  success: true,
  message: "Thành công",
  data,
  meta: { request_id: `dev-${Date.now().toString(36)}`, ...meta },
  error_code: null,
  errors: null,
});

const fail = <T>(code: Parameters<typeof createSafeFailure>[0], errors: Record<string, string[]> | null = null, meta: ApiMeta = {}): ApiEnvelope<T> =>
  createSafeFailure(code, meta, errors);

/* Masking: the lookup response is reachable with a code + phone only, so it
 * returns no more personal data than needed to recognise one's own order. */
export const maskName = (name: string): string => {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) return words[0] ? `${words[0][0]}***` : "***";
  return [...words.slice(0, -1).map((word) => `${word[0]}.`), words[words.length - 1]].join(" ");
};
export const maskPhone = (phone: string): string =>
  phone.length >= 7 ? `${phone.slice(0, 4)}***${phone.slice(-3)}` : "***";
const maskAddress = (address: string | null): string | null => {
  if (!address) return null;
  const parts = address.split(",").map((part) => part.trim()).filter(Boolean);
  // Hide the house number/street, keep ward and province for recognition.
  return parts.length > 2 ? ["***", ...parts.slice(-2)].join(", ") : "***";
};

const normalizePhone = (phone: string): string => {
  const compact = phone.trim().replace(/[\s.()-]/g, "");
  return /^\+84\d{9}$/.test(compact) ? `0${compact.slice(3)}` : compact;
};
const normalizeCode = (code: string): string => code.trim().toUpperCase();

const VALID_REASONS = Object.keys(CANCEL_REASON_LABELS) as OrderCancelReason[];

/**
 * Same rule as the app's getSellable: a variant with its own `price` key uses
 * its own price and tiers, otherwise the product's.
 */
const linePricing = (product: ProductDetailDto | undefined, variant: VariantDto | undefined) =>
  variant && variant.price !== undefined
    ? { price: variant.price ?? null, tiers: variant.price_tiers }
    : { price: product?.price ?? null, tiers: product?.price_tiers };

export interface DevCommerceServerDeps {
  products: ProductDetailDto[];
  options: () => FulfillmentOptionsDto;
  /** Privacy version shown by the quote form (from public config). */
  quotePrivacyVersion: string;
  provinces: LocationDto[];
  wards: Record<string, LocationDto[]>;
  storage?: DevCommerceStorage;
  now?: () => Date;
}

export class DevCommerceServer {
  private readonly deps: DevCommerceServerDeps;
  private readonly storage: DevCommerceStorage;
  private readonly now: () => Date;
  private lookupFailures: number[] = [];

  constructor(deps: DevCommerceServerDeps) {
    this.deps = deps;
    this.storage = deps.storage ?? (hasLocalStorage() ? browserStorage : memoryStorage());
    this.now = deps.now ?? (() => new Date());
  }

  private load(): ServerState {
    try {
      const raw = this.storage.read();
      const parsed = raw ? JSON.parse(raw) as ServerState : null;
      return parsed?.version === 1 && Array.isArray(parsed.orders) ? { ...emptyState(), ...parsed } : this.seed();
    } catch {
      return this.seed();
    }
  }

  private save(state: ServerState) {
    this.storage.write(JSON.stringify(state));
  }

  /** Two sample orders so lookup works on a fresh device (see DEV_DEMO_LOOKUPS). */
  private seed(): ServerState {
    const state = emptyState();
    const now = this.now().getTime();
    const product = this.deps.products.find((item) => item.availability === "IN_STOCK" && typeof item.price === "number");
    if (!product) return state;
    const line = (quantity: number): PublicOrderLineDto => ({
      product_id: product.product_id,
      name: product.name,
      code: product.primary_code ?? product.model ?? null,
      variant_name: null,
      unit: product.unit ?? "Chiếc",
      quantity,
      unit_price: product.price ?? null,
      line_total: typeof product.price === "number" ? product.price * quantity : null,
      pack_size: product.pack_size ?? null,
    });
    DEV_DEMO_LOOKUPS.forEach((demo, index) => {
      const created = new Date(now - demo.ageMinutes * 60_000).toISOString();
      const items = [line(index + 1)];
      const subtotal = items.reduce((sum, item) => sum + (item.line_total ?? 0), 0);
      state.orders.push({
        accepted: {
          order_id: `00000000-0000-4000-9000-d${String(index + 1).padStart(11, "0")}`,
          code: demo.code,
          status: "NEW",
          fulfillment_method: demo.method,
          requested_date: created.slice(0, 10),
          time_slot: "08-12",
          subtotal,
          shipping_fee: demo.method === "DELIVERY" ? 30000 : 0,
          total: subtotal + (demo.method === "DELIVERY" ? 30000 : 0),
          has_unpriced_items: false,
          created_at: created,
        },
        full_name: "Nguyễn Văn Mẫu",
        phone: demo.phone,
        address: demo.method === "DELIVERY" ? "12 Đường Mẫu, Phường Bến Thành, Thành phố Hồ Chí Minh" : null,
        province_name: demo.method === "DELIVERY" ? "Thành phố Hồ Chí Minh" : null,
        ward_name: demo.method === "DELIVERY" ? "Phường Bến Thành" : null,
        pickup_point_id: demo.method === "PICKUP" ? this.deps.options().pickup_points[0]?.id ?? null : null,
        note: null,
        items,
      });
    });
    return state;
  }

  /* Status ---------------------------------------------------------------- */

  private history(order: StoredOrder): OrderStatusEventDto[] {
    const created = Date.parse(order.accepted.created_at);
    const now = this.now().getTime();
    const cancelledAt = order.cancelled ? Date.parse(order.cancelled.at) : Infinity;
    const events: OrderStatusEventDto[] = [{ status: "NEW", at: order.accepted.created_at, note: "Hoa Nam đã nhận đơn." }];
    for (const step of DEV_STATUS_SCHEDULE) {
      const at = created + step.afterMinutes * 60_000;
      if (at > now || at > cancelledAt) break;
      const status = order.accepted.fulfillment_method === "PICKUP" ? PICKUP_SCHEDULE_STATUS[step.status] ?? step.status : step.status;
      events.push({ status, at: new Date(at).toISOString(), note: PICKUP_NOTES[status] ?? (status === "DONE" && order.accepted.fulfillment_method === "PICKUP" ? "Bạn đã nhận hàng." : step.note) });
    }
    if (order.cancelled) events.push({ status: "CANCELLED", at: order.cancelled.at, note: "Bạn đã hủy đơn." });
    return events;
  }

  private detail(order: StoredOrder): PublicOrderDetailDto {
    const history = this.history(order);
    const status = history[history.length - 1].status;
    const options = this.deps.options();
    const point = options.pickup_points.find((item) => item.id === order.pickup_point_id) ?? null;
    return {
      ...order.accepted,
      status,
      time_slot_label: options.time_slots.find((slot) => slot.code === order.accepted.time_slot)?.label ?? null,
      payment_method: order.accepted.fulfillment_method === "DELIVERY" ? "COD" : "AT_STORE",
      recipient_name: maskName(order.full_name),
      recipient_phone: maskPhone(order.phone),
      address: maskAddress(order.address),
      province_name: order.province_name,
      ward_name: order.ward_name,
      pickup_point: point ? { name: point.name, address: point.address, phone: point.phone, open_time: point.open_time, close_time: point.close_time, maps_url: point.maps_url } : null,
      note: order.note,
      items: order.items,
      history,
      can_cancel: status === "NEW" || status === "CONFIRMED",
      cancel_reason: order.cancelled?.reason ?? null,
      updated_at: history[history.length - 1].at,
    };
  }

  /* P1 -------------------------------------------------------------------- */

  getFulfillmentOptions(): ApiEnvelope<FulfillmentOptionsDto> {
    return success(this.deps.options());
  }

  /* P2 -------------------------------------------------------------------- */

  createOrder(input: PublicOrderInput, idempotencyKey: string): ApiEnvelope<PublicOrderAcceptedDto> {
    const state = this.load();
    const body = JSON.stringify(input);
    const previous = state.orderKeys[idempotencyKey];
    if (previous) {
      const order = state.orders.find((item) => item.accepted.code === previous.code);
      return previous.body === body && order ? success(order.accepted, { idempotent_replay: true }) : fail("IDEMPOTENCY_CONFLICT");
    }
    const options = this.deps.options();
    if (input.consent !== true) return fail("CONSENT_REQUIRED");
    if (input.privacy_version !== options.privacy_version) return fail("PRIVACY_VERSION_MISMATCH");

    const limits = options.limits ?? { max_items: 50, max_quantity: 9999 };
    const errors: Record<string, string[]> = {};
    const items: PublicOrderLineDto[] = [];
    if (!input.items.length || input.items.length > limits.max_items) errors.items = [`Đơn có từ 1 đến ${limits.max_items} dòng sản phẩm.`];
    input.items.forEach((item, index) => {
      const product = this.deps.products.find((candidate) => candidate.product_id === item.product_id);
      const variant = this.deps.products.flatMap((candidate) => (candidate.variants ?? []).map((entry) => ({ candidate, entry })))
        .find(({ entry }) => entry.variant_id === item.product_id);
      const sellable = product ?? variant?.candidate;
      const availability = variant ? variant.entry.availability : product?.availability;
      if (!sellable || availability !== "IN_STOCK") {
        errors[`items.${index}.product_id`] = ["Sản phẩm không còn nhận đặt hàng."];
        return;
      }
      if (!Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > limits.max_quantity) {
        errors[`items.${index}.quantity`] = [`Số lượng từ 1 đến ${limits.max_quantity.toLocaleString("vi-VN")}.`];
        return;
      }
      const stock = variant ? variant.entry.stock_quantity : sellable.stock_quantity;
      if (typeof stock === "number" && item.quantity > stock) {
        errors[`items.${index}.quantity`] = [`Kho chỉ còn ${stock.toLocaleString("vi-VN")} ${(variant?.entry.unit ?? sellable.unit ?? "Chiếc").toLocaleLowerCase("vi")}.`];
        return;
      }
      const pricing = linePricing(sellable, variant?.entry);
      const price = getTierPrice(pricing.price, pricing.tiers, item.quantity);
      items.push({
        product_id: item.product_id,
        name: sellable.name,
        code: variant?.entry.primary_code ?? sellable.primary_code ?? sellable.model ?? null,
        variant_name: variant?.entry.variant_name ?? null,
        unit: variant?.entry.unit ?? sellable.unit ?? "Chiếc",
        quantity: item.quantity,
        unit_price: price,
        line_total: price === null ? null : price * item.quantity,
        pack_size: (variant ? variant.entry.pack_size : sellable.pack_size) ?? null,
      });
    });
    if (input.full_name.trim().length < 2) errors.full_name = ["Nhập họ tên người nhận."];
    if (!/^0[35789]\d{8}$/.test(normalizePhone(input.phone))) errors.phone = ["Số điện thoại không hợp lệ."];
    const method = options.methods.find((candidate) => candidate.code === input.fulfillment_method);
    if (!method?.enabled) errors.fulfillment_method = ["Cách nhận hàng không khả dụng."];
    if (input.fulfillment_method === "DELIVERY" && (!input.address || input.address.trim().length < 10)) errors.address = ["Nhập địa chỉ nhận hàng."];
    if (input.fulfillment_method === "DELIVERY" && input.province_code && !this.deps.provinces.some((province) => province.code === input.province_code)) {
      errors.province_code = ["Tỉnh/thành phố không hợp lệ."];
    }
    if (input.requested_date < options.date_from || input.requested_date > options.date_to) errors.requested_date = ["Ngày nhận hàng nằm ngoài khoảng cho phép."];
    const point = options.pickup_points.find((candidate) => candidate.id === input.pickup_point_id);
    if (input.fulfillment_method === "PICKUP" && !point) errors.pickup_point_id = ["Điểm nhận hàng không hợp lệ."];
    if (options.time_slots.length && !options.time_slots.some((slot) => slot.code === input.time_slot)) errors.time_slot = ["Khung giờ không hợp lệ."];
    if (Object.keys(errors).length) return fail("VALIDATION_FAILED", errors);

    const subtotal = items.reduce((sum, line) => sum + (line.line_total ?? 0), 0);
    const baseShippingFee = input.fulfillment_method === "DELIVERY"
      && (options.free_shipping_from === null || subtotal < options.free_shipping_from) ? options.shipping_fee : 0;
    let discount = 0;
    let shippingFee = baseShippingFee;
    const voucherCode = input.voucher_code ? normalizeCode(input.voucher_code) : null;
    if (voucherCode) {
      const priced = this.priceVoucher(voucherCode, subtotal, input.fulfillment_method, baseShippingFee);
      // The voucher was checked by P11 a moment ago; if it no longer applies
      // the order is refused so the customer sees the real total first.
      if ("error" in priced) return fail(priced.error, { voucher_code: [priced.message] });
      discount = priced.quote.discount;
      shippingFee = baseShippingFee - priced.quote.shipping_discount;
    }
    state.sequence += 1;
    const accepted: PublicOrderAcceptedDto = {
      order_id: `00000000-0000-4000-9000-${String(state.sequence).padStart(12, "0")}`,
      code: `PV-${String(state.sequence).padStart(6, "0")}`,
      status: "NEW",
      fulfillment_method: input.fulfillment_method,
      requested_date: input.requested_date,
      time_slot: input.time_slot,
      subtotal,
      shipping_fee: shippingFee,
      ...(discount > 0 ? { discount } : {}),
      ...(voucherCode ? { voucher_code: voucherCode } : {}),
      total: subtotal - discount + shippingFee,
      has_unpriced_items: items.some((line) => line.unit_price === null),
      payment_to_confirm: needsPaymentCall({ subtotal, discount }, options.confirm_payment_from),
      created_at: this.now().toISOString(),
    };
    state.orders.push({
      accepted,
      full_name: input.full_name.trim(),
      phone: normalizePhone(input.phone),
      address: input.address,
      province_name: input.province_name,
      ward_name: input.ward_name ?? null,
      pickup_point_id: input.pickup_point_id,
      note: input.note,
      items,
    });
    state.orderKeys[idempotencyKey] = { body, code: accepted.code };
    this.save(state);
    return success(accepted);
  }

  /* P4 lookup ------------------------------------------------------------- */

  private rateLimited(): number | null {
    const now = this.now().getTime();
    this.lookupFailures = this.lookupFailures.filter((at) => now - at < LOOKUP_WINDOW_MS);
    return this.lookupFailures.length >= LOOKUP_FAILURE_LIMIT
      ? Math.ceil((LOOKUP_WINDOW_MS - (now - this.lookupFailures[0])) / 1000)
      : null;
  }

  private find(state: ServerState, code: string, phone: string): StoredOrder | null {
    return state.orders.find((order) => order.accepted.code === normalizeCode(code) && order.phone === normalizePhone(phone)) ?? null;
  }

  lookupOrder(input: OrderLookupInput): ApiEnvelope<PublicOrderDetailDto> {
    const retryAfter = this.rateLimited();
    if (retryAfter !== null) return fail("RATE_LIMITED", null, { retry_after_seconds: retryAfter });
    const errors: Record<string, string[]> = {};
    if (!/^[A-Z0-9-]{4,32}$/.test(normalizeCode(input.code))) errors.code = ["Mã đơn không hợp lệ."];
    if (!/^0[35789]\d{8}$/.test(normalizePhone(input.phone))) errors.phone = ["Số điện thoại không hợp lệ."];
    if (Object.keys(errors).length) return fail("VALIDATION_FAILED", errors);
    const order = this.find(this.load(), input.code, input.phone);
    if (!order) {
      // Same answer for "no such code" and "wrong phone": no order enumeration.
      this.lookupFailures.push(this.now().getTime());
      return fail("ORDER_NOT_FOUND");
    }
    return success(this.detail(order));
  }

  /* P5 cancel ------------------------------------------------------------- */

  cancelOrder(code: string, input: OrderCancelInput, idempotencyKey: string): ApiEnvelope<PublicOrderDetailDto> {
    const state = this.load();
    const body = JSON.stringify({ code: normalizeCode(code), ...input });
    const previous = state.cancelKeys[idempotencyKey];
    if (previous) {
      const order = state.orders.find((item) => item.accepted.code === previous.code);
      return previous.body === body && order ? success(this.detail(order), { idempotent_replay: true }) : fail("IDEMPOTENCY_CONFLICT");
    }
    if (!VALID_REASONS.includes(input.reason_code)) return fail("VALIDATION_FAILED", { reason_code: ["Chọn lý do hủy đơn."] });
    if (input.note && input.note.length > 500) return fail("VALIDATION_FAILED", { note: ["Ghi chú tối đa 500 ký tự."] });
    const order = this.find(state, code, input.phone);
    if (!order) return fail("ORDER_NOT_FOUND");
    if (!this.detail(order).can_cancel) return fail("ORDER_NOT_CANCELLABLE");
    const reason = CANCEL_REASON_LABELS[input.reason_code] + (input.note?.trim() ? ` – ${input.note.trim()}` : "");
    order.cancelled = { at: this.now().toISOString(), reason };
    state.cancelKeys[idempotencyKey] = { body, code: order.accepted.code };
    this.save(state);
    return success(this.detail(order));
  }

  /* P6/P7 locations ------------------------------------------------------- */

  getProvinces(): ApiEnvelope<LocationDto[]> {
    return success(this.deps.provinces);
  }

  /* P8 Zalo phone token ------------------------------------------------- */

  private usedPhoneTokens = new Set<string>();

  /** Real tokens are single use and expire after 2 minutes; the mock keeps the single use. */
  resolveZaloPhone(token: string): ApiEnvelope<ZaloPhoneDto> {
    if (!token.startsWith(DEV_ZALO_PHONE_TOKEN_PREFIX) || this.usedPhoneTokens.has(token)) return fail("ZALO_TOKEN_INVALID");
    this.usedPhoneTokens.add(token);
    return success({ phone: DEV_ZALO_PROFILE.phone });
  }

  /* P10 promotions / P11 voucher ---------------------------------------- */

  getPromotions(): ApiEnvelope<PromotionDto[]> {
    const now = this.now();
    return success(devPromotions(now).filter((promotion) => !promotion.ends_at || Date.parse(promotion.ends_at) > now.getTime()));
  }

  private priceVoucher(code: string, subtotal: number, method: FulfillmentMethodCode, shippingFee: number):
    { quote: VoucherQuoteDto } | { error: "VOUCHER_INVALID" | "VOUCHER_NOT_APPLICABLE"; message: string } {
    const now = this.now();
    const voucher = DEV_VOUCHERS.find((candidate) => candidate.code === code);
    if (!voucher) return { error: "VOUCHER_INVALID", message: "Mã giảm giá không đúng." };
    const endsAt = devVoucherEnd(voucher, now);
    if (endsAt.getTime() <= now.getTime()) return { error: "VOUCHER_INVALID", message: "Mã giảm giá đã hết hạn." };
    if (voucher.min_subtotal && subtotal < voucher.min_subtotal) {
      return { error: "VOUCHER_NOT_APPLICABLE", message: `Mua thêm ${(voucher.min_subtotal - subtotal).toLocaleString("vi-VN")} ₫ để dùng mã này.` };
    }
    if (voucher.kind === "FREESHIP") {
      if (method !== "DELIVERY") return { error: "VOUCHER_NOT_APPLICABLE", message: "Mã này chỉ áp dụng khi giao hàng tận nơi." };
      if (shippingFee === 0) return { error: "VOUCHER_NOT_APPLICABLE", message: "Đơn của bạn đã được miễn phí giao hàng." };
    }
    const discount = voucher.kind === "PERCENT"
      ? Math.min(Math.floor(subtotal * voucher.value / 100 / 1000) * 1000, voucher.max_discount ?? Number.MAX_SAFE_INTEGER)
      : voucher.kind === "FIXED" ? Math.min(voucher.value, subtotal) : 0;
    const shippingDiscount = voucher.kind === "FREESHIP" ? Math.min(voucher.value, shippingFee) : 0;
    return {
      quote: {
        code: voucher.code,
        title: voucher.title,
        discount,
        shipping_discount: shippingDiscount,
        min_subtotal: voucher.min_subtotal,
        ends_at: endsAt.toISOString(),
      },
    };
  }

  /** P11: price a voucher against the cart, using the same rules as P2. */
  quoteVoucher(input: VoucherQuoteInput): ApiEnvelope<VoucherQuoteDto> {
    const code = normalizeCode(input.code ?? "");
    if (!/^[A-Z0-9-]{3,20}$/.test(code)) return fail("VALIDATION_FAILED", { code: ["Mã có từ 3 đến 20 chữ hoặc số."] });
    if (!input.items.length) return fail("VALIDATION_FAILED", { items: ["Giỏ hàng đang trống."] });
    let subtotal = 0;
    for (const item of input.items) {
      const product = this.deps.products.find((candidate) => candidate.product_id === item.product_id);
      const variant = this.deps.products.flatMap((candidate) => (candidate.variants ?? []).map((entry) => ({ candidate, entry })))
        .find(({ entry }) => entry.variant_id === item.product_id);
      if (!Number.isSafeInteger(item.quantity) || item.quantity < 1) return fail("VALIDATION_FAILED", { items: ["Số lượng không hợp lệ."] });
      const pricing = linePricing(product ?? variant?.candidate, variant?.entry);
      const price = getTierPrice(pricing.price, pricing.tiers, item.quantity);
      subtotal += price === null ? 0 : price * item.quantity;
    }
    const options = this.deps.options();
    const shippingFee = input.fulfillment_method === "DELIVERY"
      && (options.free_shipping_from === null || subtotal < options.free_shipping_from) ? options.shipping_fee : 0;
    const priced = this.priceVoucher(code, subtotal, input.fulfillment_method, shippingFee);
    return "error" in priced ? fail(priced.error, { code: [priced.message] }) : success(priced.quote);
  }

  getWards(provinceCode: string): ApiEnvelope<LocationDto[]> {
    if (!this.deps.provinces.some((province) => province.code === provinceCode)) return fail("RESOURCE_NOT_FOUND");
    return success(this.deps.wards[provinceCode] ?? []);
  }

  /* P3 quote / preorder --------------------------------------------------- */

  createQuoteRequest(input: QuoteRequestInput, idempotencyKey: string): ApiEnvelope<QuoteAcceptedDto> {
    const state = this.load();
    const body = JSON.stringify(input);
    const previous = state.quoteKeys[idempotencyKey];
    if (previous) {
      return previous.body === body
        ? success({ request_id: previous.request_id, status: "RECEIVED" as const }, { idempotent_replay: true })
        : fail("IDEMPOTENCY_CONFLICT");
    }
    if (input.consent !== true) return fail("CONSENT_REQUIRED");
    if (input.privacy_version !== this.deps.quotePrivacyVersion) return fail("PRIVACY_VERSION_MISMATCH");
    const errors: Record<string, string[]> = {};
    input.items.forEach((item, index) => {
      if (!this.deps.products.some((product) => product.product_id === item.product_id)) errors[`items.${index}.product_id`] = ["Sản phẩm không còn hiển thị."];
    });
    if (Object.keys(errors).length) return fail("VALIDATION_FAILED", errors);
    const requestId = `00000000-0000-4000-b000-${String(state.quotes.length + 1).padStart(12, "0")}`;
    state.quotes.push({
      request_id: requestId,
      intent: input.note?.startsWith("[ĐẶT TRƯỚC") ? "PREORDER" : "CONSULT",
      item_count: input.items.length,
      created_at: this.now().toISOString(),
    });
    state.quoteKeys[idempotencyKey] = { body, request_id: requestId };
    this.save(state);
    return success({ request_id: requestId, status: "RECEIVED" as const });
  }
}

/* DEV promotions and vouchers (P10/P11). Sample data, not real campaigns. --- */

interface DevVoucher {
  code: string;
  title: string;
  kind: "PERCENT" | "FIXED" | "FREESHIP";
  value: number;
  max_discount: number | null;
  min_subtotal: number | null;
  /** Days from today until the campaign ends (end of that day, +07:00). */
  ends_in_days: number;
}

export const DEV_VOUCHERS: DevVoucher[] = [
  { code: "HOANAM5", title: "Giảm 5% đơn từ 1.000.000 ₫ (tối đa 200.000 ₫)", kind: "PERCENT", value: 5, max_discount: 200_000, min_subtotal: 1_000_000, ends_in_days: 14 },
  { code: "FREESHIP", title: "Miễn phí giao hàng đơn từ 500.000 ₫", kind: "FREESHIP", value: 1_000_000, max_discount: null, min_subtotal: 500_000, ends_in_days: 30 },
  { code: "THANG8", title: "Mã đã kết thúc (để thử báo lỗi)", kind: "FIXED", value: 50_000, max_discount: null, min_subtotal: null, ends_in_days: -1 },
];

const endOfDayVn = (now: Date, days: number): Date => {
  // 23:59:59 in Vietnam (UTC+7) on today + `days`.
  const vn = new Date(now.getTime() + 7 * 3_600_000);
  vn.setUTCDate(vn.getUTCDate() + days);
  vn.setUTCHours(23, 59, 59, 0);
  return new Date(vn.getTime() - 7 * 3_600_000);
};

const devVoucherEnd = (voucher: DevVoucher, now: Date): Date => endOfDayVn(now, voucher.ends_in_days);

const devPromotions = (now: Date): PromotionDto[] => [
  {
    id: "dev-promo-hoanam5",
    title: "Giảm 5% cho đơn từ 1 triệu",
    subtitle: "Nhập mã HOANAM5 khi đặt hàng, giảm tối đa 200.000 ₫.",
    badge: "-5%",
    starts_at: null,
    ends_at: endOfDayVn(now, 14).toISOString(),
    voucher_code: "HOANAM5",
    link: null,
    tone: "primary",
  },
  {
    id: "dev-promo-carton",
    title: "Mua theo thùng, giá tốt hơn",
    subtitle: "Dụng cụ cầm tay lấy từ 1 thùng giảm thêm 3%.",
    badge: "Giá sỉ",
    starts_at: null,
    ends_at: null,
    voucher_code: null,
    link: { domain: "HAND_TOOLS", q: null, category: null },
    tone: "warm",
  },
  {
    id: "dev-promo-freeship",
    title: "Miễn phí giao hàng",
    subtitle: "Mã FREESHIP cho đơn giao tận nơi từ 500.000 ₫.",
    badge: "Miễn phí ship",
    starts_at: null,
    ends_at: endOfDayVn(now, 30).toISOString(),
    voucher_code: "FREESHIP",
    link: null,
    tone: "success",
  },
];

/** Sample orders available on every fresh DEV device, for trying lookup. */
/** What "Điền nhanh từ Zalo" returns in the DEV preview (no Zalo bridge there). */
export const DEV_ZALO_PROFILE = { name: "Nguyễn Văn An", phone: "0901234567" } as const;
export const DEV_ZALO_PHONE_TOKEN_PREFIX = "DEV-ZALO-";

export const DEV_DEMO_LOOKUPS: { code: string; phone: string; method: "DELIVERY" | "PICKUP"; ageMinutes: number }[] = [
  { code: "PV-900001", phone: "0901234567", method: "DELIVERY", ageMinutes: 12 },
  { code: "PV-900002", phone: "0901234567", method: "PICKUP", ageMinutes: 60 * 26 },
];
