import { ProductCardDto } from "@/types/public-api";

export const MAX_ORDER_LINES = 20;
export const MAX_ORDER_QUANTITY = 99;
export const DEMO_DELIVERY_FEE = 30000;

export interface PreviewOrderLine {
  key: string;
  product: ProductCardDto;
  variantId: string | null;
  variantName: string | null;
  unitPrice: number;
  quantity: number;
}

export interface PreviewShipping {
  fullName: string;
  phone: string;
  delivery: "delivery" | "pickup";
  address: string;
  note: string;
}

export interface PreviewOrder {
  id: string;
  createdAt: string;
  lines: PreviewOrderLine[];
  shipping: PreviewShipping;
  subtotal: number;
  deliveryFee: number;
  total: number;
  simulation: true;
}

export const orderPreviewAllowed = (environment: string, flag: unknown) => environment === "DEV" && flag === "true";

// Illustrative retail amounts, NOT imported prices or a backend price field.
// Every presentation of these values carries an explicit DEV/demo label.
const DEMO_PRICES: Record<string, number> = {
  "DCZC02-26": 2490000, DCPL2045: 1290000, "DCSM03-100": 1590000,
  DCMY125: 1890000, "DDF07-100": 790000, DCPR16351: 1390000,
  "DJZ03-6": 590000, "DZC05-26B": 1690000, D053808: 290000,
  D020501: 190000, D130109: 90000, D211508: 1190000,
};

export const getDemoUnitPrice = (product: ProductCardDto): number =>
  DEMO_PRICES[product.primary_code?.toUpperCase() ?? ""] ?? DEMO_PRICES[product.model?.toUpperCase() ?? ""] ?? 890000;

export const formatOrderMoney = (amount: number) => new Intl.NumberFormat("vi-VN", {
  style: "currency", currency: "VND", maximumFractionDigits: 0,
}).format(amount);

export const validOrderQuantity = (quantity: number) => Number.isInteger(quantity) && quantity >= 1 && quantity <= MAX_ORDER_QUANTITY;
export const orderLineKey = (productId: string, variantId?: string | null) => JSON.stringify([productId, variantId ?? null]);

export const addOrderLine = (lines: PreviewOrderLine[], product: ProductCardDto, quantity = 1, variantId?: string | null, variantName?: string | null): PreviewOrderLine[] => {
  if (!validOrderQuantity(quantity)) return lines;
  const key = orderLineKey(product.product_id, variantId);
  const existing = lines.find((line) => line.key === key);
  if (existing) return lines.map((line) => line.key === key ? { ...line, quantity: Math.min(MAX_ORDER_QUANTITY, line.quantity + quantity) } : line);
  if (lines.length >= MAX_ORDER_LINES) return lines;
  return [...lines, { key, product, quantity, variantId: variantId ?? null, variantName: variantName ?? null, unitPrice: getDemoUnitPrice(product) }];
};

export const updateOrderQuantity = (lines: PreviewOrderLine[], key: string, quantity: number) =>
  validOrderQuantity(quantity) ? lines.map((line) => line.key === key ? { ...line, quantity } : line) : lines;

export const getOrderTotals = (lines: PreviewOrderLine[], delivery: PreviewShipping["delivery"]) => {
  const subtotal = lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  const deliveryFee = lines.length && delivery === "delivery" ? DEMO_DELIVERY_FEE : 0;
  return { subtotal, deliveryFee, total: subtotal + deliveryFee };
};

export const validatePreviewShipping = (shipping: PreviewShipping): Partial<Record<keyof PreviewShipping, string>> => {
  const errors: Partial<Record<keyof PreviewShipping, string>> = {};
  if (shipping.fullName.trim().length < 2 || shipping.fullName.trim().length > 100) errors.fullName = "Nhập họ tên từ 2–100 ký tự.";
  if (!/^(?:0[35789]\d{8}|\+84[35789]\d{8})$/.test(shipping.phone.replace(/[\s.-]/g, ""))) errors.phone = "Nhập số điện thoại Việt Nam hợp lệ.";
  if (!["delivery", "pickup"].includes(shipping.delivery)) errors.delivery = "Chọn cách nhận hàng.";
  if (shipping.delivery === "delivery" && (shipping.address.trim().length < 10 || shipping.address.trim().length > 500)) errors.address = "Nhập địa chỉ đầy đủ từ 10–500 ký tự (số nhà, đường, phường/xã, tỉnh/thành).";
  if (shipping.note.length > 1000) errors.note = "Ghi chú tối đa 1.000 ký tự.";
  return errors;
};

export const createPreviewOrder = (lines: PreviewOrderLine[], shipping: PreviewShipping, id: string, now: string): PreviewOrder | null => {
  if (!lines.length || lines.length > MAX_ORDER_LINES || !id.startsWith("DEMO-") || Object.keys(validatePreviewShipping(shipping)).length) return null;
  if (lines.some((line) => !validOrderQuantity(line.quantity) || !Number.isSafeInteger(line.unitPrice) || line.unitPrice <= 0)) return null;
  return {
    id, createdAt: now, simulation: true,
    lines: lines.map((line) => ({ ...line, product: { ...line.product } })),
    shipping: { ...shipping, fullName: shipping.fullName.trim(), phone: shipping.phone.trim(), address: shipping.delivery === "pickup" ? "" : shipping.address.trim(), note: shipping.note.trim() },
    ...getOrderTotals(lines, shipping.delivery),
  };
};
