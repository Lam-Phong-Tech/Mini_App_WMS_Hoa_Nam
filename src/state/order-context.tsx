import { createContext, Dispatch, ReactNode, SetStateAction, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { isOrderingLive, rememberOrdering } from "@/config/ordering";
import { addCartLine, canOrderSellable, CART_STORAGE_KEY, CartLine, cartLineKey, getCartCount, getMaxQuantity, getSellable, isCartFull, isOwnSkuLine, parseStoredCart, refreshCartLines, serializeCart, restoreCartLine, updateCartQuantity } from "@/order/cart-model";
import { MAX_ORDER_HISTORY, ORDER_HISTORY_STORAGE_KEY, OrderHistoryEntry, OrderHistoryLine, parseOrderHistory, serializeOrderHistory, upsertOrderHistory } from "@/order/order-history";
import { FulfillmentMethodCode, isApiSuccess, ProductCardDto, PublicOrderAcceptedDto, ProductDetailDto, PublicOrderDetailDto, VariantDto } from "@/types/public-api";
import { CART_CHOICES_STORAGE_KEY, CartChoices, parseCartChoices, serializeCartChoices } from "@/order/cart-choices";
import { hashOrder, readOpenOrder, writeOpenOrder } from "@/order/open-order";
import { parseSavedRecipient, SAVED_RECIPIENT_STORAGE_KEY, SavedRecipient, serializeSavedRecipient } from "@/order/saved-recipient";
import { useAppContext } from "@/state/app-context";
import { createOrderIdempotencyKeyTracker, createOrderSubmission } from "@/services/order-service";
import { createSafeFailure } from "@/services/api-client";
import { lookupProducts, mapInBatches } from "@/services/product-lookup";
import { getProductDisplayName } from "@/catalogue/catalogue-utils";
import { getProductModelLabel } from "@/catalogue/product-identity";

/**
 * Duplicate-order guard for the whole app session. It outlives the
 * checkout screen: a customer who leaves after a timeout and comes back with
 * the same order resends it under the SAME Idempotency-Key, so the server can
 * return the order it may already have created instead of making a second.
 * An order still unanswered when the app closes is recalled through `open-order`.
 */
export interface CheckoutSession {
  submission: ReturnType<typeof createOrderSubmission>;
  keys: ReturnType<typeof createOrderIdempotencyKeyTracker>;
}
export const createCheckoutSession = (): CheckoutSession => ({
  submission: createOrderSubmission(),
  keys: createOrderIdempotencyKeyTracker(undefined, (fingerprint) => {
    const open = readOpenOrder();
    return open?.hash === hashOrder(fingerprint) ? open : null;
  }),
});

/** Recipient fields typed on the checkout screen. Kept in RAM; stored only
 * when the customer ticks "Lưu thông tin cho lần đặt sau" (SavedRecipient). */
export interface CheckoutDraft {
  full_name: string;
  phone: string;
  fulfillment_method: FulfillmentMethodCode;
  pickup_point_id: string;
  /** Street and house number when the province/ward pickers are available, else the full address. */
  address: string;
  province_code: string;
  province_name: string;
  ward_name: string;
  requested_date: string;
  time_slot: string;
  note: string;
  consent: boolean;
  /** Voucher typed or picked at checkout; re-checked with P11 on every change. */
  voucher_code?: string;
}

export const EMPTY_CHECKOUT_DRAFT: CheckoutDraft = {
  full_name: "", phone: "", fulfillment_method: "DELIVERY", pickup_point_id: "", address: "",
  province_code: "", province_name: "", ward_name: "", requested_date: "", time_slot: "", note: "", consent: false,
};

/** What the receipt screen shows after P2 accepted an order (RAM only). */
export interface OrderReceipt {
  order: PublicOrderAcceptedDto;
  lines: CartLine[];
  recipient: { full_name: string; phone: string; place: string; slotLabel: string | null };
}

export interface ReorderResult {
  added: number;
  kept: number;
  /** Món hết hàng hoặc ngừng bán, theo lời máy chủ. Có mã thì nêu được tên món. */
  skipped: Array<{ label: string | null }>;
  /** Món chưa hỏi được máy chủ (mất mạng, máy chủ lỗi): thử lại là được, không phải hết hàng. */
  failed: number;
  /** Món kho còn ít hơn số của đơn cũ: giỏ lấy hết số còn lại, và phải nói ra. */
  limited?: string[];
  /** Món còn bán nhưng giỏ đã đủ số loại cho một đơn. */
  full?: number;
}

interface OrderCartContextValue {
  lines: CartLine[];
  count: number;
  /** DEV mock catalogue: every order stays on the device. */
  mockMode: boolean;
  add: (product: ProductCardDto, quantity?: number, variant?: VariantDto | null) => boolean;
  updateQuantity: (key: string, quantity: number) => void;
  remove: (key: string) => void;
  /** "Hoàn tác": puts a removed line back at its place. */
  restore: (line: CartLine, index: number) => void;
  /** Re-reads public prices/availability. Returns the old price of every line whose price changed, by line key. */
  refresh: () => Promise<Record<string, number | null>>;
  draft: CheckoutDraft;
  setDraft: Dispatch<SetStateAction<CheckoutDraft>>;
  /** Same object until an order is accepted (see CheckoutSession). */
  getCheckoutSession: () => CheckoutSession;
  receipts: OrderReceipt[];
  /** Records an accepted order and empties the cart. */
  complete: (receipt: OrderReceipt) => void;
  /** Order codes placed or looked up on this device (no personal data). */
  history: OrderHistoryEntry[];
  /** Phone used for an order this session (RAM only), to look it up again. */
  phoneFor: (code: string) => string | null;
  /** Số đã lưu để thử cho một đơn chưa biết số; `null` khi máy chủ đã nói số này không phải của đơn đó. */
  guessPhone: (code: string) => string | null;
  rejectGuess: (code: string) => void;
  /** Remembers a successful lookup: phone in RAM, code/status on the device. */
  rememberLookup: (detail: PublicOrderDetailDto, phone: string) => void;
  forgetOrder: (code: string) => void;
  /**
   * "Mua lại": re-reads each product (price, stock, SKU) and adds what can
   * still be ordered. A product already in the cart keeps the larger quantity
   * (`kept`): tapping twice never doubles an order.
   */
  reorder: (lines: OrderHistoryLine[]) => Promise<ReorderResult>;
  /** Opt-in recipient kept on this device, used to pre-fill checkout. */
  savedRecipient: SavedRecipient | null;
  rememberRecipient: boolean;
  setRememberRecipient: (remember: boolean) => void;
  /** Deletes the stored recipient and clears what it pre-filled; the returned function puts everything back. */
  forgetRecipient: () => () => void;
}

const OrderCartContext = createContext<OrderCartContextValue | null>(null);

const readStoredCart = (): CartLine[] => {
  try { return typeof window === "undefined" ? [] : parseStoredCart(window.localStorage.getItem(CART_STORAGE_KEY)); }
  catch { return []; }
};

const writeStoredCart = (lines: CartLine[]) => {
  try {
    if (typeof window === "undefined") return;
    if (lines.length) window.localStorage.setItem(CART_STORAGE_KEY, serializeCart(lines));
    else window.localStorage.removeItem(CART_STORAGE_KEY);
  } catch {
    // Storage can be full or blocked in some WebViews; the cart still works in RAM.
  }
};

const readHistory = (): OrderHistoryEntry[] => {
  try { return typeof window === "undefined" ? [] : parseOrderHistory(window.localStorage.getItem(ORDER_HISTORY_STORAGE_KEY)); }
  catch { return []; }
};
const writeHistory = (entries: OrderHistoryEntry[]) => {
  try { if (typeof window !== "undefined") window.localStorage.setItem(ORDER_HISTORY_STORAGE_KEY, serializeOrderHistory(entries.slice(0, MAX_ORDER_HISTORY))); }
  catch { /* the list is a convenience; lookup by code still works */ }
};

const readSavedRecipient = (): SavedRecipient | null => {
  try { return typeof window === "undefined" ? null : parseSavedRecipient(window.localStorage.getItem(SAVED_RECIPIENT_STORAGE_KEY)); }
  catch { return null; }
};
const writeSavedRecipient = (value: SavedRecipient | null) => {
  try {
    if (typeof window === "undefined") return;
    if (value) window.localStorage.setItem(SAVED_RECIPIENT_STORAGE_KEY, serializeSavedRecipient(value));
    else window.localStorage.removeItem(SAVED_RECIPIENT_STORAGE_KEY);
  } catch { /* opt-in convenience only */ }
};
/** Món đầu của đơn, theo đúng cách mọi màn khác gọi sản phẩm: tên không kèm mã, mã đứng riêng. */
const describeFirst = (product: Pick<ProductCardDto, "name" | "primary_code" | "model"> | null): Pick<OrderHistoryEntry, "first_item" | "first_code"> => {
  if (!product) return { first_item: "" };
  const code = product.primary_code ?? product.model ?? undefined;
  return { first_item: getProductDisplayName(product) ?? product.name, ...(code ? { first_code: code } : {}) };
};

const draftFrom = (saved: SavedRecipient | null): CheckoutDraft => saved ? { ...EMPTY_CHECKOUT_DRAFT, ...saved } : EMPTY_CHECKOUT_DRAFT;

const readCartChoices = (): Partial<CartChoices> => {
  try { return typeof window === "undefined" ? {} : parseCartChoices(window.localStorage.getItem(CART_CHOICES_STORAGE_KEY)); }
  catch { return {}; }
};
const writeCartChoices = (choices: CartChoices | null) => {
  try {
    if (typeof window === "undefined") return;
    if (choices) window.localStorage.setItem(CART_CHOICES_STORAGE_KEY, serializeCartChoices(choices));
    else window.localStorage.removeItem(CART_CHOICES_STORAGE_KEY);
  } catch { /* mất lựa chọn thì khách chọn lại, giỏ vẫn dùng được */ }
};

export const OrderCartProvider = ({ children }: { children: ReactNode }) => {
  const { api, config, usingDevMock } = useAppContext();
  const live = isOrderingLive(config);
  useEffect(() => { if (config) rememberOrdering(live); }, [config, live]);
  const [lines, setLines] = useState<CartLine[]>(readStoredCart);
  const [savedRecipient, setSavedRecipient] = useState<SavedRecipient | null>(readSavedRecipient);
  const [rememberRecipient, setRememberRecipient] = useState(() => savedRecipient !== null);
  const rememberRef = useRef(rememberRecipient);
  rememberRef.current = rememberRecipient;
  const savedRef = useRef(savedRecipient);
  savedRef.current = savedRecipient;
  const [draft, setDraft] = useState<CheckoutDraft>(() => ({ ...draftFrom(savedRecipient), ...readCartChoices() }));
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const [receipts, setReceipts] = useState<OrderReceipt[]>([]);
  const [history, setHistory] = useState<OrderHistoryEntry[]>(readHistory);
  const phones = useRef(new Map<string, string>());
  useEffect(() => { writeHistory(history); }, [history]);
  const linesRef = useRef(lines);
  linesRef.current = lines;

  useEffect(() => { writeStoredCart(lines); }, [lines]);
  const { voucher_code = "", fulfillment_method, pickup_point_id } = draft;
  const hasChoices = lines.length > 0 || voucher_code !== "";
  useEffect(() => { writeCartChoices(hasChoices ? { voucher_code, fulfillment_method, pickup_point_id } : null); }, [hasChoices, voucher_code, fulfillment_method, pickup_point_id]);

  // Hai tab/cửa sổ cùng mở: giỏ và lịch sử đơn theo bản mới nhất thay vì tab cũ
  // ghi đè lên (đặt xong ở tab này thì tab kia không còn giữ giỏ cũ để đặt lần nữa).
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea !== window.localStorage) return;
      if (event.key === null || event.key === CART_STORAGE_KEY) {
        const next = readStoredCart();
        if (serializeCart(next) !== serializeCart(linesRef.current)) {
          linesRef.current = next;
          setLines(next);
        }
      }
      if (event.key === null || event.key === ORDER_HISTORY_STORAGE_KEY) setHistory(readHistory());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const add = useCallback((product: ProductCardDto, quantity = 1, variant?: VariantDto | null) => {
    const next = addCartLine(linesRef.current, product, quantity, variant);
    if (next === linesRef.current) return false;
    linesRef.current = next;
    setLines(next);
    return true;
  }, []);
  const updateQuantity = useCallback((key: string, quantity: number) => setLines((current) => updateCartQuantity(current, key, quantity)), []);
  const remove = useCallback((key: string) => setLines((current) => current.filter((line) => line.key !== key)), []);
  const restore = useCallback((line: CartLine, index: number) => setLines((current) => restoreCartLine(current, line, index)), []);
  const refresh = useCallback(async () => {
    // Mã khác cùng dòng máy cũng là một sản phẩm: hỏi luôn theo id của mã đó.
    const ids = Array.from(new Set(linesRef.current.flatMap((line) => isOwnSkuLine(line) ? [line.product.product_id] : [line.product.product_id, line.skuId])));
    if (!ids.length) return {};
    // Tra theo ID không trả phiên bản: dòng có phiên bản phải đọc thêm trang chi tiết mới biết giá và tình trạng.
    const slugs = Array.from(new Set(linesRef.current.filter((line) => !isOwnSkuLine(line)).map((line) => line.product.slug)));
    const [lookup, found] = await Promise.all([lookupProducts(api, ids), mapInBatches(slugs, (slug) => api.getProduct(slug).catch(() => null))]);
    if (!lookup) return {};
    const details = found.reduce<ProductDetailDto[]>((all, item) => item && isApiSuccess(item) ? [...all, item.data] : all, []);
    const result = refreshCartLines(linesRef.current, lookup, details);
    linesRef.current = result.lines;
    setLines(result.lines);
    return result.priceBefore;
  }, [api]);
  const checkoutSession = useRef<CheckoutSession>(createCheckoutSession());
  const getCheckoutSession = useCallback(() => checkoutSession.current, []);
  const complete = useCallback((receipt: OrderReceipt) => {
    writeOpenOrder(null);
    checkoutSession.current = createCheckoutSession();
    setReceipts((current) => [receipt, ...current.filter((item) => item.order.code !== receipt.order.code)]);
    phones.current.set(receipt.order.code, receipt.recipient.phone);
    setHistory((current) => upsertOrderHistory(current, {
      code: receipt.order.code,
      created_at: receipt.order.created_at || new Date().toISOString(),
      total: receipt.order.total,
      subtotal: receipt.order.subtotal,
      has_unpriced_items: receipt.order.has_unpriced_items,
      item_count: receipt.lines.length,
      ...describeFirst(receipt.lines[0]?.product ?? null),
      seen_at: new Date().toISOString(),
      fulfillment_method: receipt.order.fulfillment_method,
      last_status: receipt.order.status,
      lines: receipt.lines.map((line) => ({ slug: line.product.slug, sku_id: line.skuId, variant_id: line.variantId, quantity: line.quantity, label: getProductModelLabel(line.product) })),
    }));
    linesRef.current = [];
    setLines([]);
    const current = draftRef.current;
    const saved: SavedRecipient | null = rememberRef.current ? {
      full_name: current.full_name, phone: current.phone, fulfillment_method: current.fulfillment_method,
      pickup_point_id: current.pickup_point_id, address: current.address, province_code: current.province_code,
      province_name: current.province_name, ward_name: current.ward_name,
    } : null;
    writeSavedRecipient(saved);
    setSavedRecipient(saved);
    setDraft(saved ? draftFrom(saved) : { ...EMPTY_CHECKOUT_DRAFT, fulfillment_method: current.fulfillment_method });
  }, []);
  // Bỏ tích "Lưu thông tin nhận hàng" là bản đã lưu được xóa ngay, không đợi tới lần đặt sau; tích lại thì trả bản vừa xóa.
  const erasedRecipient = useRef<SavedRecipient | null>(null);
  const changeRemember = useCallback((remember: boolean) => {
    setRememberRecipient(remember);
    if (!remember && savedRef.current) erasedRecipient.current = savedRef.current;
    const saved = remember ? savedRef.current ?? erasedRecipient.current : null;
    writeSavedRecipient(saved);
    setSavedRecipient(saved);
  }, []);
  const forgetRecipient = useCallback(() => {
    const before = { saved: savedRef.current, remember: rememberRef.current, draft: draftRef.current };
    writeSavedRecipient(null);
    erasedRecipient.current = null;
    setSavedRecipient(null);
    setRememberRecipient(false);
    setDraft((current) => ({ ...EMPTY_CHECKOUT_DRAFT, fulfillment_method: current.fulfillment_method, requested_date: current.requested_date, time_slot: current.time_slot, note: current.note }));
    return () => {
      writeSavedRecipient(before.saved);
      setSavedRecipient(before.saved);
      setRememberRecipient(before.remember);
      setDraft(before.draft);
    };
  }, []);

  const phoneFor = useCallback((code: string) => phones.current.get(code) ?? null, []);
  // Nhớ theo cặp mã đơn và số: khách đổi số đã lưu thì được thử lại. Mỗi đơn tốn nhiều nhất một lượt tra sai.
  const wrongGuesses = useRef(new Set<string>());
  const guessPhone = useCallback((code: string) => {
    const phone = savedRef.current?.phone;
    return phone && !wrongGuesses.current.has(`${code} ${phone}`) ? phone : null;
  }, []);
  const rejectGuess = useCallback((code: string) => { wrongGuesses.current.add(`${code} ${savedRef.current?.phone}`); }, []);
  const rememberLookup = useCallback((detail: PublicOrderDetailDto, phone: string) => {
    phones.current.set(detail.code, phone);
    setHistory((current) => upsertOrderHistory(current, {
      code: detail.code,
      created_at: detail.created_at,
      total: detail.total,
      subtotal: detail.subtotal,
      has_unpriced_items: detail.has_unpriced_items,
      item_count: detail.items.length,
      ...describeFirst(detail.items[0] ? { name: detail.items[0].name, primary_code: detail.items[0].code ?? undefined, model: undefined } : null),
      seen_at: new Date().toISOString(),
      fulfillment_method: detail.fulfillment_method,
      last_status: detail.status,
    }));
  }, []);
  const forgetOrder = useCallback((code: string) => {
    phones.current.delete(code);
    setHistory((current) => current.filter((entry) => entry.code !== code));
  }, []);

  const reorder = useCallback(async (orderLines: OrderHistoryLine[]) => {
    const slugs = Array.from(new Set(orderLines.map((line) => line.slug)));
    const details = new Map(await mapInBatches(slugs, async (slug) =>
      [slug, await api.getProduct(slug).catch(() => createSafeFailure("UPSTREAM_UNAVAILABLE", { transport_error: true }))] as const));
    let next = linesRef.current;
    let added = 0;
    let kept = 0;
    let failed = 0;
    let full = 0;
    const skipped: ReorderResult["skipped"] = [];
    const limited: string[] = [];
    orderLines.forEach((line) => {
      const response = details.get(line.slug);
      if (!response) return;
      if (!isApiSuccess(response)) {
        // Chỉ máy chủ mới nói được là ngừng bán; mất mạng hay lỗi máy chủ thì chưa biết gì về món này.
        if (response.error_code === "PRODUCT_NOT_FOUND" || response.error_code === "PRODUCT_NOT_AVAILABLE") skipped.push({ label: line.label ?? null });
        else failed += 1;
        return;
      }
      const product = response.data;
      const variant = line.variant_id ? product.variants?.find((item) => item.variant_id === line.variant_id) ?? null : null;
      const sellable = getSellable(product, variant);
      // Chưa hỏi được tình trạng của mã này thì là chưa biết, không phải ngừng bán.
      if (variant?.is_sibling && !sellable.confirmed) { failed += 1; return; }
      // A variant that disappeared must not silently become the parent product.
      if ((line.variant_id && !variant) || !canOrderSellable(sellable)) { skipped.push({ label: getProductModelLabel(product) }); return; }
      const inCart = next.find((item) => item.key === cartLineKey(sellable.skuId));
      if (inCart && inCart.quantity >= line.quantity) { kept += 1; return; }
      if (isCartFull(next, sellable.skuId)) { full += 1; return; }
      const max = getMaxQuantity(sellable.stock);
      if (line.quantity > max) limited.push(`${getProductModelLabel(product)} chỉ còn ${max.toLocaleString("vi-VN")} ${sellable.unit.toLocaleLowerCase("vi")}`);
      if (inCart && inCart.quantity >= max) { kept += 1; return; }
      const updated = addCartLine(next, product, line.quantity - (inCart?.quantity ?? 0), variant);
      if (updated !== next) { next = updated; added += 1; }
    });
    linesRef.current = next;
    setLines(next);
    return { added, kept, skipped, failed, limited, full };
  }, [api]);

  const value = useMemo<OrderCartContextValue>(() => ({
    lines, count: getCartCount(lines), mockMode: usingDevMock,
    add, updateQuantity, remove, restore, refresh, draft, setDraft, getCheckoutSession, receipts, complete,
    history, phoneFor, guessPhone, rejectGuess, rememberLookup, forgetOrder, reorder,
    savedRecipient, rememberRecipient, setRememberRecipient: changeRemember, forgetRecipient,
  }), [lines, usingDevMock, add, updateQuantity, remove, restore, refresh, draft, getCheckoutSession, receipts, complete, history, phoneFor, guessPhone, rejectGuess, rememberLookup, forgetOrder, reorder, savedRecipient, rememberRecipient, changeRemember, forgetRecipient]);

  return <OrderCartContext.Provider value={live ? value : null}>{children}</OrderCartContext.Provider>;
};

/** `null` whenever ordering is off (build switch or runtime kill switch). */
export const useOrderCart = () => useContext(OrderCartContext);
