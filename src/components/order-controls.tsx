import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "@/motion/nav";

import { UiIcon } from "@/components/ui-icon";
import { useAppSnackbar } from "@/hooks/use-app-snackbar";
import { flyToCart } from "@/motion/fly-to-cart";
import { canOrderSellable, CartLine, cartLineKey, formatOrderMoney, formatPackConversion, formatUnitPrice, getFreeShippingProgress, getSellable, isCartFull, MAX_CART_LINES, MAX_CART_QUANTITY, validCartQuantity } from "@/order/cart-model";
import { formatTierThreshold, getDiscountPercent, getNextTier, getTierPrice } from "@/order/pricing";
import { useAppContext } from "@/state/app-context";
import { OrderHistoryLine } from "@/order/order-history";
import { useOrderCart } from "@/state/order-context";
import { useOptionalQuoteWorkflow } from "@/state/quote-workflow-context";
import { createProductSelectionSnapshot } from "@/catalogue/product-identity";
import { isApiSuccess, PriceTierDto, ProductCardDto, VariantDto } from "@/types/public-api";

/**
 * Adds to the cart and stays on the page, with a "Xem giỏ" shortcut, so a
 * customer buying several tools is not bounced to the cart after each one.
 * `buyNow` adds and goes straight to checkout.
 */
export const useCartActions = () => {
  const cart = useOrderCart();
  const navigate = useNavigate();
  const { openSnackbar } = useAppSnackbar();
  const notify = useCallback((text: string, withCart = true) => openSnackbar({
    // Typed snackbars draw their icon from a font hosted by Zalo, which may
    // not load; the plain style reads the same everywhere.
    text, type: "default", icon: false, duration: 3500,
    ...(withCart ? { action: { text: "Xem giỏ", close: true, onClick: () => navigate("/cart", { animate: false }) } } : {}),
  }), [navigate, openSnackbar]);
  // `silent`: nơi bấm đã tự báo kết quả (thẻ sản phẩm đổi thành bộ "− số +", trang chi tiết hiện
  // dòng "Đang có … trong giỏ"), nên không bật thêm thông báo che mất chính các nút đó.
  const add = useCallback((product: ProductCardDto, quantity: number, variant?: VariantDto | null, options?: { silent?: boolean }) => {
    if (!cart) return false;
    if (!cart.add(product, quantity, variant)) {
      notify(isCartFull(cart.lines, getSellable(product, variant).skuId) ? `Giỏ tối đa ${MAX_CART_LINES} dòng sản phẩm.` : "Không thể thêm sản phẩm này vào giỏ.", false);
      return false;
    }
    if (!options?.silent) notify(`Đã thêm ${quantity} ${getSellable(product, variant).unit.toLocaleLowerCase("vi")} vào giỏ`);
    return true;
  }, [cart, notify]);
  const buyNow = useCallback((product: ProductCardDto, quantity: number, variant?: VariantDto | null) => {
    if (!cart) return;
    // Already in the cart counts as success: go on with what is there.
    const key = cartLineKey(getSellable(product, variant).skuId);
    if (cart.add(product, quantity, variant) || cart.lines.some((line) => line.key === key)) navigate("/checkout", { animate: false });
    else notify(`Giỏ tối đa ${MAX_CART_LINES} dòng sản phẩm.`, false);
  }, [cart, navigate, notify]);
  // Bỏ khỏi giỏ xong luôn cho hoàn tác: chạm nhầm thùng rác không mất dòng hàng.
  const remove = useCallback((line: CartLine) => {
    if (!cart) return;
    const index = cart.lines.findIndex((item) => item.key === line.key);
    cart.remove(line.key);
    openSnackbar({
      text: "Đã bỏ 1 sản phẩm khỏi giỏ", type: "default", icon: false, duration: 5000,
      action: { text: "Hoàn tác", close: true, onClick: () => cart.restore(line, Math.max(0, index)) },
    });
  }, [cart, openSnackbar]);
  return cart ? { add, buyNow, remove, notify } : null;
};

