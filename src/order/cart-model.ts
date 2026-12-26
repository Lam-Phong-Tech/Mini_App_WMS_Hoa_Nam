import { toListPrice, toPackSize, toPriceTiers } from "@/services/backend-public-mappers";
import { DEFAULT_ORDER_LIMITS, getOrderUnit, getPurchaseMode, OrderLineDraft } from "@/services/order-service";
import { PriceTierDto, ProductCardDto, ProductDetailDto, ProductIdLookupDto, PublicAvailability, VariantDto } from "@/types/public-api";
import { getTierPrice } from "./pricing";

export const MAX_CART_LINES = DEFAULT_ORDER_LIMITS.maxItems;
export const MAX_CART_QUANTITY = DEFAULT_ORDER_LIMITS.maxQuantity;

export interface CartLine {
  key: string;
  /** Public product snapshot for display; refreshed from the API on cart open. */
  product: ProductCardDto;
  /** Sellable SKU sent to P2 as `items[].product_id`. */
  skuId: string;
  variantId: string | null;
  variantName: string | null;
  unit: string;
  /**
   * Price per piece at the current quantity (tier applied), or null
   * ("Liên hệ"). Display only: P2 prices the order on the server.
   */
  unitPrice: number | null;
  /** Price per piece before quantity tiers. Older stored carts lack it. */
  basePrice?: number | null;
  /** List price shown struck through, when above the base price. */
  listPrice?: number | null;
  priceTiers?: PriceTierDto[];
  quantity: number;
  /** Pieces per carton, only for showing the conversion. Orders stay in `unit`. */
  packSize?: number | null;
  /** Set when the latest refresh says the SKU can no longer be ordered. */
  unavailable?: boolean;
}

export interface Sellable {
  skuId: string;
  variantId: string | null;
  variantName: string | null;
  unit: string;
  unitPrice: number | null;
  listPrice: number | null;
  priceTiers: PriceTierDto[];
  packSize: number | null;
  availability: PublicAvailability;
  /** Stock status explicitly stated by the backend. */
  confirmed: boolean;
}

/** Resolves what a customer actually buys: the selected SKU variant, or the
 * product itself when it has no variants (see API contract §2). */
export const getSellable = (product: ProductCardDto, variant?: VariantDto | null): Sellable => variant ? {
  skuId: variant.variant_id,
  variantId: variant.variant_id,
  variantName: variant.variant_name,
  unit: getOrderUnit(variant.unit ?? product.unit),
  unitPrice: variant.price !== undefined ? variant.price : product.price ?? null,
  listPrice: variant.price !== undefined ? variant.list_price ?? null : product.list_price ?? null,
  priceTiers: variant.price !== undefined ? variant.price_tiers ?? [] : product.price_tiers ?? [],
  packSize: variant.pack_size !== undefined ? variant.pack_size : product.pack_size ?? null,
  // Sản phẩm đang là hàng đặt trước thì mọi phiên bản cũng vậy: nhãn, giá, nút mua và thẻ cùng nói một điều.
  availability: product.availability === "PREORDER" ? "PREORDER" : variant.availability,
  confirmed: variant.availability_confirmed !== false && product.availability_confirmed !== false,
} : {
  skuId: product.product_id,
  variantId: null,
  variantName: null,
  unit: getOrderUnit(product.unit),
  unitPrice: product.price ?? null,
  listPrice: product.list_price ?? null,
  priceTiers: product.price_tiers ?? [],
  packSize: product.pack_size ?? null,
  availability: product.availability,
  confirmed: product.availability_confirmed !== false,
};

export const canOrderSellable = (sellable: Sellable): boolean =>
  sellable.confirmed && getPurchaseMode(sellable.availability) === "order";

export const validCartQuantity = (quantity: number): boolean =>
  Number.isInteger(quantity) && quantity >= 1 && quantity <= MAX_CART_QUANTITY;

export const cartLineKey = (skuId: string): string => skuId.toLowerCase();

/** Base price of a line: older stored carts only had `unitPrice`. */
export const getLineBasePrice = (line: CartLine): number | null =>
  line.basePrice !== undefined ? line.basePrice : line.unitPrice;

/** Re-applies quantity tiers after any change to price, tiers or quantity. */
export const priceCartLine = (line: CartLine): CartLine => {
  const basePrice = getLineBasePrice(line);
  return { ...line, basePrice, unitPrice: getTierPrice(basePrice, line.priceTiers, line.quantity) };
};

/** Money saved by tiers on this line (0 when none apply). */
export const getLineTierSaving = (line: CartLine): number => {
  const basePrice = getLineBasePrice(line);
  return basePrice !== null && line.unitPrice !== null ? (basePrice - line.unitPrice) * line.quantity : 0;
};

