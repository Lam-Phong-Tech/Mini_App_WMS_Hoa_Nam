import { createSafeFailure, formatRetryWait } from "@/services/api-client";
import { PublicApiAdapter } from "@/services/public-api";
import { getVietnamesePhoneValidationError } from "@/services/quote-service";
import { cleanLine, cleanParagraph, getAddressError, getNameError, getNoteError, INPUT_LIMITS, PHONE_ERROR } from "@/validation/text-input";
import {
  ApiEnvelope,
  ApiFailure,
  FulfillmentMethodCode,
  FulfillmentOptionsDto,
  PickupPointDto,
  PublicAvailability,
  PublicOrderAcceptedDto,
  PublicOrderInput,
  TimeSlotDto,
  VoucherQuoteDto,
} from "@/types/public-api";

/* Purchase mode ------------------------------------------------------------ */

/**
 * Only IN_STOCK items enter the cart and P2. PREORDER items keep using the
 * existing quote request (P3) so the customer can leave details for later.
 */
export type PurchaseMode = "order" | "preorder";
export const getPurchaseMode = (availability: PublicAvailability): PurchaseMode =>
  availability === "IN_STOCK" ? "order" : "preorder";

/** Default selling unit until the customer confirms "chiếc"/"thùng" per SKU. */
export const DEFAULT_ORDER_UNIT = "Chiếc";
/** Biên bản 11/12 chốt đơn vị chính là "Chiếc"; máy chủ đang ghi "cái" cho cùng nghĩa. "Bộ" thì giữ nguyên. */
export const getOrderUnit = (unit: string | null | undefined): string => {
  const text = unit?.trim();
  return !text || text.toLocaleLowerCase("vi") === "cái" ? DEFAULT_ORDER_UNIT : text;
};

/* Idempotency -------------------------------------------------------------- */

/** P2 accepts 16–128 characters of `A-Z a-z 0-9 - _ . :` (no `~`). */
export const ORDER_IDEMPOTENCY_KEY = /^[A-Za-z0-9\-_.:]{16,128}$/;
// 64 symbols, so `byte & 63` picks each one with equal probability.
const ORDER_KEY_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export const generateOrderIdempotencyKey = (length = 32): string => {
  const bytes = new Uint8Array(length);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let index = 0; index < length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  return `pv-${Array.from(bytes, (byte) => ORDER_KEY_ALPHABET[byte & 63]).join("")}`;
};

/** Canonical form of a validated payload, kept in memory only. */
export const getOrderFingerprint = (input: PublicOrderInput): string => JSON.stringify({
  ...input,
  items: [...input.items].sort((first, second) => first.product_id.localeCompare(second.product_id)),
});

export interface OrderAttempt { payload: PublicOrderInput; key: string }

/** One key per identical order, so the same order sent twice (double tap, retry
 * after timeout, app reopened) is created only once. The payload is kept with its
 * key: the server refuses a known key with a different body, even a reordered one.
 * `recall` finds the key of an order sent before the app was closed. */
export const createOrderIdempotencyKeyTracker = (
  createKey: () => string = generateOrderIdempotencyKey,
  recall: (fingerprint: string) => { key: string; items: string[] } | null = () => null,
) => {
  const attempts = new Map<string, OrderAttempt>();
  return {
    getAttempt(input: PublicOrderInput): OrderAttempt {
      const fingerprint = getOrderFingerprint(input);
      const existing = attempts.get(fingerprint);
      if (existing) return existing;
      const sent = recall(fingerprint);
      const attempt = sent
        ? { key: sent.key, payload: { ...input, items: [...input.items].sort((first, second) => sent.items.indexOf(first.product_id) - sent.items.indexOf(second.product_id)) } }
        : { key: createKey(), payload: input };
      attempts.set(fingerprint, attempt);
      return attempt;
    },
    /** After IDEMPOTENCY_CONFLICT the payload must get a fresh key. */
    forget(input: PublicOrderInput): void {
      attempts.delete(getOrderFingerprint(input));
    },
  };
};

