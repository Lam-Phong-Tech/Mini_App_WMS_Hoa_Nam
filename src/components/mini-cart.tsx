import { CSSProperties, useLayoutEffect, useRef, useState } from "react";

import { formatQuantity } from "@/components/count-badge";
import { PublicImage } from "@/components/catalogue/public-image";
import { UiIcon } from "@/components/ui-icon";
import { AnimatedNumber } from "@/motion/animated-number";
import { isJustAdded, revealAdded } from "@/motion/just-added";
import { useNavigate } from "@/motion/nav";
import { CartLine, formatOrderMoney, getCartUnit } from "@/order/cart-model";
import { useOrderCart } from "@/state/order-context";

/**
 * Giỏ thu nhỏ, là một hàng của thanh menu dưới: số chiếc (đúng con số trên tab Giỏ hàng), tiền hàng và lối vào giỏ.
 * `count`: số đang ghi trên tab; ảnh máy còn đang bay thì cả hai cùng giữ số cũ tới lúc nó rơi vào giỏ.
 */
export const MiniCart = ({ count }: { count: number }) => {
  const cart = useOrderCart();
  const landed = useRef<CartLine[]>(cart?.lines ?? []);
  const navigate = useNavigate();
  const ref = useRef<HTMLButtonElement | null>(null);
  // Chỉ trượt lên khi khách vừa thêm món đầu tiên; sang trang khác thì giỏ đã nằm sẵn ở đó.
  const [entering] = useState(isJustAdded);
  useLayoutEffect(() => { if (entering) revealAdded(ref.current?.closest(".tab-bar") ?? null); }, [entering]);
  if (!cart?.lines.length) return null;
  if (count >= cart.count || !landed.current.length) landed.current = cart.lines;
  const shown = landed.current;
  const lines = shown.filter((line) => !line.unavailable);
  const subtotal = lines.reduce((sum, line) => sum + (line.unitPrice ?? 0) * line.quantity, 0);
  // Món chờ báo giá chưa nằm trong tổng: nói ra để khách không tưởng đó là số tiền cuối cùng.
  const partial = subtotal > 0 && lines.some((line) => line.unitPrice === null);
  const latest = shown[shown.length - 1];
  return <button ref={ref} type="button" className={`mini-cart${entering ? " mini-cart--enter" : ""}`} onClick={() => navigate("/cart", { animate: false })}>
    <PublicImage media={latest.product.cover_media} alt="" className="mini-cart__photo" />
    <span className="mini-cart__copy"><small>{formatQuantity(count)} {getCartUnit(shown)}</small>
      <b style={{ "--chars": formatOrderMoney(subtotal).length } as CSSProperties}>{subtotal ? <AnimatedNumber value={subtotal} format={formatOrderMoney} /> : "Chờ báo giá"}{partial ? <>{" "}<em>+ báo giá</em></> : null}</b></span>
    <span className="mini-cart__go">Xem giỏ<UiIcon name="chevronRight" size={18} /></span>
  </button>;
};
