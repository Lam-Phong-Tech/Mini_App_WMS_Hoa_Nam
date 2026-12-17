import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { isOrderingLive } from "@/config/ordering";
import { addCartLine, CART_STORAGE_KEY, CartLine, getCartCount, parseStoredCart, refreshCartLines, serializeCart, updateCartQuantity } from "@/order/cart-model";
import { FulfillmentMethodCode, isApiSuccess, ProductCardDto, PublicOrderAcceptedDto, VariantDto } from "@/types/public-api";
import { useAppContext } from "@/state/app-context";

/** Recipient fields typed on the checkout screen. RAM only, never stored. */
export interface CheckoutDraft {
  full_name: string;
  phone: string;
  fulfillment_method: FulfillmentMethodCode;
  pickup_point_id: string;
  address: string;
  requested_date: string;
  time_slot: string;
  note: string;
  consent: boolean;
}

export const EMPTY_CHECKOUT_DRAFT: CheckoutDraft = {
  full_name: "", phone: "", fulfillment_method: "DELIVERY", pickup_point_id: "", address: "",
  requested_date: "", time_slot: "", note: "", consent: false,
};

/** What the receipt screen shows after P2 accepted an order (RAM only). */
export interface OrderReceipt {
  order: PublicOrderAcceptedDto;
  lines: CartLine[];
  recipient: { full_name: string; phone: string; place: string; slotLabel: string | null };
}

interface OrderCartContextValue {
  lines: CartLine[];
  count: number;
  /** DEV mock catalogue: every order stays on the device. */
  mockMode: boolean;
  add: (product: ProductCardDto, quantity?: number, variant?: VariantDto | null) => boolean;
  updateQuantity: (key: string, quantity: number) => void;
  remove: (key: string) => void;
  /** Re-reads public prices/availability. Returns keys whose price changed. */
  refresh: () => Promise<string[]>;
  draft: CheckoutDraft;
  setDraft: (draft: CheckoutDraft) => void;
  receipts: OrderReceipt[];
  /** Records an accepted order and empties the cart. */
  complete: (receipt: OrderReceipt) => void;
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

export const OrderCartProvider = ({ children }: { children: ReactNode }) => {
  const { api, config, usingDevMock } = useAppContext();
  const live = isOrderingLive(config);
  const [lines, setLines] = useState<CartLine[]>(readStoredCart);
  const [draft, setDraft] = useState<CheckoutDraft>(EMPTY_CHECKOUT_DRAFT);
  const [receipts, setReceipts] = useState<OrderReceipt[]>([]);
  const linesRef = useRef(lines);
  linesRef.current = lines;

  useEffect(() => { writeStoredCart(lines); }, [lines]);

  const add = useCallback((product: ProductCardDto, quantity = 1, variant?: VariantDto | null) => {
    const next = addCartLine(linesRef.current, product, quantity, variant);
    if (next === linesRef.current) return false;
    linesRef.current = next;
    setLines(next);
    return true;
  }, []);
  const updateQuantity = useCallback((key: string, quantity: number) => setLines((current) => updateCartQuantity(current, key, quantity)), []);
  const remove = useCallback((key: string) => setLines((current) => current.filter((line) => line.key !== key)), []);
  const refresh = useCallback(async () => {
    const ids = Array.from(new Set(linesRef.current.map((line) => line.product.product_id)));
    if (!ids.length) return [];
    const response = await api.getProductsByIds(ids);
    if (!isApiSuccess(response)) return [];
    const result = refreshCartLines(linesRef.current, response.data);
    linesRef.current = result.lines;
    setLines(result.lines);
    return result.priceChanged;
  }, [api]);
  const complete = useCallback((receipt: OrderReceipt) => {
    setReceipts((current) => [receipt, ...current.filter((item) => item.order.code !== receipt.order.code)]);
    linesRef.current = [];
    setLines([]);
    setDraft((current) => ({ ...EMPTY_CHECKOUT_DRAFT, fulfillment_method: current.fulfillment_method }));
  }, []);

  const value = useMemo<OrderCartContextValue>(() => ({
    lines, count: getCartCount(lines), mockMode: usingDevMock,
    add, updateQuantity, remove, refresh, draft, setDraft, receipts, complete,
  }), [lines, usingDevMock, add, updateQuantity, remove, refresh, draft, receipts, complete]);

  return <OrderCartContext.Provider value={live ? value : null}>{children}</OrderCartContext.Provider>;
};

/** `null` whenever ordering is off (build switch or runtime kill switch). */
export const useOrderCart = () => useContext(OrderCartContext);