/** App PV price with its selling unit. Shown only while ordering is live. */
export const OrderPrice = ({ product, variant }: { product: ProductCardDto; variant?: VariantDto | null }) => {
  const cart = useOrderCart();
  if (!cart) return null;
  const sellable = getSellable(product, variant);
  const percent = getDiscountPercent(sellable.unitPrice, sellable.listPrice);
  const firstTier = sellable.priceTiers[0];
  const tierPercent = firstTier ? getDiscountPercent(firstTier.unit_price, sellable.unitPrice) : null;
  return <span className="order-preview-price">
    <strong>{sellable.unitPrice === null ? formatUnitPrice(null, sellable.unit) : <>{formatOrderMoney(sellable.unitPrice)}<span className="order-preview-price__unit"> / {sellable.unit.toLocaleLowerCase("vi")}</span></>}</strong>
    {percent && sellable.listPrice ? <span className="order-preview-price__list"><s aria-label={`Giá niêm yết ${formatOrderMoney(sellable.listPrice)}`}>{formatOrderMoney(sellable.listPrice)}</s><em>−{percent}%</em></span> : null}
    {firstTier && tierPercent ? <small className="order-preview-price__tier"><UiIcon name="tag" size={13} />Giá sỉ −{tierPercent}% {sellable.packSize && firstTier.min_quantity % sellable.packSize === 0 ? `từ ${firstTier.min_quantity / sellable.packSize} thùng` : `từ ${firstTier.min_quantity} ${sellable.unit.toLocaleLowerCase("vi")}`}</small> : null}
    {sellable.unitPrice === null ? <small>Hoa Nam sẽ báo giá khi xác nhận đơn</small> : null}
  </span>;
};

/**
 * Quantity price breaks on the detail page: every row, the one that applies
 * now highlighted, and a one-tap jump to the next break.
 */
export const OrderPriceTiers = ({ basePrice, tiers, unit, packSize, quantity, onChange }: {
  basePrice: number | null;
  tiers: PriceTierDto[];
  unit: string;
  packSize?: number | null;
  quantity: number;
  onChange: (quantity: number) => void;
}) => {
  if (basePrice === null || !tiers.length) return null;
  const piece = unit.toLocaleLowerCase("vi");
  const current = getTierPrice(basePrice, tiers, quantity);
  const next = getNextTier(basePrice, tiers, quantity);
  const rows = [{ label: `${tiers[0].min_quantity > 2 ? `1–${tiers[0].min_quantity - 1}` : "1"} ${piece}`, price: basePrice, min: 1 },
    ...tiers.map((tier) => ({ label: formatTierThreshold(tier, unit, packSize), price: tier.unit_price, min: tier.min_quantity }))];
  return <section className="order-tiers" aria-label="Giá sỉ theo số lượng">
    <h3><UiIcon name="tag" size={16} />Giá sỉ theo số lượng</h3>
    <ul>{rows.map((row) => {
      const active = row.price === current && quantity >= row.min;
      const percent = getDiscountPercent(row.price, basePrice);
      return <li key={row.min} className={active ? "is-active" : undefined} aria-current={active ? "true" : undefined}>
        <span>{row.label}</span>
        <b>{formatOrderMoney(row.price)}<small>/{piece}</small></b>
        {percent ? <em>−{percent}%</em> : <em aria-hidden="true" />}
      </li>;
    })}</ul>
    {next && next.missing <= MAX_CART_QUANTITY - quantity ? <p className="order-tiers__nudge">
      <span>Mua thêm <b>{next.missing} {piece}</b> để được giá {formatOrderMoney(next.tier.unit_price)}/{piece}</span>
      <button type="button" onClick={() => onChange(next.tier.min_quantity)}>Lấy {next.tier.min_quantity} {piece}</button>
    </p> : null}
  </section>;
};

