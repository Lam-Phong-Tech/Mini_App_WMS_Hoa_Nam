import { typeQuantity } from "@/validation/text-input";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "@/motion/nav";

import { UiIcon } from "@/components/ui-icon";
import { useAppSnackbar } from "@/hooks/use-app-snackbar";
import { flyToCart } from "@/motion/fly-to-cart";
import { markAdded } from "@/motion/just-added";
import { DOUBLE_TAP_MS } from "@/motion/tap-guard";
import { canOrderSellable, CartLine, cartLineKey, formatOrderMoney, formatUnitPrice, getFreeShippingProgress, getMaxQuantity, getPackConversion, getSellable, getStockLabel, isCartFull, isOwnSkuLine, MAX_CART_LINES, MAX_CART_QUANTITY, validCartQuantity } from "@/order/cart-model";
import { formatTierThreshold, getDiscountPercent, getNextTier, getTierPrice } from "@/order/pricing";
import { useAppContext } from "@/state/app-context";
import { OrderHistoryLine } from "@/order/order-history";
import { ReorderResult, useOrderCart } from "@/state/order-context";
import { useOptionalQuoteWorkflow } from "@/state/quote-workflow-context";
import { getProductDisplayName, getVisibleVariants } from "@/catalogue/catalogue-utils";
import { pickVariant } from "@/catalogue/variant-choice";
import { PREORDER_PROMISE } from "@/catalogue/preorder-promise";
import { createProductSelectionSnapshot } from "@/catalogue/product-identity";
import { isApiSuccess, PriceTierDto, ProductCardDto, ProductDetailDto, VariantDto } from "@/types/public-api";

/** Dòng "Tối đa 9.999 mỗi sản phẩm" tự ẩn sau khoảng này. */
const OVER_MAX_MS = 4000;
/** Nút "Thêm vào giỏ" ghi "Đã thêm" trong khoảng này. */
const ADDED_MS = 1800;
/** Thời gian còn bấm được "Hoàn tác". */
const UNDO_MS = 5000;
/** Thông báo dài hơn mức này cần thêm thời gian để đọc. */
const LONG_TOAST = 48;
/** Tên dài hơn mức này thì thông báo gọi sản phẩm bằng mã cho gọn. */
const TOAST_NAME_MAX = 26;

interface RemovedLine { line: CartLine; index: number }
/** Các món vừa bỏ khi thông báo còn hiện: "Hoàn tác" trả lại tất cả. */
let removedBatch: RemovedLine[] = [];
let removedAt = -Infinity;

const getToastName = (line: CartLine): string => {
  const name = getProductDisplayName(line.product) ?? line.product.name;
  return name.length <= TOAST_NAME_MAX ? name : line.product.primary_code ?? line.product.model ?? name;
};

/**
 * Adds to the cart and stays on the page, with a "Xem giỏ" shortcut, so a
 * customer buying several tools is not bounced to the cart after each one.
 * `buyNow` adds and goes straight to the one-screen cart.
 */
