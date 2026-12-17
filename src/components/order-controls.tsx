import { useCallback, useEffect, useState } from "react";
import { useNavigate, useSnackbar } from "zmp-ui";

import { UiIcon } from "@/components/ui-icon";
import { canOrderSellable, cartLineKey, formatOrderMoney, formatPackConversion, formatUnitPrice, getFreeShippingProgress, getSellable, isCartFull, MAX_CART_LINES, MAX_CART_QUANTITY, validCartQuantity } from "@/order/cart-model";
import { useAppContext } from "@/state/app-context";
import { useOrderCart } from "@/state/order-context";
import { isApiSuccess, ProductCardDto, VariantDto } from "@/types/public-api";

/**
 * Adds to the cart and stays on the page, with a "Xem giỏ" shortcut, so a
 * customer buying several tools is not bounced to the cart after each one.
 * `buyNow` adds and goes straight to checkout.
 */
export const useCartActions = () => {
  const cart = useOrderCart();
  const navigate = useNavigate();
  const { openSnackbar } = useSnackbar();
  const notify = useCallback((text: string, withCart = true) => openSnackbar({
    // Typed snackbars draw their icon from a font hosted by Zalo, which may
    // not load; the plain style reads the same everywhere.
    text, type: "default", icon: false, duration: 3500,
    ...(withCart ? { action: { text: "Xem giỏ", close: true, onClick: () => navigate("/cart", { animate: false }) } } : {}),
  }), [navigate, openSnackbar]);
  const add = useCallback((product: ProductCardDto, quantity: number, variant?: VariantDto | null) => {
    if (!cart) return false;
    if (!cart.add(product, quantity, variant)) {
      notify(isCartFull(cart.lines, getSellable(product, variant).skuId) ? `Giỏ tối đa ${MAX_CART_LINES} dòng sản phẩm.` : "Không thể thêm sản phẩm này vào giỏ.", false);
      return false;
    }
    notify(`Đã thêm ${quantity} ${getSellable(product, variant).unit.toLocaleLowerCase("vi")} vào giỏ`);
    return true;
  }, [cart, notify]);
  const buyNow = useCallback((product: ProductCardDto, quantity: number, variant?: VariantDto | null) => {
    if (!cart) return;
    // Already in the cart counts as success: go on with what is there.
    const key = cartLineKey(getSellable(product, variant).skuId);
    if (cart.add(product, quantity, variant) || cart.lines.some((line) => line.key === key)) navigate("/checkout", { animate: false });
    else notify(`Giỏ tối đa ${MAX_CART_LINES} dòng sản phẩm.`, false);
  }, [cart, navigate, notify]);
  return cart ? { add, buyNow, notify } : null;
};

/** App PV price with its selling unit. Shown only while ordering is live. */
export const OrderPrice = ({ product, variant }: { product: ProductCardDto; variant?: VariantDto | null }) => {
  const cart = useOrderCart();
  if (!cart) return null;
  const sellable = getSellable(product, variant);
  return <span className="order-preview-price">
    <strong>{formatUnitPrice(sellable.unitPrice, sellable.unit)}</strong>
    {cart.mockMode ? <small>Giá mẫu · DEV</small> : sellable.unitPrice === null ? <small>Hoa Nam sẽ báo giá khi xác nhận đơn</small> : null}
  </span>;
};

/** DEV mock only: makes it explicit that nothing is sent to Hoa Nam. */
export const OrderPreviewBanner = () => {
  const cart = useOrderCart();
  const navigate = useNavigate();
  if (!cart?.mockMode) return null;
  return <aside className="order-preview-banner" aria-label="Chế độ dữ liệu mẫu"><span><b>DEV · DỮ LIỆU MẪU</b><small>Giá và đơn hàng là mẫu, không gửi tới Hoa Nam.</small></span><button type="button" onClick={() => navigate("/cart", { animate: false })}><UiIcon name="shoppingCart" size={20} />Giỏ hàng <output aria-label="Số lượng trong giỏ">{cart.count}</output></button></aside>;
};

