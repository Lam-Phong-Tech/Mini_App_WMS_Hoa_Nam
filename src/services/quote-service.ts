import { createSafeFailure } from "@/services/api-client";
import { cleanLine, cleanParagraph, getNameError, getNoteError, INPUT_LIMITS, PHONE_ERROR } from "@/validation/text-input";
import { PublicApiAdapter } from "@/services/public-api";
import {
  ApiEnvelope,
  ApiFailure,
  QuoteAcceptedDto,
  PublicConfigDto,
  QuoteRequestInput,
  QuoteRequestItemInput,
} from "@/types/public-api";

export interface QuoteDraftInput {
  items: QuoteRequestItemInput[];
  full_name: string;
  phone: string;
  note?: string | null;
  consent: boolean;
  privacy_version: string;
  /** Model codes of out-of-stock products; tagged at the start of the note. */
  preorder_labels?: string[];
}

export type QuoteFieldErrors = Record<string, string[]>;

/** Mã của máy chủ dài 36 ký tự: màn hình ghi 8 ký tự cuối cho dễ đọc, nút sao chép vẫn chép đủ. */
export const getShortRequestId = (requestId: string): string => (requestId.length > 16 ? requestId.replace(/[^\da-z]/gi, "").slice(-8).toUpperCase() : requestId);

export interface QuoteLimits {
  maxItems: number;
  maxQuantity: number | null;
}

export const DEFAULT_QUOTE_LIMITS: QuoteLimits = { maxItems: 20, maxQuantity: null };

export const getQuoteLimits = (config: PublicConfigDto | null | undefined): QuoteLimits => {
  const maxItems = config?.quote_request?.max_items;
  const maxQuantity = config?.quote_request?.max_quantity;
  return {
    maxItems: typeof maxItems === "number" && Number.isInteger(maxItems) && maxItems > 0 ? maxItems : DEFAULT_QUOTE_LIMITS.maxItems,
    maxQuantity: typeof maxQuantity === "number" && Number.isInteger(maxQuantity) && maxQuantity > 0 ? maxQuantity : null,
  };
};

export interface QuoteValidationResult {
  valid: boolean;
  value: QuoteRequestInput | null;
  errors: QuoteFieldErrors;
}

const validationFailure = (errors: QuoteFieldErrors): ApiFailure => ({
  ...createSafeFailure("VALIDATION_ERROR", {}, errors),
  message: "Vui lòng kiểm tra lại thông tin yêu cầu tư vấn.",
});

const PHONE_SEPARATORS = /[\s.()\-]/g;
const UNSUPPORTED_PHONE_CHARACTERS = /[^\d+\s.()\-]/;
const VIETNAMESE_MOBILE_LOCAL = /^0[35789]\d{8}$/;
const VIETNAMESE_MOBILE_CANONICAL = /^\+84[35789]\d{8}$/;

export const normalizeVietnamesePhone = (phone: string): string => {
  const raw = phone.trim();
  if (UNSUPPORTED_PHONE_CHARACTERS.test(raw)) return raw;

  const compact = raw.replace(PHONE_SEPARATORS, "");
  if (compact.startsWith("0")) return `+84${compact.slice(1)}`;
  return compact;
};

/**
 * Validates the value entered in the phone field while keeping the submitted
 * value canonical (+84xxxxxxxxx). The form uses this on blur so feedback is
 * attached to the phone field before the customer submits the request.
 */
export const getVietnamesePhoneValidationError = (phone: string): string | null => {
  const normalized = normalizeVietnamesePhone(phone);
  return (VIETNAMESE_MOBILE_LOCAL.test(phone.trim()) || VIETNAMESE_MOBILE_CANONICAL.test(normalized))
    ? null
    : phone.trim() ? PHONE_ERROR : "Vui lòng nhập số điện thoại.";
};

const normalizeNote = (note: string | null | undefined): string | null => {
  return cleanParagraph(note) || null;
};

const QUOTE_NOTE_MAX = 1_000;