/* Draft validation --------------------------------------------------------- */

export interface OrderLineDraft {
  /** Sellable SKU id expected by P2. */
  product_id: string;
  quantity: number;
  /** Public App PV price at the time it was shown, or null ("Liên hệ"). */
  unit_price: number | null;
  /** Số còn trong kho ở lần đọc gần nhất, để chặn trước khi gửi; máy chủ vẫn là nơi kiểm cuối cùng. */
  stock?: number | null;
  unit?: string;
}

export interface OrderDraft {
  lines: OrderLineDraft[];
  full_name: string;
  phone: string;
  fulfillment_method: FulfillmentMethodCode;
  pickup_point_id?: string | null;
  address?: string | null;
  province_code?: string | null;
  province_name?: string | null;
  district_name?: string | null;
  /** Ward/commune (2-level administration). */
  ward_name?: string | null;
  /**
   * The checkout collects province + ward + street separately (P6/P7
   * available): all three are required and `address` is the street only.
   * Without it `address` is one free-text line, as before.
   */
  structured_address?: boolean;
  requested_date: string;
  time_slot?: string | null;
  note?: string | null;
  consent: boolean;
  zalo_user_id?: string | null;
  zalo_name?: string | null;
  /** Only a code P11 has just accepted for this cart. */
  voucher_code?: string | null;
}

export interface OrderLimits {
  maxItems: number;
  maxQuantity: number;
}

/** Used until P1 sends `limits`. 50 loại mỗi đơn: chủ dự án chọn ngày 29/12/2026. */
export const DEFAULT_ORDER_LIMITS: OrderLimits = { maxItems: 50, maxQuantity: 9_999 };

/** Đơn từ mức này vẫn gửi được, nhưng Hoa Nam gọi chốt thanh toán (chủ dự án chọn ngày 29/12/2026). Máy chủ gửi `confirm_payment_from` thì theo máy chủ. */
export const DEFAULT_CONFIRM_PAYMENT_FROM = 50_000_000;

/** Tính trên tiền hàng đã trừ giảm giá, chưa gồm phí giao. Món chờ báo giá chưa có tiền nên chưa được cộng. */
export const needsPaymentCall = (
  { subtotal, discount = 0 }: { subtotal: number; discount?: number },
  from: number | null = DEFAULT_CONFIRM_PAYMENT_FROM,
): boolean => from !== null && subtotal - discount >= from;

/** Field keys match the P2 `errors` keys so server errors land on the same inputs. */
export type OrderFieldErrors = Record<string, string[]>;

export interface OrderValidationResult {
  valid: boolean;
  value: PublicOrderInput | null;
  errors: OrderFieldErrors;
}

const optionalText = (value: string | null | undefined): string | null => {
  const text = (value ?? "").replace(/\r\n?/g, "\n").trim();
  return text || null;
};

/** P2 example uses the local form (0912345678). Single place to change if BE
 * asks for +84 instead. Returns the input unchanged when it is not a mobile. */
export const toOrderPhone = (phone: string): string => {
  const compact = phone.trim().replace(/[\s.()-]/g, "");
  if (/^\+84[35789]\d{8}$/.test(compact)) return `0${compact.slice(3)}`;
  return compact;
};

/** Monday-first `open_days` flags checked against a YYYY-MM-DD date. */
export const isPickupOpenOn = (point: PickupPointDto, isoDate: string): boolean => {
  const date = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return false;
  const mondayFirstIndex = (date.getUTCDay() + 6) % 7;
  return point.open_days[mondayFirstIndex] === "1";
};

/** "08:00 - 12:00" đổi ra phút trong ngày; không phải một khoảng giờ thì trả null. */
const toClockRange = (text: string): [number, number] | null => {
  const found = /(\d{1,2})[:h](\d{2})\D+(\d{1,2})[:h](\d{2})/.exec(text);
  if (!found) return null;
  const [from, to] = [Number(found[1]) * 60 + Number(found[2]), Number(found[3]) * 60 + Number(found[4])];
  return from < to ? [from, to] : null;
};

