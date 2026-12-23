import { formatQuantity } from "@/components/count-badge";
import { PublicImage } from "@/components/catalogue/public-image";
import { UiIcon } from "@/components/ui-icon";
import { AnimatedNumber } from "@/motion/animated-number";
import { useNavigate } from "@/motion/nav";
import { formatOrderMoney } from "@/order/cart-model";
import { useOrderCart } from "@/state/order-context";

/** Giỏ thu nhỏ trên thanh tab: số sản phẩm, tạm tính và lối vào giỏ. */
export const MiniCart = () => {
  const cart = useOrderCart();
  const navigate = useNavigate();
  if (!cart?.lines.length) return null;
  const lines = cart.lines.filter((line) => !line.unavailable);
  const subtotal = lines.reduce((sum, line) => sum + (line.unitPrice ?? 0) * line.quantity, 0);
  const latest = cart.lines[cart.lines.length - 1];
  return <button type="button" className="mini-cart" onClick={() => navigate("/cart", { animate: false })}>
    <PublicImage media={latest.product.cover_media} alt="" className="mini-cart__photo" />
    <span className="mini-cart__copy"><small>{formatQuantity(cart.count)} sản phẩm</small>
      <b>{subtotal ? <AnimatedNumber value={subtotal} format={formatOrderMoney} /> : "Chờ báo giá"}</b></span>
    <span className="mini-cart__go">Xem giỏ<UiIcon name="chevronRight" size={18} /></span>
  </button>;
};