/**
 * P3 has no "preorder" field, so the request note starts with a fixed tag
 * that staff (and later a BE parser) can recognise: "[ĐẶT TRƯỚC: A, B]".
 */
export const getPreorderTag = (labels: string[] | undefined): string | null => {
  const unique = Array.from(new Set((labels ?? []).map((label) => label.trim()).filter(Boolean)));
  return unique.length ? `[ĐẶT TRƯỚC: ${unique.join(", ")}]` : null;
};

export const tagPreorderNote = (note: string | null, labels: string[] | undefined): string | null => {
  const tag = getPreorderTag(labels);
  if (!tag) return note;
  return note ? `${tag}\n${note}` : tag;
};

const normalizeQuoteItems = (items: QuoteRequestItemInput[]): QuoteRequestItemInput[] =>
  items
    .map((item) => ({
      product_id: item.product_id.trim(),
      variant_id: item.variant_id?.trim() || null,
      quantity: item.quantity ?? null,
    }));

/** A canonical, non-sensitive representation used only in memory for idempotency. */
export const getQuoteFingerprint = (input: QuoteRequestInput): string => JSON.stringify({
  ...input,
  items: normalizeQuoteItems(input.items),
  full_name: input.full_name.trim(),
  phone: normalizeVietnamesePhone(input.phone),
  note: normalizeNote(input.note),
  privacy_version: input.privacy_version.trim(),
});

export const validateQuoteDraft = (
  draft: QuoteDraftInput,
  limits: QuoteLimits = DEFAULT_QUOTE_LIMITS,
): QuoteValidationResult => {
  const errors: QuoteFieldErrors = {};
  const fullName = cleanLine(draft.full_name);
  const normalizedPhone = normalizeVietnamesePhone(draft.phone);
  const customerNote = normalizeNote(draft.note);
  const note = tagPreorderNote(customerNote, draft.preorder_labels);
  const noteLimit = QUOTE_NOTE_MAX - (note?.length ?? 0) + (customerNote?.length ?? 0);
  const privacyVersion = draft.privacy_version.trim();
  const items = normalizeQuoteItems(draft.items);
  const itemProductIds = new Set<string>();

  if (!items.length || items.length > limits.maxItems) errors.items = [`Chọn từ 1 đến ${limits.maxItems} sản phẩm.`];
  items.forEach((item, index) => {
    if (!item.product_id) errors[`items.${index}.product_id`] = ["Thiếu sản phẩm cần tư vấn."];
    if (item.product_id && itemProductIds.has(item.product_id)) {
      errors.items = ["Không thể chọn trùng sản phẩm trong một yêu cầu."];
    }
    itemProductIds.add(item.product_id);
    const maxQuantity = limits.maxQuantity ?? 9_999;
    if (item.quantity !== null && item.quantity !== undefined && (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > maxQuantity)) {
      errors[`items.${index}.quantity`] = [`Số lượng cần là số nguyên từ 1 đến ${maxQuantity.toLocaleString("vi-VN")}.`];
    }
  });
  const nameError = getNameError(fullName);
  if (nameError) errors.full_name = [nameError];
  const phoneError = getVietnamesePhoneValidationError(draft.phone);
  if (phoneError) errors.phone = [phoneError];
  const noteError = customerNote ? getNoteError(customerNote, Math.min(INPUT_LIMITS.note, noteLimit)) : null;
  if (noteError) errors.note = [noteError];
  if (draft.consent !== true) errors.consent = ["Bạn cần đồng ý với chính sách dữ liệu."];
  if (!privacyVersion || privacyVersion.length > 64 || !/^[ -~]+$/.test(privacyVersion)) {
    errors.privacy_version = ["Chính sách dữ liệu chưa sẵn sàng."];
  }

  const valid = Object.keys(errors).length === 0;
  return {
    valid,
    value: valid
      ? {
          items,
          full_name: fullName,
          phone: normalizedPhone,
          note,
          consent: true,
          privacy_version: privacyVersion,
        }
      : null,
    errors,
  };
};