/** Khung giờ khách chọn được. Nhận tại cửa hàng thì bỏ khung nằm trọn ngoài giờ mở cửa: đã chọn được là tới nơi có người. */
export const getTimeSlots = (options: FulfillmentOptionsDto, method: FulfillmentMethodCode, pickupPointId: string | null | undefined): TimeSlotDto[] => {
  const point = method === "PICKUP" ? options.pickup_points.find((item) => item.id === pickupPointId) : null;
  const open = point ? toClockRange(`${point.open_time?.slice(0, 5)} - ${point.close_time?.slice(0, 5)}`) : null;
  if (!open) return options.time_slots;
  const usable = options.time_slots.filter((slot) => {
    const range = toClockRange(slot.label);
    return !range || (range[0] < open[1] && range[1] > open[0]);
  });
  return usable.length ? usable : options.time_slots;
};

const isIsoDate = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

export const validateOrderDraft = (
  draft: OrderDraft,
  options: FulfillmentOptionsDto,
  limits: OrderLimits = DEFAULT_ORDER_LIMITS,
): OrderValidationResult => {
  const errors: OrderFieldErrors = {};
  const add = (field: string, message: string) => { errors[field] = [message]; };

  const lines = draft.lines.map((line) => ({ ...line, product_id: line.product_id.trim() }));
  if (!lines.length) add("items", "Chọn ít nhất một sản phẩm.");
  else if (lines.length > limits.maxItems) add("items", `Mỗi đơn có tối đa ${limits.maxItems} sản phẩm. Vui lòng bỏ bớt ${lines.length - limits.maxItems} sản phẩm.`);
  const seen = new Set<string>();
  lines.forEach((line, index) => {
    if (!line.product_id) add(`items.${index}.product_id`, "Thiếu sản phẩm.");
    else if (seen.has(line.product_id)) add("items", "Mỗi sản phẩm chỉ xuất hiện một lần trong đơn.");
    seen.add(line.product_id);
    if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > limits.maxQuantity) {
      add(`items.${index}.quantity`, line.quantity > limits.maxQuantity ? `Số lượng tối đa là ${limits.maxQuantity.toLocaleString("vi-VN")}.` : "Số lượng phải từ 1 trở lên.");
    } else if (typeof line.stock === "number" && line.stock > 0 && line.quantity > line.stock) {
      add(`items.${index}.quantity`, `Kho chỉ còn ${line.stock.toLocaleString("vi-VN")} ${getOrderUnit(line.unit).toLocaleLowerCase("vi")}.`);
    }
  });

  const fullName = cleanLine(draft.full_name);
  const nameError = getNameError(fullName);
  if (nameError) add("full_name", nameError);
  // Ô còn trống thì nhắc nhập; đã gõ mà sai mới giải thích định dạng.
  if (!draft.phone.trim()) add("phone", "Vui lòng nhập số điện thoại.");
  else if (getVietnamesePhoneValidationError(draft.phone)) add("phone", PHONE_ERROR);

  const method = options.methods.find((candidate) => candidate.code === draft.fulfillment_method);
  if (!method?.enabled) add("fulfillment_method", "Cách nhận hàng này hiện không khả dụng.");

  const street = cleanLine(draft.address) || null;
  const provinceName = optionalText(draft.province_name);
  const wardName = cleanLine(draft.ward_name) || null;
  const address = draft.structured_address
    ? [street, wardName, provinceName].filter(Boolean).join(", ") || null
    : street;
  const pickupPoint = draft.fulfillment_method === "PICKUP"
    ? options.pickup_points.find((point) => point.id === draft.pickup_point_id) ?? null
    : null;
  if (draft.fulfillment_method === "DELIVERY" && draft.structured_address) {
    const hasProvince = Boolean(optionalText(draft.province_code) && provinceName);
    if (!hasProvince) add("province_code", "Vui lòng chọn tỉnh, thành phố.");
    // Ô phường, xã còn khóa cho tới khi chọn tỉnh: chỉ báo lỗi khi khách đã sửa được nó.
    else if (!wardName || getAddressError(wardName, 2, INPUT_LIMITS.ward)) add("ward_name", "Vui lòng chọn phường, xã.");
    const streetError = street ? getAddressError(street, 5, INPUT_LIMITS.street) : "Vui lòng nhập số nhà, tên đường.";
    if (streetError) add("address", streetError);
  } else if (draft.fulfillment_method === "DELIVERY") {
    const addressError = address && address.length >= 10
      ? getAddressError(address, 10, INPUT_LIMITS.freeAddress)
      : "Vui lòng nhập đủ số nhà, tên đường, phường xã và tỉnh thành.";
    if (addressError) add("address", addressError);
    if (optionalText(draft.province_code) && !optionalText(draft.province_name)) add("province_name", "Vui lòng chọn tỉnh, thành phố.");
  } else if (draft.fulfillment_method === "PICKUP" && !pickupPoint) {
    add("pickup_point_id", "Chọn điểm nhận hàng.");
  }

  const requestedDate = draft.requested_date.trim();
  if (!isIsoDate(requestedDate) || requestedDate < options.date_from || requestedDate > options.date_to) {
    add("requested_date", "Chọn ngày nhận trong khoảng cho phép.");
  } else if (pickupPoint && !isPickupOpenOn(pickupPoint, requestedDate)) {
    add("requested_date", "Điểm nhận hàng không mở cửa vào ngày này.");
  }

  const timeSlot = optionalText(draft.time_slot);
  const slots = getTimeSlots(options, draft.fulfillment_method, draft.pickup_point_id);
  if (slots.length && !slots.some((slot) => slot.code === timeSlot)) {
    add("time_slot", options.time_slots.some((slot) => slot.code === timeSlot) ? "Cửa hàng không mở cửa vào giờ này." : "Chọn khung giờ nhận hàng.");
  }

  const note = cleanParagraph(draft.note) || null;
  const noteError = note ? getNoteError(note) : null;
  if (noteError) add("note", noteError);
  if (draft.consent !== true) add("consent", "Bạn cần đồng ý với chính sách dữ liệu để đặt hàng.");

  const valid = Object.keys(errors).length === 0;
  if (!valid) return { valid, value: null, errors };

  const isDelivery = draft.fulfillment_method === "DELIVERY";
  const value: PublicOrderInput = {
    items: lines.map((line) => ({ product_id: line.product_id, quantity: line.quantity })),
    full_name: fullName,
    phone: toOrderPhone(draft.phone),
    fulfillment_method: draft.fulfillment_method,
    pickup_point_id: isDelivery ? null : pickupPoint?.id ?? null,
    address: isDelivery ? address : null,
    province_code: isDelivery ? optionalText(draft.province_code) : null,
    province_name: isDelivery ? optionalText(draft.province_name) : null,
    district_name: isDelivery ? optionalText(draft.district_name) : null,
    ...(isDelivery && wardName ? { ward_name: wardName } : {}),
    requested_date: requestedDate,
    time_slot: timeSlot,
    note,
    // Optional: sent only when already known, never requested for ordering.
    ...(optionalText(draft.zalo_user_id) ? { zalo_user_id: optionalText(draft.zalo_user_id) } : {}),
    ...(optionalText(draft.zalo_name) ? { zalo_name: optionalText(draft.zalo_name) } : {}),
    ...(optionalText(draft.voucher_code) ? { voucher_code: optionalText(draft.voucher_code)?.toUpperCase() } : {}),
    consent: true,
    privacy_version: options.privacy_version,
  };
  return { valid, value, errors };
};