// Empty extras stay undefined so stored carts round-trip unchanged.
const sellablePricing = (sellable: Sellable) => ({
  basePrice: sellable.unitPrice,
  listPrice: sellable.listPrice ?? undefined,
  priceTiers: sellable.priceTiers.length ? sellable.priceTiers : undefined,
});

export const addCartLine = (lines: CartLine[], product: ProductCardDto, quantity = 1, variant?: VariantDto | null): CartLine[] => {
  const sellable = getSellable(product, variant);
  if (!validCartQuantity(quantity) || !canOrderSellable(sellable)) return lines;
  const key = cartLineKey(sellable.skuId);
  const existing = lines.find((line) => line.key === key);
  if (existing) {
    return lines.map((line) => line.key === key ? priceCartLine({
      ...line, product, unit: sellable.unit, ...sellablePricing(sellable), packSize: sellable.packSize, unavailable: undefined,
      quantity: Math.min(MAX_CART_QUANTITY, line.quantity + quantity),
    }) : line);
  }
  if (lines.length >= MAX_CART_LINES) return lines;
  return [...lines, priceCartLine({
    key, product, quantity,
    skuId: sellable.skuId, variantId: sellable.variantId, variantName: sellable.variantName,
    unit: sellable.unit, unitPrice: sellable.unitPrice, ...sellablePricing(sellable), packSize: sellable.packSize,
  })];
};

export const updateCartQuantity = (lines: CartLine[], key: string, quantity: number): CartLine[] =>
  validCartQuantity(quantity) ? lines.map((line) => line.key === key ? priceCartLine({ ...line, quantity }) : line) : lines;

/** Undo of a removal: puts the line back where it was, never twice. */
export const restoreCartLine = (lines: CartLine[], line: CartLine, index: number): CartLine[] =>
  lines.some((item) => item.key === line.key) || lines.length >= MAX_CART_LINES
    ? lines
    : [...lines.slice(0, index), line, ...lines.slice(index)];

export const getCartCount = (lines: CartLine[]): number => lines.reduce((sum, line) => sum + line.quantity, 0);

export const isCartFull = (lines: CartLine[], skuId: string): boolean =>
  lines.length >= MAX_CART_LINES && !lines.some((line) => line.key === cartLineKey(skuId));

export const toOrderLines = (lines: CartLine[]): OrderLineDraft[] =>
  lines.map((line) => ({ product_id: line.skuId, quantity: line.quantity, unit_price: line.unitPrice }));

export interface CartRefreshResult {
  lines: CartLine[];
  /** Keys whose price changed, so the customer can be told before ordering. */
  priceChanged: string[];
  /** Giá mỗi chiếc trước khi đổi (null: trước đó chờ báo giá), ghi ngay tại dòng. */
  priceBefore: Record<string, number | null>;
}

/**
 * Applies the latest public records (D13 lookup by product id). Lines for a
 * product without variants take the fresh price and availability; a product
 * that is missing or no longer IN_STOCK is marked unavailable. The lookup returns
 * cards without variants, so variant lines need the product `details`; a line whose
 * detail could not be read keeps its price.
 */
export const refreshCartLines = (lines: CartLine[], lookup: ProductIdLookupDto, details: ProductDetailDto[] = []): CartRefreshResult => {
  const detailById = new Map(details.map((detail) => [detail.product_id.toLowerCase(), detail]));
  const byId = new Map(lookup.items.map((item) => [item.product_id.toLowerCase(), item]));
  const missing = new Set(lookup.missing_ids.map((id) => id.toLowerCase()));
  const priceChanged: string[] = [];
  const priceBefore: CartRefreshResult["priceBefore"] = {};
  const next = lines.map((line) => {
    const id = line.product.product_id.toLowerCase();
    if (missing.has(id)) return { ...line, unavailable: true };
    const fresh = byId.get(id);
    if (!fresh) return line;
    const detail = line.variantId ? detailById.get(id) : undefined;
    const variant = detail?.variants?.find((item) => item.variant_id === line.variantId);
    if (detail && !variant) return { ...line, unavailable: true };
    // The product is back: a variant line flagged earlier can be ordered again.
    if (line.variantId && !variant) return { ...line, product: { ...line.product, ...fresh }, unavailable: getPurchaseMode(fresh.availability) !== "order" || undefined };
    const sellable = getSellable(fresh, variant);
    if (sellable.unitPrice !== getLineBasePrice(line)) priceChanged.push(line.key);
    const updated = priceCartLine({ ...line, product: variant ? { ...line.product, ...fresh, availability: sellable.availability } : fresh, unit: sellable.unit, ...sellablePricing(sellable), packSize: sellable.packSize, unavailable: !canOrderSellable(sellable) });
    if (updated.unitPrice !== null && updated.unitPrice !== line.unitPrice) priceBefore[line.key] = line.unitPrice;
    return updated;
  });
  return { lines: next, priceChanged, priceBefore };
};