export const OrderQuantity = ({ quantity, onChange, label }: { quantity: number; onChange: (quantity: number) => void; label: string }) => {
  const [text, setText] = useState(String(quantity));
  useEffect(() => setText(String(quantity)), [quantity]);
  return <div className="order-quantity" role="group" aria-label={`Số lượng ${label}`}>
    <button type="button" aria-label={`Giảm số lượng ${label}`} disabled={quantity <= 1} onClick={() => onChange(quantity - 1)}>−</button>
    <input type="number" inputMode="numeric" min={1} max={MAX_CART_QUANTITY} step={1} aria-label={`Số lượng ${label}`} value={text} onChange={(event) => { const value = event.target.value; setText(value); if (value.trim() && validCartQuantity(Number(value))) onChange(Number(value)); }} onBlur={() => setText(String(quantity))} />
    <button type="button" aria-label={`Tăng số lượng ${label}`} disabled={quantity >= MAX_CART_QUANTITY} onClick={() => onChange(quantity + 1)}>+</button>
  </div>;
};

/**
 * Carton conversion under a quantity. Orders are counted in pieces; the
 * shortcut adds one full carton's worth of pieces.
 */
export const OrderPackHint = ({ quantity, packSize, unit, onChange }: {
  quantity: number;
  packSize?: number | null;
  unit: string;
  onChange?: (quantity: number) => void;
}) => {
  const text = formatPackConversion(quantity, packSize, unit);
  if (!text || !packSize) return null;
  const next = Math.min(MAX_CART_QUANTITY, quantity + packSize);
  return <p className="order-pack-hint"><span>Quy đổi: {text}</span>{onChange && next > quantity
    ? <button type="button" onClick={() => onChange(next)}>+ 1 thùng ({packSize} {unit.toLocaleLowerCase("vi")})</button> : null}</p>;
};

/**
 * Card quick add. A card does not carry SKU variants, so the product is read
 * first: one sellable SKU is added straight away; several open the detail
 * screen to choose the exact SKU (chiếc/thùng…) instead of guessing an id
 * P2 might reject.
 */
export const OrderAddButton = ({ product }: { product: ProductCardDto }) => {
  const cart = useOrderCart();
  const actions = useCartActions();
  const { api } = useAppContext();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  if (!cart || !actions || !canOrderSellable(getSellable(product))) return null;
  const inCart = cart.lines.filter((line) => line.product.product_id === product.product_id).reduce((sum, line) => sum + line.quantity, 0);
  const openDetail = () => navigate(`/products/${encodeURIComponent(product.slug)}`, { animate: false });
  const quickAdd = async () => {
    setPending(true);
    const response = await api.getProduct(product.slug);
    setPending(false);
    if (!isApiSuccess(response)) { openDetail(); return; }
    const detail = response.data;
    const sellable = (detail.variants ?? []).filter((variant) => canOrderSellable(getSellable(detail, variant)));
    if ((detail.variants?.length ?? 0) > 1) {
      actions.notify("Chọn quy cách trước khi thêm vào giỏ.", false);
      openDetail();
      return;
    }
    if (detail.variants?.length === 1 && !sellable.length) { openDetail(); return; }
    actions.add(detail, 1, sellable[0] ?? null);
  };
  return <button type="button" className={`order-add-button${inCart ? " is-in-cart" : ""}`} disabled={pending} aria-busy={pending}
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
      : <span>Mua thêm <b>{formatOrderMoney(progress.remaining)}</b> để được miễn phí giao hàng</span>}</p>
    <span className="order-freeship__track" aria-hidden="true"><i style={{ width: `${Math.round(progress.ratio * 100)}%` }} /></span>
  </div>;
};