export const generateIdempotencyKey = (): string => {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789._~-";
  const bytes = new Uint8Array(24);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else bytes.fill(Date.now() % 255);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
};

/** Keeps a key per canonical payload for the life of the app session. */
export const createQuoteIdempotencyKeyTracker = (createKey: () => string = generateIdempotencyKey) => {
  const keysByFingerprint = new Map<string, string>();

  return {
    getKey(input: QuoteRequestInput): string {
      const fingerprint = getQuoteFingerprint(input);
      const existing = keysByFingerprint.get(fingerprint);
      if (existing) return existing;
      const key = createKey();
      keysByFingerprint.set(fingerprint, key);
      return key;
    },
    /** Máy chủ báo khóa này đã dùng cho nội dung khác: lần gửi sau phải có khóa mới, nếu không sẽ lỗi mãi. */
    forget(input: QuoteRequestInput): void {
      keysByFingerprint.delete(getQuoteFingerprint(input));
    },
  };
};

/** Sends once; after a 15-second transport timeout the customer explicitly retries. */
export const submitQuoteWithRetry = async (
  api: PublicApiAdapter,
  draft: QuoteDraftInput,
  idempotencyKey: string,
  limits: QuoteLimits = DEFAULT_QUOTE_LIMITS,
): Promise<ApiEnvelope<QuoteAcceptedDto>> => {
  const validation = validateQuoteDraft(draft, limits);
  if (!validation.valid || !validation.value) return validationFailure(validation.errors);
  if (!/^[A-Za-z0-9._~-]{16,128}$/.test(idempotencyKey)) {
    return validationFailure({ idempotency_key: ["Idempotency-Key chưa hợp lệ."] });
  }

  return sendQuotePayload(api, validation.value, idempotencyKey);
};

/**
 * Sends a previously validated submission again without rebuilding it from the
 * current form or config.  This is deliberately separate from
 * `submitQuoteWithRetry`: a customer retry after a timeout must retain the
 * original item order, privacy version and Idempotency-Key, even if the
 * public config changed while the first response was in flight.
 */
export const retryQuoteSubmission = async (
  api: PublicApiAdapter,
  payload: QuoteRequestInput,
  idempotencyKey: string,
): Promise<ApiEnvelope<QuoteAcceptedDto>> => {
  if (!/^[A-Za-z0-9._~-]{16,128}$/.test(idempotencyKey)) {
    return validationFailure({ idempotency_key: ["Idempotency-Key chưa hợp lệ."] });
  }
  return sendQuotePayload(api, payload, idempotencyKey);
};

const sendQuotePayload = async (
  api: PublicApiAdapter,
  payload: QuoteRequestInput,
  idempotencyKey: string,
): Promise<ApiEnvelope<QuoteAcceptedDto>> => {
  try {
    return await api.createQuoteRequest(payload, idempotencyKey);
  } catch {
    return createSafeFailure("UPSTREAM_UNAVAILABLE", { transport_error: true });
  }
};

export const createQuoteSubmissionGuard = () => {
  let inFlight: Promise<ApiEnvelope<QuoteAcceptedDto>> | null = null;

  const run = (request: () => Promise<ApiEnvelope<QuoteAcceptedDto>>) => {
    if (inFlight) return inFlight;
    inFlight = request();
    inFlight.then(
      () => { inFlight = null; },
      () => { inFlight = null; },
    );
    return inFlight;
  };

  return {
    submit: (
      api: PublicApiAdapter,
      draft: QuoteDraftInput,
      idempotencyKey: string,
      limits: QuoteLimits = DEFAULT_QUOTE_LIMITS,
    ): Promise<ApiEnvelope<QuoteAcceptedDto>> => {
      return run(() => submitQuoteWithRetry(api, draft, idempotencyKey, limits));
    },
    retry: (
      api: PublicApiAdapter,
      payload: QuoteRequestInput,
      idempotencyKey: string,
    ): Promise<ApiEnvelope<QuoteAcceptedDto>> => {
      return run(() => retryQuoteSubmission(api, payload, idempotencyKey));
    },
  };
};
