import { toListPrice, toPackSize, toPriceTiers, toStockQuantity } from "@/services/backend-public-mappers";
import { getAvailabilityLabel } from "@/catalogue/catalogue-utils";
import { DEFAULT_ORDER_LIMITS, DEFAULT_ORDER_UNIT, getOrderUnit, getPurchaseMode, OrderLineDraft } from "@/services/order-service";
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
  /** Số lượng còn trong kho ở lần đọc gần nhất; vắng: máy chủ chưa công bố. */
  stock?: number | null;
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
  /** Số lượng còn, cộng cả hai kho; `null`: máy chủ chưa công bố. */
  stock: number | null;
  availability: PublicAvailability;
  /** Stock status explicitly stated by the backend. */
  confirmed: boolean;
}

/** Phần phiên bản không tự ghi thì theo sản phẩm; mã khác cùng dòng là sản phẩm riêng nên không theo gì cả. */
const inherited = (product: ProductCardDto, variant: VariantDto): ProductCardDto | null => variant.is_sibling ? null : product;

/** Resolves what a customer actually buys: the selected SKU variant, or the
 * product itself when it has no variants (see API contract §2). */
export const getSellable = (product: ProductCardDto, variant?: VariantDto | null): Sellable => variant ? {
  skuId: variant.variant_id,
  variantId: variant.variant_id,
  variantName: variant.variant_name,
  unit: getOrderUnit(variant.unit ?? product.unit),
  unitPrice: variant.price !== undefined ? variant.price : inherited(product, variant)?.price ?? null,
  listPrice: variant.price !== undefined ? variant.list_price ?? null : inherited(product, variant)?.list_price ?? null,
  priceTiers: variant.price !== undefined ? variant.price_tiers ?? [] : inherited(product, variant)?.price_tiers ?? [],
  packSize: variant.pack_size !== undefined ? variant.pack_size : inherited(product, variant)?.pack_size ?? null,
  stock: (variant.stock_quantity !== undefined || variant.variant_id.toLowerCase() !== product.product_id.toLowerCase() ? variant.stock_quantity : product.stock_quantity) ?? null,
  // Sản phẩm đang là hàng đặt trước thì phiên bản của nó cũng vậy: nhãn, giá, nút mua và thẻ cùng nói một điều.
  availability: inherited(product, variant)?.availability === "PREORDER" ? "PREORDER" : variant.availability,
  confirmed: variant.availability_confirmed !== false && inherited(product, variant)?.availability_confirmed !== false,
} : {
  skuId: product.product_id,
  variantId: null,
  variantName: null,
  unit: getOrderUnit(product.unit),
  unitPrice: product.price ?? null,
  listPrice: product.list_price ?? null,
  priceTiers: product.price_tiers ?? [],
  packSize: product.pack_size ?? null,
  stock: product.stock_quantity ?? null,
  availability: product.availability,
  confirmed: product.availability_confirmed !== false,
};

export const canOrderSellable = (sellable: Sellable): boolean =>
  sellable.confirmed && getPurchaseMode(sellable.availability) === "order";

export const validCartQuantity = (quantity: number): boolean =>
  Number.isInteger(quantity) && quantity >= 1 && quantity <= MAX_CART_QUANTITY;

/** Đặt được nhiều nhất bao nhiêu: không quá mức của app và không quá số đang còn trong kho. */
export const getMaxQuantity = (stock: number | null | undefined, limit = MAX_CART_QUANTITY): number =>
  typeof stock === "number" && stock > 0 ? Math.min(limit, stock) : limit;

