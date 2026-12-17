import { createContext, ReactNode, useCallback, useContext, useMemo, useRef, useState } from "react";

import { isOrderPreviewEnabled } from "@/config/order-preview";
import { addOrderLine, createPreviewOrder, PreviewOrder, PreviewOrderLine, PreviewShipping, updateOrderQuantity } from "@/order-preview/order-model";
import { ProductCardDto } from "@/types/public-api";

interface OrderPreviewContextValue {
  lines: PreviewOrderLine[];
  shipping: PreviewShipping;
  orders: PreviewOrder[];
  count: number;
  add: (product: ProductCardDto, quantity?: number, variantId?: string | null, variantName?: string | null) => void;
  updateQuantity: (key: string, quantity: number) => void;
  remove: (key: string) => void;
  setShipping: (shipping: PreviewShipping) => void;
  confirm: () => PreviewOrder | null;
}

const EMPTY_SHIPPING: PreviewShipping = { fullName: "", phone: "", delivery: "delivery", address: "", note: "" };
const OrderPreviewContext = createContext<OrderPreviewContextValue | null>(null);

/** All personal data and simulated orders stay in RAM. No API, analytics,
 * localStorage or sessionStorage writes are made by this provider. */
export const OrderPreviewProvider = ({ children }: { children: ReactNode }) => {
  const [lines, setLines] = useState<PreviewOrderLine[]>([]);
  const [shipping, setShipping] = useState<PreviewShipping>(EMPTY_SHIPPING);
  const [orders, setOrders] = useState<PreviewOrder[]>([]);
  const confirmed = useRef<PreviewOrder | null>(null);
  const add = useCallback((product: ProductCardDto, quantity = 1, variantId?: string | null, variantName?: string | null) => {
    if (!isOrderPreviewEnabled) return;
    confirmed.current = null;
    setLines((current) => addOrderLine(current, product, quantity, variantId, variantName));
  }, []);
  const updateQuantity = useCallback((key: string, quantity: number) => { confirmed.current = null; setLines((current) => updateOrderQuantity(current, key, quantity)); }, []);
  const remove = useCallback((key: string) => { confirmed.current = null; setLines((current) => current.filter((line) => line.key !== key)); }, []);
  const updateShipping = useCallback((value: PreviewShipping) => { confirmed.current = null; setShipping(value); }, []);
  const confirm = useCallback(() => {
    if (!isOrderPreviewEnabled) return null;
    if (confirmed.current) return confirmed.current;
    const order = createPreviewOrder(lines, shipping, `DEMO-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`, new Date().toISOString());
    if (!order) return null;
    confirmed.current = order;
    setOrders((current) => [order, ...current]);
    setLines([]);
    setShipping(EMPTY_SHIPPING);
    return order;
  }, [lines, shipping]);
  const value = useMemo(() => ({ lines, shipping, orders, count: lines.reduce((sum, line) => sum + line.quantity, 0), add, updateQuantity, remove, setShipping: updateShipping, confirm }), [lines, shipping, orders, add, updateQuantity, remove, updateShipping, confirm]);
  return <OrderPreviewContext.Provider value={isOrderPreviewEnabled ? value : null}>{children}</OrderPreviewContext.Provider>;
};

export const useOrderPreview = () => useContext(OrderPreviewContext);