export const useCartActions = () => {
  const cart = useOrderCart();
  const navigate = useNavigate();
  const { openSnackbar } = useAppSnackbar();
  const notify = useCallback((text: string, withCart = true) => openSnackbar({
    // Typed snackbars draw their icon from a font hosted by Zalo, which may
    // not load; the plain style reads the same everywhere.
    text, type: "default", icon: false, duration: text.length > LONG_TOAST ? 6000 : 3500,
    ...(withCart ? { action: { text: "Xem giỏ", close: true, onClick: () => navigate("/cart", { animate: false }) } } : {}),
  }), [navigate, openSnackbar]);
  // `silent`: nơi bấm đã tự báo kết quả (thẻ sản phẩm đổi thành bộ "− số +", trang chi tiết hiện
  // dòng "Đang có … trong giỏ"), nên không bật thêm thông báo che mất chính các nút đó.
  const add = useCallback((product: ProductCardDto, quantity: number, variant?: VariantDto | null, options?: { silent?: boolean }) => {
    if (!cart) return false;
    const { skuId, unit, stock } = getSellable(product, variant);
    const inCart = getCartQuantity(cart.lines, skuId);
    const blocked = describeCartLimit(inCart, quantity, unit, stock);
    if (blocked) { notify(blocked, false); return false; }
    if (!cart.add(product, quantity, variant)) {
      notify(isCartFull(cart.lines, skuId) ? `Giỏ tối đa ${MAX_CART_LINES} dòng sản phẩm.` : "Không thể thêm sản phẩm này vào giỏ.", false);
      return false;
    }
    if (!options?.silent) notify(`Đã thêm ${formatQuantity(quantity)} ${unit.toLocaleLowerCase("vi")} vào giỏ`);
    return true;
  }, [cart, notify]);
  const buyNow = useCallback((product: ProductCardDto, quantity: number, variant?: VariantDto | null) => {
    if (!cart) return;
    // Đã có trong giỏ thì mua đúng số đang chọn (không ít hơn số trong giỏ), không cộng dồn thành gấp đôi.
    const { skuId } = getSellable(product, variant);
    const inCart = getCartQuantity(cart.lines, skuId);
    if (inCart) {
      // Đi qua `add` để dòng trong giỏ nhận luôn giá và số còn trong kho đang ghi trên trang.
      if (quantity > inCart) cart.add(product, quantity - inCart, variant);
      navigate("/cart", { animate: false });
    } else if (cart.add(product, quantity, variant)) navigate("/cart", { animate: false });
    else notify(`Giỏ tối đa ${MAX_CART_LINES} dòng sản phẩm.`, false);
  }, [cart, navigate, notify]);
  // Bỏ khỏi giỏ xong luôn cho hoàn tác: chạm nhầm thùng rác không mất dòng hàng.
  const remove = useCallback((line: CartLine) => {
    if (!cart) return;
    const now = Date.now();
    // Vừa bỏ một món mà chạm lại ngay là chạm đúp, không phải muốn bỏ tiếp món vừa dồn lên.
    if (now - removedAt < DOUBLE_TAP_MS) return;
    const batch = now - removedAt < UNDO_MS ? removedBatch.filter((item) => !cart.lines.some((current) => current.key === item.line.key)) : [];
    batch.push({ line, index: Math.max(0, cart.lines.findIndex((item) => item.key === line.key)) });
    removedBatch = batch;
    removedAt = now;
    cart.remove(line.key);
    openSnackbar({
      text: batch.length > 1 ? `Đã bỏ ${batch.length} sản phẩm khỏi giỏ` : `Đã bỏ ${getToastName(line)} khỏi giỏ`, type: "default", icon: false, duration: UNDO_MS,
      action: { text: "Hoàn tác", close: true, onClick: () => {
        // Trả lại theo thứ tự ngược để mỗi món về đúng chỗ cũ.
        [...batch].reverse().forEach((item) => cart.restore(item.line, item.index));
        removedBatch = [];
        removedAt = -Infinity;
      } },
    });
  }, [cart, openSnackbar]);
  return cart ? { add, buyNow, remove, notify } : null;
};

const formatQuantity = (quantity: number) => quantity.toLocaleString("vi-VN");
const getCartQuantity = (lines: CartLine[], skuId: string) => lines.find((line) => line.key === cartLineKey(skuId))?.quantity ?? 0;

/** Vì sao không thêm được nữa: giỏ đã lấy hết số còn trong kho, hoặc chạm mức tối đa của app. `null`: thêm được. */
export const describeCartLimit = (inCart: number, quantity: number, unit: string, stock: number | null | undefined): string | null => {
  const max = getMaxQuantity(stock);
  if (inCart + quantity <= max) return null;
  const piece = unit.toLocaleLowerCase("vi");
  const byStock = max < MAX_CART_QUANTITY;
  if (inCart >= max) return byStock ? `Kho còn ${formatQuantity(max)} ${piece}, giỏ của bạn đã có đủ.` : `Giỏ đã đủ ${formatQuantity(max)} ${piece} cho sản phẩm này.`;
  if (!inCart) return `Kho chỉ còn ${formatQuantity(max)} ${piece}.`;
  return `${byStock ? `Kho còn ${formatQuantity(max)} ${piece}, giỏ` : "Giỏ"} đang có ${formatQuantity(inCart)} ${piece}, chỉ thêm được tối đa ${formatQuantity(max - inCart)} ${piece} nữa.`;
};

/** Ảnh máy của thẻ hoặc dòng đang chứa nút vừa bấm. */
const findPhoto = (button: Element | null) => button?.closest(".product-card, .result-row")?.querySelector(".public-image__source");

/** "Giá sỉ −3% từ 1 thùng". Đứng riêng được: ở dòng kết quả tìm kiếm nó chiếm trọn một hàng dưới nút mua. */
export const OrderTierLabel = ({ product, variant }: { product: ProductCardDto; variant?: VariantDto | null }) => {
  const { unitPrice, priceTiers, packSize, unit } = getSellable(product, variant);
  const first = priceTiers[0];
  const percent = first ? getDiscountPercent(first.unit_price, unitPrice) : null;
  if (!first || !percent) return null;
  const from = packSize && first.min_quantity % packSize === 0
    ? `${formatQuantity(first.min_quantity / packSize)}\u00a0thùng` : `${formatQuantity(first.min_quantity)}\u00a0${unit.toLocaleLowerCase("vi")}`;
  return <small className="order-preview-price__tier"><UiIcon name="tag" size={13} />Giá sỉ −{percent}% từ&nbsp;{from}</small>;
};