/** Cart line: what the tier saves now, or how far the next one is. */
export const OrderTierNudge = ({ basePrice, unitPrice, tiers, unit, quantity, onChange }: {
  basePrice: number | null;
  unitPrice: number | null;
  tiers?: PriceTierDto[];
  unit: string;
  quantity: number;
  onChange: (quantity: number) => void;
}) => {
  if (basePrice === null || !tiers?.length) return null;
  const piece = unit.toLocaleLowerCase("vi");
  const next = getNextTier(basePrice, tiers, quantity);
  const applied = unitPrice !== null && unitPrice < basePrice;
  return <div className="order-tier-nudge">
    {applied ? <span className="order-tier-nudge__applied"><UiIcon name="checkCircle" size={14} />Đã áp dụng giá sỉ, tiết kiệm {formatOrderMoney((basePrice - (unitPrice ?? basePrice)) * quantity)}</span> : null}
    {next && next.missing <= MAX_CART_QUANTITY - quantity ? <span>Thêm {next.missing} {piece} để được {formatOrderMoney(next.tier.unit_price)}/{piece}
      <button type="button" onClick={() => onChange(next.tier.min_quantity)}>Thêm {next.missing}</button></span> : null}
  </div>;
};

export const OrderQuantity = ({ quantity, onChange, label }: { quantity: number; onChange: (quantity: number) => void; label: string }) => {
  const [text, setText] = useState(String(quantity));
  const [overMax, setOverMax] = useState(false);
  useEffect(() => setText(String(quantity)), [quantity]);
  const commit = () => {
    // Gõ quá mức tối đa: đưa về mức tối đa và nói rõ, thay vì lặng lẽ trả số cũ.
    if (Number(text) > MAX_CART_QUANTITY) { setOverMax(true); onChange(MAX_CART_QUANTITY); setText(String(MAX_CART_QUANTITY)); return; }
    setText(String(quantity));
  };
  return <><div className="order-quantity" role="group" aria-label={`Số lượng ${label}`}>
    <button type="button" aria-label={`Giảm số lượng ${label}`} disabled={quantity <= 1} onClick={() => onChange(quantity - 1)}>−</button>
    <input type="number" inputMode="numeric" min={1} max={MAX_CART_QUANTITY} step={1} aria-label={`Số lượng ${label}`} value={text} onChange={(event) => { const value = event.target.value; setText(value); setOverMax(false); if (value.trim() && validCartQuantity(Number(value))) onChange(Number(value)); }} onFocus={(event) => event.target.select()} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} onBlur={commit} />
    <button type="button" aria-label={`Tăng số lượng ${label}`} disabled={quantity >= MAX_CART_QUANTITY} onClick={() => onChange(quantity + 1)}>+</button>
  </div>{overMax ? <small className="order-quantity__max" role="status">Tối đa {MAX_CART_QUANTITY.toLocaleString("vi-VN")} mỗi sản phẩm</small> : null}</>;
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
/** "Mua lại": adds what can still be ordered, then opens the cart. */
export const useReorder = () => {
  const cart = useOrderCart();
  const actions = useCartActions();
  const navigate = useNavigate();
  const [pending, setPending] = useState<string | null>(null);
  const reorder = async (code: string, lines: OrderHistoryLine[]) => {
    if (!cart || !actions || pending) return;
    setPending(code);
    const result = await cart.reorder(lines);
    setPending(null);
    if (!result.added) { actions.notify("Các sản phẩm trong đơn này hiện không còn nhận đặt hàng.", false); return; }
    if (result.skipped) actions.notify(`Đã thêm ${result.added} sản phẩm. ${result.skipped} sản phẩm hiện hết hàng hoặc ngừng bán.`, false);
    navigate("/cart", { animate: false });
  };
  return { reorder, pending };
};