export const OrderDetailPurchase = ({ product, variant, quantity, onQuantityChange, onPreorder, onRequest }: {
  product: ProductCardDto;
  variant?: VariantDto | null;
  quantity: number;
  onQuantityChange: (quantity: number) => void;
  /** Out-of-stock SKU: leave details through the quote request. */
  onPreorder: () => void;
  /** Stock status not confirmed by the backend: ask Hoa Nam instead. */
  onRequest: () => void;
}) => {
  const cart = useOrderCart();
  const actions = useCartActions();
  if (!cart || !actions) return null;
  const sellable = getSellable(product, variant);
  const label = variant?.primary_code ?? product.primary_code ?? product.model ?? product.name;
  if (!sellable.confirmed && sellable.availability === "IN_STOCK") {
    return <section className="order-detail-purchase" aria-label="Yêu cầu đặt hàng">
      <OrderPrice product={product} variant={variant} />
      <p>Hoa Nam chưa cập nhật tình trạng hàng của {variant ? `quy cách “${variant.variant_name}”` : "sản phẩm này"} trên app. Gửi yêu cầu để được kiểm tra hàng và báo giá.</p>
      <button type="button" className="order-button" onClick={onRequest}><UiIcon name="send" size={20} />Gửi yêu cầu đặt hàng</button>
    </section>;
  }
  if (!canOrderSellable(sellable)) {
    return <section className="order-detail-purchase" aria-label="Đặt trước">
      <OrderPrice product={product} variant={variant} />
      <p>{variant ? `Quy cách “${variant.variant_name}”` : "Sản phẩm"} đang tạm hết hàng. Để lại thông tin, Hoa Nam sẽ liên hệ khi có hàng.</p>
      <button type="button" className="order-button" onClick={onPreorder}><UiIcon name="clock" size={20} />Đăng ký đặt trước</button>
    </section>;
  }
  const full = isCartFull(cart.lines, sellable.skuId);
  return <section className="order-detail-purchase" aria-label="Đặt hàng">
    <OrderPrice product={product} variant={variant} />
    <div><span>Số lượng ({sellable.unit.toLocaleLowerCase("vi")})</span><OrderQuantity quantity={quantity} onChange={onQuantityChange} label={label} /></div>
    <OrderPackHint quantity={quantity} packSize={sellable.packSize} unit={sellable.unit} onChange={onQuantityChange} />
    <div className="order-buy-actions">
      <button type="button" className="order-button order-button--secondary" disabled={full} onClick={() => actions.add(product, quantity, variant)}><UiIcon name="shoppingCart" size={20} />Thêm vào giỏ</button>
      <button type="button" className="order-button" disabled={full} onClick={() => actions.buyNow(product, quantity, variant)}>Mua ngay</button>
    </div>
    {full ? <p>Giỏ tối đa {MAX_CART_LINES} dòng sản phẩm. Hãy bớt một sản phẩm trước khi thêm.</p> : null}
  </section>;
};

/** Detail sticky bar: price summary plus "Thêm vào giỏ" and "Mua ngay". */
export const OrderStickyBuy = ({ product, variant, quantity }: {
  product: ProductCardDto;
  variant?: VariantDto | null;
  quantity: number;
}) => {
  const cart = useOrderCart();
  const actions = useCartActions();
  if (!cart || !actions) return null;
  const sellable = getSellable(product, variant);
  const full = isCartFull(cart.lines, sellable.skuId);
  return <div className="order-sticky-buy">
    <span className="order-sticky-buy__price">
      <strong>{sellable.unitPrice === null ? "Liên hệ" : formatOrderMoney(sellable.unitPrice * quantity)}</strong>
      <small>{quantity} {sellable.unit.toLocaleLowerCase("vi")}{sellable.unitPrice !== null && quantity > 1 ? ` × ${formatOrderMoney(sellable.unitPrice)}` : ""}</small>
    </span>
    <button type="button" className="order-sticky-buy__add" disabled={full} aria-label="Thêm vào giỏ" onClick={() => actions.add(product, quantity, variant)}><UiIcon name="shoppingCart" size={20} /><span>Thêm</span></button>
    <button type="button" className="order-sticky-buy__now" disabled={full} onClick={() => actions.buyNow(product, quantity, variant)}>Mua ngay</button>
  </div>;
};