/** "Còn 48 chiếc" dưới giá. Hàng không thêm được vào giỏ thì chính nút trên thẻ đã ghi "Đặt trước" hoặc "Hỏi hàng", khỏi lặp lại. */
export const OrderStock = ({ product }: { product: ProductCardDto }) => {
  const cart = useOrderCart();
  const available = product.availability === "IN_STOCK" && product.availability_confirmed !== false;
  if (cart && !available) return null;
  return <small className={`availability-chip${available ? "" : " availability-chip--preorder"}`}>{getStockLabel(product)}</small>;
};

/** Giá bán công khai kèm đơn vị, hiện cả khi chưa bật đặt hàng. `brief`: chỉ giá, không kèm lời giải thích và dòng giá sỉ. */
export const OrderPrice = ({ product, variant, brief = false }: { product: ProductCardDto; variant?: VariantDto | null; brief?: boolean }) => {
  const cart = useOrderCart();
  const sellable = getSellable(product, variant);
  const percent = getDiscountPercent(sellable.unitPrice, sellable.listPrice);
  return <span className="order-preview-price">
    <strong>{sellable.unitPrice === null ? formatUnitPrice(null, sellable.unit) : <>{formatOrderMoney(sellable.unitPrice)}<wbr /><span className="order-preview-price__unit">/{sellable.unit.toLocaleLowerCase("vi")}</span></>}</strong>
    {percent && sellable.listPrice ? <span className="order-preview-price__list"><s aria-label={`Giá niêm yết ${formatOrderMoney(sellable.listPrice)}`}>{formatOrderMoney(sellable.listPrice)}</s><em>−{percent}%</em></span> : null}
    {brief ? null : <OrderTierLabel product={product} variant={variant} />}
    {sellable.unitPrice === null && !brief ? <small>{!cart ? "Gửi yêu cầu để được báo giá" : canOrderSellable(sellable) ? "Hoa\u00a0Nam sẽ báo giá khi xác nhận đơn" : "Hoa\u00a0Nam báo giá khi có hàng"}</small> : null}
  </span>;
};

/**
 * Quantity price breaks on the detail page: every row, the one that applies
 * now highlighted, and a one-tap jump to the next break.
 */
export const OrderPriceTiers = ({ basePrice, tiers, unit, packSize, quantity, max = MAX_CART_QUANTITY, onChange }: {
  basePrice: number | null;
  tiers: PriceTierDto[];
  /** Số nhiều nhất còn đặt được: bậc giá vượt quá thì không mời khách lấy. */
  max?: number;
  unit: string;
  packSize?: number | null;
  quantity: number;
  onChange: (quantity: number) => void;
}) => {
  if (basePrice === null || !tiers.length) return null;
  const piece = unit.toLocaleLowerCase("vi");
  const current = getTierPrice(basePrice, tiers, quantity);
  const next = getNextTier(basePrice, tiers, quantity);
  const rows = [{ label: `${tiers[0].min_quantity > 2 ? `1–${formatQuantity(tiers[0].min_quantity - 1)}` : "1"} ${piece}`, price: basePrice, min: 1 },
    ...tiers.map((tier) => ({ label: formatTierThreshold(tier, unit, packSize), price: tier.unit_price, min: tier.min_quantity }))]
    // "Từ 1 thùng (20 chiếc)": phần trong ngoặc xuống dòng phụ, không gãy giữa ngoặc.
    .map((row) => ({ ...row, label: row.label.replace(/ \(.+\)$/, ""), detail: row.label.match(/\((.+)\)$/)?.[1] }));
  return <section className="order-tiers" aria-label="Giá sỉ theo số lượng">
    <h3><UiIcon name="tag" size={16} />Giá sỉ theo số lượng</h3>
    <ul>{rows.map((row) => {
      const active = row.price === current && quantity >= row.min;
      const percent = getDiscountPercent(row.price, basePrice);
      return <li key={row.min} className={active ? "is-active" : undefined} aria-current={active ? "true" : undefined}>
        <span>{row.label}{row.detail ? <small>{row.detail}</small> : null}</span>
        <span className="order-tiers__price"><b>{formatOrderMoney(row.price)}<small>/{piece}</small></b>{percent ? <em>−{percent}%</em> : <em aria-hidden="true" />}</span>
      </li>;
    })}</ul>
    {/* Tới bậc cao nhất vẫn giữ một dòng ở đây: mất dòng này thì nút bên dưới nhảy lên đúng chỗ ngón tay vừa chạm. */}
    {next && next.tier.min_quantity > max ? <p className="buy-hint"><span>{max < MAX_CART_QUANTITY ? "Kho còn" : "Mỗi sản phẩm đặt tối đa"} {formatQuantity(max)}{"\u00a0"}{piece}. Cần nhiều hơn, bạn gọi Hoa&nbsp;Nam để được báo giá.</span></p> : next ? <p className="buy-hint">
      <span>Thêm <b>{formatQuantity(next.missing)} {piece}</b> để được <i>{formatOrderMoney(next.tier.unit_price)}/{piece}</i></span>
      <button type="button" onClick={() => onChange(next.tier.min_quantity)}>Lấy {formatQuantity(next.tier.min_quantity)} {piece}</button>
    </p> : <p className="buy-hint buy-hint--done" role="status"><UiIcon name="checkCircle" size={16} /><span>Bạn đang được giá sỉ tốt nhất</span></p>}
  </section>;
};

