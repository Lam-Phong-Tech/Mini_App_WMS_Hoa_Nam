import { createProductSelectionSnapshot, getProductModelLabel } from "@/catalogue/product-identity";
import { useNavigate } from "@/motion/nav";
import { useAppSnackbar } from "@/hooks/use-app-snackbar";
import { canOrderSellable, getSellable, MAX_CART_LINES } from "@/order/cart-model";
import { useOrderCart } from "@/state/order-context";
import { useQuoteWorkflow } from "@/state/quote-workflow-context";
import { ProductCardDto } from "@/types/public-api";

/**
 * Nút mua cả danh sách ở "Đã lưu" và "So sánh". Chỉ thêm máy đang bán được và chưa có trong giỏ: hàng đặt
 * trước đi qua form đăng ký, máy đã có trong giỏ thì không bị cộng thêm mỗi lần bấm.
 * Trả `null` khi chưa bật đặt hàng (nơi gọi dùng luồng gửi yêu cầu tư vấn).
 */
export const useBulkOrder = (products: ProductCardDto[]): { label: string; run: () => void } | null => {
  const cart = useOrderCart();
  const navigate = useNavigate();
  const { openSnackbar } = useAppSnackbar();
  const { setSelectedItems, rememberSelectedProducts } = useQuoteWorkflow();
  if (!cart) return null;
  const inCart = new Set(cart.lines.map((line) => line.product.product_id));
  const sellable = products.filter((product) => canOrderSellable(getSellable(product)));
  const missing = sellable.filter((product) => !inCart.has(product.product_id));
  if (missing.length) return {
    // Đã có món nằm trong giỏ thì nói rõ là phần còn lại; còn đúng một món thì gọi tên, khỏi phải đoán máy nào.
    label: `Thêm ${missing.length === 1 ? getProductModelLabel(missing[0]) : `${missing.length} ${missing.length < sellable.length ? "món còn lại" : "sản phẩm"}`} vào giỏ`,
    run: () => {
      missing.forEach((product) => cart.add(product));
      navigate("/cart", { animate: false });
      const over = cart.lines.length + missing.length - MAX_CART_LINES;
      if (over > 0) openSnackbar({ text: `Giỏ đã đủ ${MAX_CART_LINES} sản phẩm khác nhau nên ${over} sản phẩm chưa vào giỏ`, type: "default", icon: false, duration: 5000 });
    },
  };
  if (sellable.length) return { label: "Xem giỏ hàng", run: () => navigate("/cart", { animate: false }) };
  return {
    label: `Đặt trước ${products.length === 1 ? getProductModelLabel(products[0]) : `${products.length} sản phẩm`}`,
    run: () => {
      setSelectedItems(products.map((product) => ({ product_id: product.product_id, variant_id: null, quantity: null })));
      rememberSelectedProducts(products.map((product) => ({ ...createProductSelectionSnapshot(product), preorder: true })));
      navigate("/quote", { animate: false });
    },
  };
};
