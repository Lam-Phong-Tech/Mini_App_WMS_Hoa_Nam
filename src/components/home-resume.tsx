import { PublicImage } from "@/components/catalogue/public-image";
import { useReorder } from "@/components/order-controls";
import { UiIcon } from "@/components/ui-icon";
import { createProductDetailPath, getProductDisplayName } from "@/catalogue/catalogue-utils";
import { useLibraryProducts } from "@/hooks/use-library-products";
import { useNavigate } from "@/motion/nav";
import { formatOrderMoney, formatUnitPrice } from "@/order/cart-model";
import { useAppContext } from "@/state/app-context";
import { useOrderCart } from "@/state/order-context";
import { useProductLibrary } from "@/state/product-library-context";

const RECENT_LIMIT = 8;

/**
 * "Tiếp tục của bạn" ở trang chủ: nhắc giỏ còn dang dở, mua lại đơn gần
 * nhất (khi giỏ trống), và xem tiếp các sản phẩm vừa mở. Chỉ dùng dữ liệu
 * thật đã lưu trên máy; chưa có gì thì không hiện.
 */
export const HomeResume = () => {
  const navigate = useNavigate();
  const cart = useOrderCart();
  const { api, catalogueGeneration } = useAppContext();
  const { recentIds, reconcileMissing } = useProductLibrary();
  const recent = useLibraryProducts(api, recentIds.slice(0, RECENT_LIMIT), reconcileMissing, catalogueGeneration);
  const { reorder, pending } = useReorder();

  const lines = cart?.lines ?? [];
  const subtotal = lines.reduce((sum, line) => sum + (line.unavailable || line.unitPrice === null ? 0 : line.unitPrice * line.quantity), 0);
  const lastOrder = !lines.length ? cart?.history.find((entry) => entry.lines?.length) : undefined;
  if (!lines.length && !lastOrder && !recent.products.length) return null;

  return <section className="home-resume" aria-label="Tiếp tục của bạn">
    {lines.length ? <button type="button" className="home-resume__card" onClick={() => navigate("/cart", { animate: false })}>
      <span className="home-resume__thumbs" aria-hidden="true">
        {lines.slice(0, 3).map((line) => <PublicImage key={line.key} media={line.product.cover_media} alt="" className="home-resume__thumb" />)}
      </span>
      <span className="home-resume__copy">
        <strong>Giỏ hàng đang chờ bạn</strong>
        <small>{lines.length} sản phẩm{subtotal ? ` · tạm tính ${formatOrderMoney(subtotal)}` : ""}</small>
      </span>
      <span className="home-resume__go">Xem giỏ <UiIcon name="arrowRight" size={16} /></span>
    </button> : null}

    {lastOrder ? <div className="home-resume__card">
      <span className="home-resume__icon" aria-hidden="true"><UiIcon name="reorder" size={22} /></span>
      <span className="home-resume__copy">
        <strong>Mua lại đơn gần nhất</strong>
        <small>{lastOrder.first_item}{lastOrder.item_count > 1 ? ` và ${lastOrder.item_count - 1} sản phẩm khác` : ""}</small>
      </span>
      <button type="button" className="home-resume__go" disabled={pending === lastOrder.code} aria-busy={pending === lastOrder.code}
        onClick={() => void reorder(lastOrder.code, lastOrder.lines ?? [])}>Mua lại</button>
    </div> : null}

    {recent.products.length ? <div className="home-resume__recent">
      <div className="home-resume__head">
        <h2>Xem tiếp</h2>
        <button type="button" onClick={() => navigate("/recent", { animate: false })}>Tất cả <UiIcon name="chevronRight" size={18} /></button>
      </div>
      <ul>{recent.products.map((product) => <li key={product.product_id}>
        <button type="button" onClick={(event) => {
          const image = event.currentTarget.querySelector<HTMLImageElement>("img");
          const name = getProductDisplayName(product) ?? product.name;
          navigate.hero(createProductDetailPath(product.slug, "/home"), image, { slug: product.slug, src: image?.currentSrc ?? "", name });
        }}>
          <PublicImage media={product.cover_media} alt="" className="home-resume__photo" />
          <span>{getProductDisplayName(product) ?? product.name}</span>
          {cart && typeof product.price === "number" ? <b>{formatUnitPrice(product.price, product.unit ?? "chiếc")}</b> : null}
        </button>
      </li>)}</ul>
    </div> : null}
  </section>;
};