/** Cart line: what the tier saves now, or how far the next one is. */
export const OrderTierNudge = ({ basePrice, unitPrice, tiers, unit, quantity, max = MAX_CART_QUANTITY, onChange }: {
  basePrice: number | null;
  unitPrice: number | null;
  tiers?: PriceTierDto[];
  unit: string;
  quantity: number;
  max?: number;
  onChange: (quantity: number) => void;
}) => {
  if (basePrice === null || !tiers?.length) return null;
  const piece = unit.toLocaleLowerCase("vi");
  const next = getNextTier(basePrice, tiers, quantity);
  const applied = unitPrice !== null && unitPrice < basePrice;
  return <>
    {applied ? <p className="buy-hint buy-hint--done"><UiIcon name="checkCircle" size={16} /><span>Đã áp dụng giá sỉ, tiết kiệm {formatOrderMoney((basePrice - (unitPrice ?? basePrice)) * quantity)}</span></p> : null}
    {next && next.tier.min_quantity <= max ? <p className="buy-hint"><span>Từ {formatQuantity(next.tier.min_quantity)}{"\u00a0"}{piece} còn <i>{formatOrderMoney(next.tier.unit_price)}/{piece}</i></span>
      <button type="button" onClick={() => onChange(next.tier.min_quantity)}>Thêm {formatQuantity(next.missing)} {piece}</button></p> : null}
  </>;
};

/** `max`: mức cửa hàng cho đặt mỗi sản phẩm, thường là mức của app. */
export const OrderQuantity = ({ quantity, onChange, label, max = MAX_CART_QUANTITY, unit }: { quantity: number; onChange: (quantity: number) => void; label: string; max?: number; /** Có đơn vị: `max` là số còn trong kho, câu báo nói theo kho. */ unit?: string }) => {
  const [text, setText] = useState(String(quantity));
  const [overMax, setOverMax] = useState(false);
  useEffect(() => { setText(String(quantity)); if (quantity !== max) setOverMax(false); }, [max, quantity]);
  useEffect(() => {
    if (!overMax) return undefined;
    const timer = window.setTimeout(() => setOverMax(false), OVER_MAX_MS);
    return () => window.clearTimeout(timer);
  }, [overMax]);
  const type = (raw: string) => {
    const value = typeQuantity(raw);
    // Gõ quá mức tối đa: bỏ chữ số vừa gõ, giữ nguyên số đang có và nói rõ. Không tự nhảy lên mức tối đa: khách gõ nhầm một phím không thể thành đơn 9.999 chiếc.
    if (Number(value) > max) { setOverMax(true); return; }
    setText(value);
    setOverMax(false);
    if (value.trim() && validCartQuantity(Number(value))) onChange(Number(value));
  };
  return <><div className="order-quantity" role="group" aria-label={`Số lượng ${label}`}>
    <button type="button" aria-label={`Giảm số lượng ${label}`} disabled={quantity <= 1} onClick={() => onChange(quantity - 1)}><UiIcon name="minus" size={18} /></button>
    <input className="order-quantity__input" type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" maxLength={8} aria-label={`Số lượng ${label}`} value={text} onChange={(event) => type(event.target.value)} onFocus={(event) => event.target.select()} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} onBlur={() => setText(String(quantity))} />
    <button type="button" aria-label={`Tăng số lượng ${label}`} disabled={quantity >= max} onClick={() => onChange(quantity + 1)}><UiIcon name="plus" size={18} /></button>
  </div>{overMax ? <small className="order-quantity__max" role="status">{unit && max < MAX_CART_QUANTITY ? `Kho còn ${formatQuantity(max)} ${unit.toLocaleLowerCase("vi")}` : `Tối đa ${formatQuantity(max)} mỗi sản phẩm`}</small> : null}</>;
};