/* Estimate ------------------------------------------------------------------ */

export interface OrderEstimate {
  subtotal: number;
  /** Goods discount from an accepted voucher. */
  discount: number;
  /** Shipping after any voucher. */
  shippingFee: number;
  total: number;
  /** Some lines have no public price; the server confirms the real amount. */
  hasUnpricedItems: boolean;
  /** Always true: the P2 response is the only authoritative total. */
  isEstimate: true;
}

/** Client-side preview using the same rules as P2 (fee for DELIVERY only,
 * free from `free_shipping_from`). Never sent to the server. */
export const estimateOrderTotals = (
  lines: Pick<OrderLineDraft, "quantity" | "unit_price">[],
  method: FulfillmentMethodCode,
  options: Pick<FulfillmentOptionsDto, "shipping_fee" | "free_shipping_from">,
  voucher?: Pick<VoucherQuoteDto, "discount" | "shipping_discount"> | null,
): OrderEstimate => {
  let subtotal = 0;
  let hasUnpricedItems = false;
  lines.forEach((line) => {
    if (typeof line.unit_price === "number") subtotal += line.unit_price * line.quantity;
    else hasUnpricedItems = true;
  });
  const baseShipping = lines.length && method === "DELIVERY"
    && (options.free_shipping_from === null || subtotal < options.free_shipping_from) ? options.shipping_fee : 0;
  const discount = voucher ? Math.min(voucher.discount, subtotal) : 0;
  const shippingFee = Math.max(0, baseShipping - (voucher?.shipping_discount ?? 0));
  return { subtotal, discount, shippingFee, total: subtotal - discount + shippingFee, hasUnpricedItems, isEstimate: true };
};

