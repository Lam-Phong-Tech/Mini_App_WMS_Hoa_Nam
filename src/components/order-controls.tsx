import { useEffect, useState } from "react";
import { useNavigate } from "zmp-ui";

import { UiIcon } from "@/components/ui-icon";
import { canOrderSellable, formatPackConversion, formatUnitPrice, getSellable, isCartFull, MAX_CART_LINES, MAX_CART_QUANTITY, validCartQuantity } from "@/order/cart-model";
import { useOrderCart } from "@/state/order-context";
import { ProductCardDto, VariantDto } from "@/types/public-api";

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
 * Card entry point. A card does not know the product's SKU variants, so it
 * opens the detail screen where the exact SKU (chiếc/thùng…) is chosen,
 * instead of guessing an id P2 might reject.
 */
export const OrderAddButton = ({ product }: { product: ProductCardDto }) => {
  const cart = useOrderCart();
  const navigate = useNavigate();
  if (!cart || !canOrderSellable(getSellable(product))) return null;
  return <button type="button" className="order-add-button" onClick={() => navigate(`/products/${encodeURIComponent(product.slug)}`, { animate: false })}><UiIcon name="shoppingCart" size={18} />Chọn mua</button>;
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
  const navigate = useNavigate();
  if (!cart) return null;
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
    <button type="button" className="order-button" disabled={full} onClick={() => { if (cart.add(product, quantity, variant)) navigate("/cart", { animate: false }); }}><UiIcon name="shoppingCart" size={20} />Thêm vào giỏ</button>
    {full ? <p>Giỏ tối đa {MAX_CART_LINES} dòng sản phẩm. Hãy bớt một sản phẩm trước khi thêm.</p> : null}
  </section>;
};

/** Compact "add to cart" for sticky bars; only rendered for sellable SKUs. */
export const OrderAddToCartButton = ({ product, variant, quantity, className }: {
  product: ProductCardDto;
  variant?: VariantDto | null;
  quantity: number;
  className?: string;
}) => {
  const cart = useOrderCart();
  const navigate = useNavigate();
  if (!cart) return null;
  const full = isCartFull(cart.lines, getSellable(product, variant).skuId);
  return <button type="button" className={className} disabled={full} onClick={() => { if (cart.add(product, quantity, variant)) navigate("/cart", { animate: false }); }}>Thêm vào giỏ</button>;
};