/**
 * Quy đổi thùng dưới ô số lượng (đơn vẫn tính theo chiếc). Chưa đủ một thùng thì nút lấy đúng một thùng,
 * đủ rồi mới cộng thêm. `tiers`: bậc giá kế tiếp trùng đúng số đó thì chỉ để một nút, ở dòng giá sỉ.
 */
export const OrderPackHint = ({ quantity, packSize, unit, tiers, basePrice, max = MAX_CART_QUANTITY, onChange }: {
  quantity: number;
  packSize?: number | null;
  unit: string;
  tiers?: PriceTierDto[];
  basePrice?: number | null;
  max?: number;
  onChange?: (quantity: number) => void;
}) => {
  const conversion = getPackConversion(quantity, packSize);
  if (!conversion || !packSize) return null;
  const piece = unit.toLocaleLowerCase("vi");
  const { packs, loose } = conversion;
  const next = packs ? quantity + packSize : packSize;
  const sameAsTier = getNextTier(basePrice ?? null, tiers, quantity)?.tier.min_quantity === next;
  return <p className="buy-hint"><span>{packs
    ? `${formatQuantity(quantity)}\u00a0${piece} = ${formatQuantity(packs)}\u00a0thùng${loose ? ` và\u00a0${formatQuantity(loose)}\u00a0${piece}\u00a0lẻ` : ""}` : `1\u00a0thùng có ${formatQuantity(packSize)}\u00a0${piece}`}</span>
    {onChange && !sameAsTier && next <= max ? <button type="button" onClick={() => onChange(next)}>{packs ? "Thêm 1 thùng" : "Lấy 1 thùng"}</button> : null}</p>;
};

/** Thành phần còn trên màn hay không: mạng chậm, lúc có kết quả khách có thể đã sang chỗ khác. */
export const useStillHere = () => {
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  return here;
};

/** Lời báo sau "Mua lại". `null`: mọi món đã vào giỏ, mở giỏ ra là thấy, không cần nói thêm. */
export const describeReorder = (code: string, { added, kept, skipped, failed, limited = [], full = 0 }: ReorderResult): string | null => {
  const gone = skipped.length === 1 && skipped[0].label ? `${skipped[0].label} hiện hết hàng hoặc ngừng bán`
    : skipped.length ? `${skipped.length} sản phẩm hiện hết hàng hoặc ngừng bán` : null;
  const over = full ? `Giỏ đã đủ ${MAX_CART_LINES} sản phẩm khác nhau nên ${added ? "" : "chưa thêm được "}${full} sản phẩm${added ? " chưa vào giỏ" : ""}` : null;
  if (!added && !kept) return over ?? (failed ? `Chưa tải được sản phẩm của đơn ${code}. Vui lòng thử lại` : gone && skipped.length === 1 ? gone : "Các sản phẩm trong đơn này hiện không còn nhận đặt hàng");
  if (!kept && !gone && !failed && !limited.length && !over) return null;
  return [
    added ? `Đã thêm ${added} sản phẩm vào giỏ` : "Các sản phẩm của đơn này đã có sẵn trong giỏ",
    added && kept ? `${kept} sản phẩm đã có sẵn trong giỏ` : null,
    ...limited,
    gone,
    over,
    failed ? `${failed} sản phẩm chưa tải được, bạn bấm Mua lại lần nữa để thêm` : null,
  ].filter(Boolean).join(". ");
};

/** "Mua lại": adds what can still be ordered, then opens the cart. */
export const useReorder = () => {
  const cart = useOrderCart();
  const actions = useCartActions();
  const navigate = useNavigate();
  const here = useStillHere();
  const [pending, setPending] = useState<string | null>(null);
  const reorder = async (code: string, lines: OrderHistoryLine[]) => {
    if (!cart || !actions || pending) return;
    setPending(code);
    const result = await cart.reorder(lines);
    const said = describeReorder(code, result);
    if (here.current) setPending(null);
    if (!result.added && !result.kept) { if (said) actions.notify(said, false); return; }
    // Khách đã rời trang đơn hàng thì chỉ báo, không kéo khách khỏi chỗ đang xem.
    if (here.current) navigate("/cart", { animate: false });
    else { actions.notify(said ?? `Đã thêm ${result.added} sản phẩm vào giỏ`); return; }
    if (said) actions.notify(said, false);
  };
  return { reorder, pending };
};