/* Persistence: public catalogue data and quantities only, never PII. -------- */

export const CART_STORAGE_KEY = "hn-order-cart-v1";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const serializeCart = (lines: CartLine[]): string =>
  JSON.stringify({ version: 1, lines: lines.map((line) => { const stored = { ...line }; delete stored.unavailable; return stored; }) });

/** Tolerates corrupted or old storage: anything invalid is dropped. */
export const parseStoredCart = (raw: string | null): CartLine[] => {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.version !== 1 || !Array.isArray(parsed.lines)) return [];
    const seen = new Set<string>();
    return parsed.lines.reduce<CartLine[]>((lines, candidate) => {
      if (!isRecord(candidate) || !isRecord(candidate.product)) return lines;
      const { skuId, quantity, unitPrice, unit, variantId, variantName, product, packSize, basePrice, listPrice, priceTiers } = candidate;
      if (typeof skuId !== "string" || !skuId || seen.has(cartLineKey(skuId))) return lines;
      if (typeof quantity !== "number" || !validCartQuantity(quantity)) return lines;
      if (unitPrice !== null && (typeof unitPrice !== "number" || !Number.isSafeInteger(unitPrice) || unitPrice < 0)) return lines;
      if (typeof product.product_id !== "string" || typeof product.name !== "string" || typeof product.slug !== "string") return lines;
      if (lines.length >= MAX_CART_LINES) return lines;
      seen.add(cartLineKey(skuId));
      const base = basePrice === null || (typeof basePrice === "number" && Number.isSafeInteger(basePrice) && basePrice >= 0)
        ? basePrice as number | null
        : unitPrice as number | null;
      const tiers = toPriceTiers(priceTiers, base);
      const list = toListPrice(listPrice, base);
      lines.push(priceCartLine({
        key: cartLineKey(skuId),
        product: product as unknown as ProductCardDto,
        skuId,
        variantId: typeof variantId === "string" ? variantId : null,
        variantName: typeof variantName === "string" ? variantName : null,
        unit: getOrderUnit(typeof unit === "string" ? unit : null),
        unitPrice: unitPrice as number | null,
        quantity,
        packSize: toPackSize(packSize),
        basePrice: base,
        ...(list !== null ? { listPrice: list } : {}),
        ...(tiers.length ? { priceTiers: tiers } : {}),
      }));
      return lines;
    }, []);
  } catch {
    return [];
  }
};

/** Tạo một lần: dựng Intl.NumberFormat tốn hơn định dạng hàng chục lần, mà mỗi trang gọi cả trăm lượt. */
const MONEY_FORMAT = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 });
export const formatOrderMoney = (amount: number) => MONEY_FORMAT.format(amount);

/** "190.000 ₫/chiếc", viết liền: một kiểu cho mọi nơi. */
export const formatUnitPrice = (price: number | null, unit: string): string =>
  price === null ? "Liên hệ báo giá" : `${formatOrderMoney(price)}/${unit.toLocaleLowerCase("vi")}`;

/* Carton conversion: customers order pieces, the warehouse ships cartons. -- */

export const PACK_UNIT_LABEL = "thùng";

export interface PackConversion {
  packs: number;
  loose: number;
  packSize: number;
}

export const getPackConversion = (quantity: number, packSize: number | null | undefined): PackConversion | null =>
  packSize && packSize >= 2 && Number.isInteger(quantity) && quantity > 0
    ? { packs: Math.floor(quantity / packSize), loose: quantity % packSize, packSize }
    : null;

/** "2 thùng + 4 chiếc lẻ · 24 chiếc/thùng", or null when the pack size is unknown. */
export const formatPackConversion = (quantity: number, packSize: number | null | undefined, unit: string): string | null => {
  const conversion = getPackConversion(quantity, packSize);
  if (!conversion?.packs) return null;
  const piece = unit.toLocaleLowerCase("vi");
  return `${conversion.packs.toLocaleString("vi-VN")}\u00a0${PACK_UNIT_LABEL}${conversion.loose ? ` và ${conversion.loose}\u00a0${piece}\u00a0lẻ` : ""}`;
};

export interface FreeShippingProgress {
  threshold: number;
  /** VND still needed; 0 once the order qualifies. */
  remaining: number;
  /** 0–1, for the progress bar. */
  ratio: number;
}

/** "Mua thêm X để được miễn phí giao hàng". Null when P1 offers no threshold. */
export const getFreeShippingProgress = (subtotal: number, freeShippingFrom: number | null | undefined): FreeShippingProgress | null => {
  if (typeof freeShippingFrom !== "number" || freeShippingFrom <= 0) return null;
  const remaining = Math.max(0, freeShippingFrom - subtotal);
  return { threshold: freeShippingFrom, remaining, ratio: Math.min(1, Math.max(0, subtotal / freeShippingFrom)) };
};