/* Submission --------------------------------------------------------------- */

const validationFailure = (errors: OrderFieldErrors): ApiFailure => ({
  ...createSafeFailure("VALIDATION_FAILED", {}, errors),
  message: "Vui lòng kiểm tra lại thông tin đặt hàng.",
});

const sendOrder = async (
  api: PublicApiAdapter,
  payload: PublicOrderInput,
  idempotencyKey: string,
): Promise<ApiEnvelope<PublicOrderAcceptedDto>> => {
  if (!ORDER_IDEMPOTENCY_KEY.test(idempotencyKey)) {
    return validationFailure({ idempotency_key: ["Chưa tạo được đơn. Vui lòng bấm đặt hàng lại."] });
  }
  try {
    return await api.createOrder(payload, idempotencyKey);
  } catch {
    return createSafeFailure("UPSTREAM_UNAVAILABLE", { transport_error: true });
  }
};

/**
 * Serialises submissions: a second tap while a request is in flight gets the
 * same promise instead of a second POST. `retry` resends the exact payload
 * and key of a previous attempt (never rebuilt from the form), so a retry
 * after a timeout returns the order the server may already have created.
 */
export const createOrderSubmission = () => {
  let inFlight: Promise<ApiEnvelope<PublicOrderAcceptedDto>> | null = null;
  const run = (request: () => Promise<ApiEnvelope<PublicOrderAcceptedDto>>) => {
    if (inFlight) return inFlight;
    const current = request();
    inFlight = current;
    const clear = () => { if (inFlight === current) inFlight = null; };
    current.then(clear, clear);
    return current;
  };
  return {
    submit: (
      api: PublicApiAdapter,
      draft: OrderDraft,
      options: FulfillmentOptionsDto,
      idempotencyKey: string,
      limits: OrderLimits = DEFAULT_ORDER_LIMITS,
    ) => run(async () => {
      const validation = validateOrderDraft(draft, options, limits);
      if (!validation.valid || !validation.value) return validationFailure(validation.errors);
      return sendOrder(api, validation.value, idempotencyKey);
    }),
    retry: (api: PublicApiAdapter, payload: PublicOrderInput, idempotencyKey: string) =>
      run(() => sendOrder(api, payload, idempotencyKey)),
  };
};

/* Failure handling ---------------------------------------------------------- */

export type OrderFailureKind =
  /** Show `fieldErrors` on the matching inputs. */
  | "fields"
  /** Reload P1 and ask for consent again with the new privacy version. */
  | "consent"
  /** Same key, different body: build a new key and let the customer review. */
  | "conflict"
  /** Ordering is switched off: offer the quote request with the same items. */
  | "disabled"
  /** Wait `retryAfterSeconds` before trying again. */
  | "rate-limited"
  /** No reliable answer: the order may exist. Retry with the SAME key. */
  | "network"
  | "unknown"
  /** Đơn trước có thể đã tới nơi mà đơn này khác nội dung: hỏi khách trước khi gửi thêm. */
  | "unsure";