/**
 * Thêm nhanh từ thẻ. Thẻ là đúng một mã hàng, nên đọc lại sản phẩm rồi thêm đúng mã đó, kể cả khi dòng máy còn nhiều mã khác.
 * Chỉ khi máy chủ không cho biết phiên bản nào là của thẻ này mới mở trang chi tiết để khách chọn, không đoán hộ.
 */
export const OrderAddButton = ({ product }: { product: ProductCardDto }) => {
  const cart = useOrderCart();
  const actions = useCartActions();
  const { api } = useAppContext();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const stepperRef = useRef<HTMLDivElement | null>(null);
  const loweredAt = useRef(-Infinity);
  const here = useStillHere();
  const quoteWorkflow = useOptionalQuoteWorkflow();
  if (!cart || !actions) return null;
  const cardSellable = getSellable(product);
  if (!canOrderSellable(cardSellable)) {
    // Hết hàng (hoặc chưa xác nhận tồn): không để trống chân thẻ. Đặt trước dùng
    // chung luồng "Đăng ký đặt trước" của trang chi tiết (gửi yêu cầu cho Hoa Nam).
    const preorder = cardSellable.confirmed || cardSellable.availability !== "IN_STOCK";
    const onClick = () => {
      if (!quoteWorkflow) {
        navigate(`/products/${encodeURIComponent(product.slug)}`, { animate: false });
        return;
      }
      quoteWorkflow.setSelectedItems([{ product_id: product.product_id, variant_id: null, quantity: null }]);
      quoteWorkflow.rememberSelectedProducts([{ ...createProductSelectionSnapshot(product), preorder }]);
      // Đặt trước: sản phẩm đã chọn sẵn, vào thẳng form đăng ký (không qua danh sách chọn).
      navigate(preorder ? "/quote" : "/selection", { animate: false });
    };
    return <button type="button" className={`order-add-button order-add-button--${preorder ? "preorder" : "request"}`}
      aria-label={preorder ? `Đăng ký đặt trước ${product.name}` : `Gửi yêu cầu đặt ${product.name}`} onClick={onClick}>
      <UiIcon name={preorder ? "clock" : "send"} size={17} />{preorder ? "Đặt trước" : "Hỏi hàng"}
    </button>;
  }
  const inCart = cart.lines.filter((line) => line.product.product_id === product.product_id).reduce((sum, line) => sum + line.quantity, 0);
  const openDetail = () => navigate(`/products/${encodeURIComponent(product.slug)}`, { animate: false });
  const quickAdd = async () => {
    setPending(true);
    const response = await api.getProduct(product.slug).catch(() => null);
    const stays = here.current;
    if (stays) setPending(false);
    if (!response || !isApiSuccess(response)) {
      const gone = response?.error_code === "PRODUCT_NOT_FOUND" || response?.error_code === "PRODUCT_NOT_AVAILABLE";
      actions.notify(gone ? "Sản phẩm này đã ngừng bán" : "Chưa thêm được vào giỏ. Vui lòng thử lại", false);
      return;
    }
    const detail = response.data;
    const { variant, sure } = pickVariant(getVisibleVariants(detail.variants), detail.product_id);
    if (!sure) {
      if (!stays) return;
      actions.notify("Chọn phiên bản trước khi thêm vào giỏ", false);
      openDetail();
      return;
    }
    // Vừa hết hàng trong lúc khách xem danh sách: mở trang chi tiết, ở đó có nút đặt trước.
    if (!canOrderSellable(getSellable(detail, variant))) { if (stays) openDetail(); return; }
    // Thẻ còn trên màn thì chính nó đổi thành bộ − số +, không thì phải báo bằng lời.
    markAdded(stays ? buttonRef.current?.closest(".product-card, .result-row") : null);
    if (actions.add(detail, 1, variant, { silent: stays }) && stays) flyToCart(findPhoto(buttonRef.current), buttonRef.current);
  };
  // Đã có đúng một dòng trong giỏ: thẻ thành bộ tăng/giảm "− số +" để bớt ngay tại chỗ.
  const cardLines = cart.lines.filter((line) => line.product.product_id === product.product_id);
  if (cardLines.length === 1) {
    const line = cardLines[0];
    // Dòng của đúng mã trên thẻ thì theo số còn mà thẻ đang ghi, không theo số đã lưu trong giỏ từ lần trước.
    const own = isOwnSkuLine(line);
    const full = describeCartLimit(line.quantity, 1, line.unit, own ? cardSellable.stock : line.stock);
    return <div ref={stepperRef} className="order-card-stepper" role="group" aria-label={`Số lượng ${product.name} trong giỏ`}>
      <button type="button" aria-label={line.quantity <= 1 ? `Bỏ ${product.name} khỏi giỏ` : `Giảm 1 ${product.name}`}
        onClick={() => {
          if (line.quantity > 1) { loweredAt.current = Date.now(); cart.updateQuantity(line.key, line.quantity - 1); return; }
          if (Date.now() - loweredAt.current >= DOUBLE_TAP_MS) actions.remove(line);
        }}>
        <UiIcon name={line.quantity <= 1 ? "trash" : "minus"} size={17} />
      </button>
      <output aria-live="polite"><b>{formatQuantity(line.quantity)}</b><small>trong giỏ</small></output>
      <button type="button" aria-label={`Thêm 1 ${product.name}`} aria-disabled={full ? true : undefined}
        onClick={() => {
          // Hết số trong kho thì nói ra, không để nút im lặng.
          if (full) { actions.notify(full, false); return; }
          if (own) cart.add(product, 1); else cart.updateQuantity(line.key, line.quantity + 1);
          flyToCart(findPhoto(stepperRef.current), stepperRef.current);
        }}>
        <UiIcon name="plus" size={17} />
      </button>
    </div>;
  }
  return <button ref={buttonRef} type="button" className={`order-add-button${inCart ? " is-in-cart" : ""}`} disabled={pending} aria-busy={pending}
    aria-label={inCart ? `Thêm 1 ${product.name} (đang có ${inCart} trong giỏ)` : `Thêm ${product.name} vào giỏ`} onClick={() => void quickAdd()}>
    <UiIcon name={pending ? "loaderCircle" : "plus"} size={18} />{inCart ? <>Thêm <b title="Đang có trong giỏ">{inCart}</b></> : "Thêm vào giỏ"}
  </button>;
};