/** Kho vừa bớt hàng nên dòng này đang nhiều hơn số còn lại: khách phải giảm rồi mới đặt được. */
export const isOverStock = (line: Pick<CartLine, "quantity" | "stock">): boolean => typeof line.stock === "number" && line.stock > 0 && line.quantity > line.stock;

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
      ...line, product, unit: sellable.unit, ...sellablePricing(sellable), packSize: sellable.packSize, stock: sellable.stock ?? undefined, unavailable: undefined,
      quantity: Math.max(line.quantity, Math.min(getMaxQuantity(sellable.stock), line.quantity + quantity)),
    }) : line);
  }
  if (lines.length >= MAX_CART_LINES) return lines;
  return [...lines, priceCartLine({
    key, product, quantity: Math.min(quantity, getMaxQuantity(sellable.stock)),
    skuId: sellable.skuId, variantId: sellable.variantId, variantName: sellable.variantName,
    unit: sellable.unit, unitPrice: sellable.unitPrice, ...sellablePricing(sellable), packSize: sellable.packSize, stock: sellable.stock ?? undefined,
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

/** Đơn vị ghi cạnh tổng số trong giỏ: các món cùng đơn vị thì ghi đúng đơn vị đó, lẫn "chiếc" với "bộ" thì ghi chung là sản phẩm. */
export const getCartUnit = (lines: Pick<CartLine, "unit">[]): string => {
  const units = new Set(lines.map((line) => getOrderUnit(line.unit).toLocaleLowerCase("vi")));
  return units.size > 1 ? "sản phẩm" : [...units][0] ?? DEFAULT_ORDER_UNIT.toLocaleLowerCase("vi");
};

export const isCartFull = (lines: CartLine[], skuId: string): boolean =>
  lines.length >= MAX_CART_LINES && !lines.some((line) => line.key === cartLineKey(skuId));

export const toOrderLines = (lines: CartLine[]): OrderLineDraft[] =>
  lines.map((line) => ({ product_id: line.skuId, quantity: line.quantity, unit_price: line.unitPrice, ...(typeof line.stock === "number" ? { stock: line.stock, unit: line.unit } : {}) }));

/** Dòng của chính mã đó (không phải mã khác cùng dòng máy): tra theo id sản phẩm là đủ, không cần đọc trang chi tiết. */
export const isOwnSkuLine = (line: CartLine): boolean => !line.variantId || line.variantId.toLowerCase() === line.product.product_id.toLowerCase();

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
 * detail could not be read keeps its price. A sibling SKU is a catalogue product of its
 * own: when the lookup returned its card, the line follows that card.
 */
export const refreshCartLines = (lines: CartLine[], lookup: ProductIdLookupDto, details: ProductDetailDto[] = []): CartRefreshResult => {
  const detailById = new Map(details.map((detail) => [detail.product_id.toLowerCase(), detail]));
  const byId = new Map(lookup.items.map((item) => [item.product_id.toLowerCase(), item]));
  const missing = new Set(lookup.missing_ids.map((id) => id.toLowerCase()));
  const priceChanged: string[] = [];
  const priceBefore: CartRefreshResult["priceBefore"] = {};
  const next = lines.map((line) => {
    const id = line.product.product_id.toLowerCase();
    const own = byId.get(line.skuId.toLowerCase());
    if (!own && missing.has(id)) return { ...line, unavailable: true };
    const fresh = own ?? byId.get(id);
    if (!fresh) return line;
    const detail = own ? undefined : detailById.get(id);
    const variant = detail?.variants?.find((item) => item.variant_id === line.variantId);
    if (detail && !variant) return { ...line, unavailable: true };
    // Chưa hỏi được tình trạng của mã này (mạng lỗi) thì giữ nguyên dòng, không báo nhầm là ngừng bán.
    if (variant?.is_sibling && variant.availability_confirmed === false) return line;
    // The product is back: a variant line flagged earlier can be ordered again.
    if (!own && !variant) return { ...line, product: { ...line.product, ...fresh }, unavailable: getPurchaseMode(fresh.availability) !== "order" || undefined };
    const sellable = getSellable(fresh, variant);
    if (sellable.unitPrice !== getLineBasePrice(line)) priceChanged.push(line.key);
    const updated = priceCartLine({ ...line, product: variant ? { ...line.product, ...fresh, availability: sellable.availability } : fresh, unit: sellable.unit, ...sellablePricing(sellable), packSize: sellable.packSize, stock: sellable.stock ?? undefined, unavailable: !canOrderSellable(sellable) });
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
      const { skuId, quantity, unitPrice, unit, variantId, variantName, product, packSize, basePrice, listPrice, priceTiers, stock } = candidate;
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
        ...(toStockQuantity(stock) !== null ? { stock: toStockQuantity(stock) } : {}),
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

/** Nhãn tình trạng của một sản phẩm trong danh sách: "Còn 48 chiếc", "Sẵn hàng", "Đặt trước", hoặc mời hỏi khi máy chủ chưa nói. */
export const getStockLabel = (product: Pick<ProductCardDto, "availability" | "availability_confirmed" | "stock_quantity" | "unit">): string =>
  product.availability === "IN_STOCK" && product.availability_confirmed === false ? "Hỏi tình trạng hàng" : getAvailabilityLabel(product.availability, product.stock_quantity, getOrderUnit(product.unit));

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