export interface OrderFailureAction {
  kind: OrderFailureKind;
  message: string;
  fieldErrors: OrderFieldErrors;
  retryAfterSeconds: number | null;
}

/** Lỗi máy chủ báo cho từng dòng (`items.0.product_id`): đổi số thứ tự thành khóa của dòng để hiện đúng chỗ. */
export const getLineErrors = (errors: OrderFieldErrors, lineKeys: readonly string[]): Record<string, string> =>
  Object.entries(errors).reduce<Record<string, string>>((found, [field, messages]) => {
    const key = lineKeys[Number(/^items\.(\d+)\./.exec(field)?.[1] ?? -1)];
    if (key && messages[0] && !found[key]) found[key] = messages[0];
    return found;
  }, {});

export const classifyOrderFailure = (failure: ApiFailure): OrderFailureAction => {
  const base = { fieldErrors: {}, retryAfterSeconds: null };
  switch (failure.error_code) {
    case "VALIDATION_FAILED":
    case "VALIDATION_ERROR":
    case "PRODUCT_NOT_AVAILABLE":
    case "PRODUCT_NOT_FOUND": {
      const fieldErrors = failure.errors ?? {};
      const soldOut = failure.error_code.startsWith("PRODUCT") || Object.keys(fieldErrors).some((field) => /^items\.\d+\.product_id$/.test(field));
      return { ...base, kind: "fields", fieldErrors, message: soldOut
        ? "Có sản phẩm vừa hết hàng hoặc ngừng bán. Vui lòng xem lại giỏ."
        : "Có thông tin chưa đúng. Vui lòng xem lại các ô báo đỏ." };
    }
    case "VOUCHER_INVALID":
    case "VOUCHER_NOT_APPLICABLE":
      return { ...base, kind: "fields", fieldErrors: { voucher_code: failure.errors?.voucher_code ?? ["Mã giảm giá không còn áp dụng."] }, message: "Mã giảm giá không còn áp dụng cho đơn này. Hãy bỏ mã hoặc chọn mã khác rồi đặt lại." };
    case "CONSENT_REQUIRED":
    case "PRIVACY_VERSION_MISMATCH":
      return { ...base, kind: "consent", message: "Chính sách dữ liệu vừa được cập nhật. Vui lòng đọc và đồng ý lại để đặt hàng." };
    case "IDEMPOTENCY_CONFLICT":
    case "IDEMPOTENCY_KEY_INVALID":
    case "IDEMPOTENCY_KEY_REQUIRED":
      return { ...base, kind: "conflict", message: "Đơn hàng đã thay đổi so với lần gửi trước. Vui lòng kiểm tra và gửi lại." };
    case "FEATURE_DISABLED":
    case "MAINTENANCE":
      return { ...base, kind: "disabled", message: "Đặt hàng trực tuyến đang tạm dừng. Bạn có thể gửi yêu cầu tư vấn với các sản phẩm đã chọn." };
    case "RATE_LIMITED":
    case "RATE_LIMIT_EXCEEDED": {
      const seconds = failure.meta.retry_after_seconds ?? null;
      return { ...base, kind: "rate-limited", retryAfterSeconds: seconds, message: `Bạn thao tác hơi nhanh. Vui lòng thử lại sau ${seconds ? `khoảng ${formatRetryWait(seconds)}` : "ít phút"}.` };
    }
    case "UPSTREAM_UNAVAILABLE":
    case "SERVICE_UNAVAILABLE":
      return { ...base, kind: "network", message: "Chưa gửi được đơn. Kiểm tra mạng rồi bấm “Thử lại”, đơn sẽ không bị tạo trùng." };
    default:
      return { ...base, kind: "unknown", message: "Không gửi được đơn hàng lúc này. Vui lòng thử lại hoặc gọi hotline." };
  }
};
