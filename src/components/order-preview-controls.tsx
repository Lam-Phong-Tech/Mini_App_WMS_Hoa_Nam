import { useEffect, useState } from "react";
import { useNavigate } from "zmp-ui";

import { isOrderPreviewEnabled } from "@/config/order-preview";
import { formatOrderMoney, getDemoUnitPrice, MAX_ORDER_LINES, MAX_ORDER_QUANTITY, validOrderQuantity } from "@/order-preview/order-model";
import { useOrderPreview } from "@/state/order-preview-context";
import { ProductCardDto } from "@/types/public-api";
import { UiIcon } from "@/components/ui-icon";

export const OrderPreviewPrice = ({ product }: { product: ProductCardDto }) => isOrderPreviewEnabled ? <span className="order-preview-price"><strong>{formatOrderMoney(getDemoUnitPrice(product))}</strong><small>Giá minh họa · DEV</small></span> : null;

export const OrderPreviewBanner = () => {
  const cart = useOrderPreview();
  const navigate = useNavigate();
  if (!cart) return null;
  return <aside className="order-preview-banner" aria-label="Chế độ thử đặt hàng"><span><b>DEV · ĐẶT HÀNG MÔ PHỎNG</b><small>Giá minh họa, không thu tiền hay tạo đơn thật.</small></span><button type="button" onClick={() => navigate("/cart", { animate: false })}><UiIcon name="shoppingCart" size={20} />Giỏ hàng <output aria-label="Số lượng trong giỏ">{cart.count}</output></button></aside>;
};

export const OrderQuantity = ({ quantity, onChange, label }: { quantity: number; onChange: (quantity: number) => void; label: string }) => {
  const [text, setText] = useState(String(quantity));
  useEffect(() => setText(String(quantity)), [quantity]);
  return <div className="order-quantity" role="group" aria-label={`Số lượng ${label}`}>
    <button type="button" aria-label={`Giảm số lượng ${label}`} disabled={quantity <= 1} onClick={() => onChange(quantity - 1)}>−</button>
    <input type="number" inputMode="numeric" min={1} max={MAX_ORDER_QUANTITY} step={1} aria-label={`Số lượng ${label}`} value={text} onChange={(event) => { const value = event.target.value; setText(value); if (value.trim() && validOrderQuantity(Number(value))) onChange(Number(value)); }} onBlur={() => setText(String(quantity))} />
    <button type="button" aria-label={`Tăng số lượng ${label}`} disabled={quantity >= MAX_ORDER_QUANTITY} onClick={() => onChange(quantity + 1)}>+</button>
  </div>;
};

export const OrderAddButton = ({ product }: { product: ProductCardDto }) => {
  const cart = useOrderPreview();
  const navigate = useNavigate();
  if (!cart) return null;
  return <button type="button" className="order-add-button" disabled={cart.lines.length >= MAX_ORDER_LINES && !cart.lines.some((line) => line.product.product_id === product.product_id && !line.variantId)} onClick={() => { cart.add(product); navigate("/cart", { animate: false }); }}><UiIcon name="shoppingCart" size={18} />Thêm vào giỏ</button>;
};

export const OrderDetailPurchase = ({ product, variantId, variantName, quantity, onQuantityChange }: { product: ProductCardDto; variantId?: string; variantName?: string; quantity: number; onQuantityChange: (quantity: number) => void }) => {
  const cart = useOrderPreview();
  const navigate = useNavigate();
  if (!cart) return null;
  const model = product.primary_code ?? product.model ?? product.name;
  const atCapacity = cart.lines.length >= MAX_ORDER_LINES && !cart.lines.some((line) => line.product.product_id === product.product_id && line.variantId === (variantId ?? null));
  return <section className="order-detail-purchase" aria-label="Đặt hàng bản dev"><OrderPreviewPrice product={product} /><div><span>Số lượng</span><OrderQuantity quantity={quantity} onChange={onQuantityChange} label={model} /></div><button type="button" className="order-button" disabled={atCapacity} onClick={() => { cart.add(product, quantity, variantId, variantName); navigate("/cart", { animate: false }); }}><UiIcon name="shoppingCart" size={20} />Đặt hàng</button>{atCapacity ? <p>Giỏ tối đa {MAX_ORDER_LINES} dòng sản phẩm. Hãy bớt một sản phẩm trước khi thêm.</p> : null}</section>;
};