export const OrderAddButton = ({ product }: { product: ProductCardDto }) => {
  const cart = useOrderCart();
  const actions = useCartActions();
  const { api } = useAppContext();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const stepperRef = useRef<HTMLDivElement | null>(null);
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
    actions.add(detail, 1, sellable[0] ?? null, { silent: true });
    flyToCart(buttonRef.current?.closest(".product-card")?.querySelector(".public-image__source"));
  };
  // Đã có đúng một dòng trong giỏ: thẻ thành bộ tăng/giảm "− số +" để bớt ngay tại chỗ.
  const cardLines = cart.lines.filter((line) => line.product.product_id === product.product_id);
  if (cardLines.length === 1) {
    const line = cardLines[0];
    const atMax = line.quantity >= MAX_CART_QUANTITY;
    return <div ref={stepperRef} className="order-card-stepper" role="group" aria-label={`Số lượng ${product.name} trong giỏ`}>
      <button type="button" aria-label={line.quantity <= 1 ? `Bỏ ${product.name} khỏi giỏ` : `Giảm 1 ${product.name}`}
        onClick={() => (line.quantity <= 1 ? actions.remove(line) : cart.updateQuantity(line.key, line.quantity - 1))}>
        <UiIcon name={line.quantity <= 1 ? "trash" : "minus"} size={17} />
      </button>
      <output aria-live="polite"><b>{line.quantity}</b><small>trong giỏ</small></output>
      <button type="button" aria-label={`Thêm 1 ${product.name}`} disabled={atMax}
        onClick={() => { cart.updateQuantity(line.key, line.quantity + 1); flyToCart(stepperRef.current?.closest(".product-card")?.querySelector(".public-image__source")); }}>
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
  const navigate = useNavigate();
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
  const unit = sellable.unit.toLocaleLowerCase("vi");
  const inCart = cart.lines.find((line) => line.key === cartLineKey(sellable.skuId))?.quantity ?? 0;
  return <section className="order-detail-purchase" aria-label="Đặt hàng">
    <OrderPrice product={product} variant={variant} />
    <div><span>Số lượng ({sellable.unit.toLocaleLowerCase("vi")})</span><OrderQuantity quantity={quantity} onChange={onQuantityChange} label={label} /></div>
    <OrderPackHint quantity={quantity} packSize={sellable.packSize} unit={sellable.unit} onChange={onQuantityChange} />
    <OrderPriceTiers basePrice={sellable.unitPrice} tiers={sellable.priceTiers} unit={sellable.unit} packSize={sellable.packSize} quantity={quantity} onChange={onQuantityChange} />
    <div className="order-buy-actions">
      <button type="button" className="order-button order-button--secondary" disabled={full} onClick={() => actions.add(product, quantity, variant, { silent: true })}><UiIcon name="shoppingCart" size={20} />Thêm vào giỏ</button>
      <button type="button" className="order-button" disabled={full} onClick={() => actions.buyNow(product, quantity, variant)}>Mua ngay</button>
    </div>
    {/* Thêm xong báo ngay tại chỗ và để lại lối vào giỏ (trang chi tiết không có thanh tab). */}
    <p className="order-detail-purchase__in-cart" role="status" hidden={!inCart}>
      {inCart ? <><UiIcon name="checkCircle" size={18} /><span>Đang có <b>{inCart} {unit}</b> trong giỏ</span>
        <button type="button" onClick={() => navigate("/cart", { animate: false })}>Xem giỏ<UiIcon name="chevronRight" size={16} /></button></> : null}
    </p>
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
  const unitPrice = getTierPrice(sellable.unitPrice, sellable.priceTiers, quantity);
  return <div className="order-sticky-buy">
    <span className="order-sticky-buy__price">
      <strong>{unitPrice === null ? "Liên hệ" : formatOrderMoney(unitPrice * quantity)}</strong>
      <small>{quantity} {sellable.unit.toLocaleLowerCase("vi")}{unitPrice !== null && quantity > 1 ? ` × ${formatOrderMoney(unitPrice)}` : ""}{unitPrice !== null && sellable.unitPrice !== null && unitPrice < sellable.unitPrice ? " · giá sỉ" : ""}</small>
    </span>
    <button type="button" className="order-sticky-buy__add" disabled={full} aria-label="Thêm vào giỏ" onClick={() => {
      actions.add(product, quantity, variant);
      flyToCart(document.querySelector(".detail-template__gallery .public-image__source"));
    }}><UiIcon name="shoppingCart" size={20} /><span>Thêm</span></button>
    <button type="button" className="order-sticky-buy__now" disabled={full} onClick={() => actions.buyNow(product, quantity, variant)}>Mua ngay</button>
  </div>;
};