/** "Mua thêm X để được miễn phí giao hàng", from the P1 threshold. */
export const FreeShippingBar = ({ subtotal, freeShippingFrom, compact = false }: { subtotal: number; freeShippingFrom: number | null | undefined; compact?: boolean }) => {
  const progress = getFreeShippingProgress(subtotal, freeShippingFrom);
  if (!progress) return null;
  const done = progress.remaining === 0;
  return <div className={`order-freeship${done ? " is-done" : ""}${compact ? " is-compact" : ""}`} role="status">
    <p><UiIcon name={done ? "checkCircle" : "truck"} size={17} />{done
      ? <span>Đơn của bạn được <b>miễn phí giao hàng</b></span>
      : <span>Mua thêm <b>{formatOrderMoney(progress.remaining)}</b> để được miễn{"\u00a0"}phí giao{"\u00a0"}hàng</span>}</p>
    <span className="order-freeship__track" aria-hidden="true"><i style={{ width: `${Math.round(progress.ratio * 100)}%` }} /></span>
  </div>;
};

/**
 * Phần mua trong trang chi tiết, nằm dưới giá: quy đổi thùng, giá sỉ, "Mua ngay" và lối vào giỏ.
 * Số lượng và nút chính ("Thêm vào giỏ" / "Đăng ký đặt trước") nằm ở thanh đáy.
 */
