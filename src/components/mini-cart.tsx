import { formatQuantity } from "@/components/count-badge";
import { PublicImage } from "@/components/catalogue/public-image";
import { UiIcon } from "@/components/ui-icon";
import { AnimatedNumber } from "@/motion/animated-number";
import { useNavigate } from "@/motion/nav";
import { formatOrderMoney } from "@/order/cart-model";
import { useOrderCart } from "@/state/order-context";

/** Giỏ thu nhỏ, là một hàng của thanh menu dưới: số chiếc (đúng con số trên tab Giỏ hàng), tiền hàng và lối vào giỏ. */
export const MiniCart = () => {
  const cart = useOrderCart();
  const navigate = useNavigate();
  if (!cart?.lines.length) return null;
  const lines = cart.lines.filter((line) => !line.unavailable);
  const subtotal = lines.reduce((sum, line) => sum + (line.unitPrice ?? 0) * line.quantity, 0);
  // Món chờ báo giá chưa nằm trong tổng: nói ra để khách không tưởng đó là số tiền cuối cùng.
  const partial = subtotal > 0 && lines.some((line) => line.unitPrice === null);
  const latest = cart.lines[cart.lines.length - 1];
  return <button type="button" className="mini-cart" onClick={() => navigate("/cart", { animate: false })}>
    <PublicImage media={latest.product.cover_media} alt="" className="mini-cart__photo" />
    <span className="mini-cart__copy"><small>{formatQuantity(cart.count)} chiếc</small>
      <b>{subtotal ? <AnimatedNumber value={subtotal} format={formatOrderMoney} /> : "Chờ báo giá"}{partial ? <em> + báo giá</em> : null}</b></span>
    <span className="mini-cart__go">Xem giỏ<UiIcon name="chevronRight" size={18} /></span>
  </button>;
};