export const OrderDetailPurchase = ({ product, variant, quantity, onQuantityChange }: {
  product: ProductDetailDto;
  variant?: VariantDto | null;
  quantity: number;
  onQuantityChange: (quantity: number) => void;
}) => {
  const cart = useOrderCart();
  const actions = useCartActions();
  const navigate = useNavigate();
  if (!cart || !actions) return null;
  const sellable = getSellable(product, variant);
  if (!sellable.confirmed && sellable.availability === "IN_STOCK") {
    return <section className="order-detail-purchase" aria-label="Yêu cầu đặt hàng">
      <p>Hoa&nbsp;Nam chưa cập nhật tình trạng hàng của {variant && (product.variants?.length ?? 0) > 1 ? `phiên bản “${variant.variant_name}”` : "sản phẩm này"} trên app. Gửi yêu cầu để được kiểm tra hàng và báo giá.</p>
    </section>;
  }
  if (!canOrderSellable(sellable)) {
    return <section className="order-detail-purchase order-detail-purchase--preorder" aria-label="Đặt trước">
      <h2>Đặt trước thế nào?</h2>
      <ol>
        <li>Để lại số lượng và số điện thoại</li>
        <li>{PREORDER_PROMISE}</li>
        <li>Bạn đồng ý thì mới lên đơn</li>
      </ol>
    </section>;
  }
  const full = isCartFull(cart.lines, sellable.skuId);
  const unit = sellable.unit.toLocaleLowerCase("vi");
  const max = getMaxQuantity(sellable.stock);
  const inCart = cart.lines.find((line) => line.key === cartLineKey(sellable.skuId))?.quantity ?? 0;
  return <section className="order-detail-purchase" aria-label="Đặt hàng">
    <OrderPackHint quantity={quantity} packSize={sellable.packSize} unit={sellable.unit} tiers={sellable.priceTiers} basePrice={sellable.unitPrice} max={max} onChange={onQuantityChange} />
    <OrderPriceTiers basePrice={sellable.unitPrice} tiers={sellable.priceTiers} unit={sellable.unit} packSize={sellable.packSize} quantity={quantity} max={max} onChange={onQuantityChange} />
    {full ? <p>Giỏ tối đa {MAX_CART_LINES} dòng sản phẩm. Hãy bớt một sản phẩm trước khi thêm.</p> : null}
    <button type="button" className="order-button order-button--secondary order-detail-purchase__now" disabled={full} onClick={() => actions.buyNow(product, quantity, variant)}>Mua ngay</button>
    {/* Nằm dưới "Mua ngay": vừa thêm vào giỏ xong thì nút này vẫn đứng yên dưới ngón tay. */}
    <p className="order-detail-purchase__in-cart" role="status" hidden={!inCart}>
      {inCart ? <><UiIcon name="checkCircle" size={18} /><span>Đang có <b>{formatQuantity(inCart)} {unit}</b> trong giỏ</span>
        <button type="button" className="stage-link" onClick={() => navigate("/cart", { animate: false })}>Xem giỏ<UiIcon name="chevronRight" size={16} /></button></> : null}
    </p>
  </section>;
};

/**
 * Thanh đáy trang chi tiết: số lượng và một nút chính "Thêm vào giỏ". Thêm xong thì chính nút đổi thành
 * "Đã thêm" và ảnh máy bay xuống tab Giỏ hàng; không bật thêm thông báo che mất giá. Hai câu chồng lên nhau
 * trong cùng một khung nên thanh mua không cao lên thấp xuống khi đổi chữ.
 */
export const OrderStickyBuy = ({ product, variant, quantity, onQuantityChange }: {
  product: ProductCardDto;
  variant?: VariantDto | null;
  quantity: number;
  onQuantityChange: (quantity: number) => void;
}) => {
  const cart = useOrderCart();
  const actions = useCartActions();
  const [added, setAdded] = useState(0);
  const tappedAt = useRef(-Infinity);
  useEffect(() => {
    if (!added) return undefined;
    const timer = window.setTimeout(() => setAdded(0), ADDED_MS);
    return () => window.clearTimeout(timer);
  }, [added]);
  if (!cart || !actions) return null;
  const sellable = getSellable(product, variant);
  const full = isCartFull(cart.lines, sellable.skuId);
  const unitPrice = getTierPrice(sellable.unitPrice, sellable.priceTiers, quantity);
  const label = variant?.primary_code ?? product.primary_code ?? product.model ?? product.name;
  return <div className="order-sticky-buy">
    <OrderQuantity quantity={quantity} onChange={onQuantityChange} label={label} max={getMaxQuantity(sellable.stock)} unit={sellable.unit} />
    <button type="button" className={`order-sticky-buy__add${added ? " is-added" : ""}`} disabled={full} onClick={(event) => {
      // Chạm đúp là một lần thêm.
      if (Date.now() - tappedAt.current < DOUBLE_TAP_MS) return;
      tappedAt.current = Date.now();
      if (!actions.add(product, quantity, variant, { silent: true })) return;
      setAdded(Date.now());
      flyToCart(document.querySelector(".pd-stage .public-image__source"), event.currentTarget);
    }}>
      <span className="order-sticky-buy__label"><b>Thêm vào giỏ</b><b><UiIcon name="check" size={18} />Đã thêm</b></span>
      {unitPrice !== null ? <small>{formatOrderMoney(unitPrice * quantity)}</small> : null}
    </button>
    <span className="order-visually-hidden" role="status">{added ? `Đã thêm ${formatQuantity(quantity)} ${sellable.unit.toLocaleLowerCase("vi")} vào giỏ` : ""}</span>
  </div>;
};
