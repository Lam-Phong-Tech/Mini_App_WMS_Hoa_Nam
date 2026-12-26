import { PublicImage } from "@/components/catalogue/public-image";
import { useReorder } from "@/components/order-controls";
import { UiIcon } from "@/components/ui-icon";
import { createProductDetailPath, getProductDisplayName } from "@/catalogue/catalogue-utils";
import { useLibraryProducts } from "@/hooks/use-library-products";
import { useNavigate } from "@/motion/nav";
import { useRailMemory } from "@/motion/rail-memory";
import { formatOrderMoney } from "@/order/cart-model";
import { useAppContext } from "@/state/app-context";
import { useOrderCart } from "@/state/order-context";
import { useProductLibrary } from "@/state/product-library-context";

const RECENT_LIMIT = 8;
const NO_IDS: string[] = [];

/**
 * "Tiếp tục của bạn" ở trang chủ: mua lại đơn gần nhất (khi giỏ trống; giỏ còn hàng đã
 * có thanh giỏ thu nhỏ), và xem tiếp các sản phẩm vừa mở. Chỉ dùng dữ liệu
 * thật đã lưu trên máy; chưa có gì thì không hiện. `booting`: app đang mở, giữ đúng chỗ mà chưa gọi máy chủ.
 */
export const HomeResume = ({ booting = false }: { booting?: boolean }) => {
  const navigate = useNavigate();
  const cart = useOrderCart();
  const { api, catalogueGeneration } = useAppContext();
  const { recentIds, reconcileMissing } = useProductLibrary();
  const recent = useLibraryProducts(api, booting ? NO_IDS : recentIds.slice(0, RECENT_LIMIT), reconcileMissing, catalogueGeneration);
  const { reorder, pending } = useReorder();
  const railRef = useRailMemory("Sản phẩm đã xem");

  const lines = cart?.lines ?? [];
  const lastOrder = !lines.length ? cart?.history.find((entry) => entry.lines?.length) : undefined;
  // Có sản phẩm đã xem thì giữ sẵn chỗ trong lúc tải, để hàng bên dưới không bị đẩy xuống.
  const waiting = recentIds.length > 0 && (booting || recent.phase === "loading") && !recent.products.length;
  if (!lastOrder && !recent.products.length && !waiting) return null;

  return <section className="home-resume" aria-label="Tiếp tục của bạn">
    {lastOrder ? <div className="home-resume__card">
      <span className="home-resume__icon" aria-hidden="true"><UiIcon name="reorder" size={22} /></span>
      <span className="home-resume__copy">
        <strong>Mua lại đơn gần nhất</strong>
        <small>{lastOrder.first_item}{lastOrder.item_count > 1 ? ` và ${lastOrder.item_count - 1} sản phẩm khác` : ""}</small>
      </span>
      <button type="button" className="stage-link" disabled={pending === lastOrder.code} aria-busy={pending === lastOrder.code}
        onClick={() => void reorder(lastOrder.code, lastOrder.lines ?? [])}>Mua lại</button>
    </div> : null}

    {waiting ? <div className="home-resume__recent" aria-busy="true" aria-label="Đang tải sản phẩm đã xem">
      <div className="order-section-heading"><h2>Sản phẩm đã xem</h2></div>
      {/* Đúng khung của thẻ thật (ảnh, hai dòng tên, giá) nên sản phẩm về không làm hàng dưới nhảy. */}
      <ul aria-hidden="true">{recentIds.slice(0, 3).map((id) => <li key={id}><button type="button" tabIndex={-1} disabled>
        <span className="public-image is-loading" /><span>{"\u00a0"}<br />{"\u00a0"}</span>{cart ? <b>{"\u00a0"}</b> : null}
      </button></li>)}</ul>
    </div> : null}
    {recent.products.length ? <div className="home-resume__recent">
      <div className="order-section-heading">
        <h2>Sản phẩm đã xem</h2>
        <button type="button" className="stage-link" aria-label="Tất cả sản phẩm đã xem" onClick={() => navigate("/recent", { animate: false })}>Tất cả<UiIcon name="chevronRight" size={18} /></button>
      </div>
      <ul ref={railRef}>{recent.products.map((product) => <li key={product.product_id}>
        <button type="button" onClick={(event) => {
          const image = event.currentTarget.querySelector<HTMLImageElement>("img");
          const name = getProductDisplayName(product) ?? product.name;
          navigate.hero(createProductDetailPath(product.slug, "/home"), image, { slug: product.slug, src: image?.getAttribute("src") ?? "", name });
        }}>
          <PublicImage media={product.cover_media} alt="" className="home-resume__photo" />
          <span>{getProductDisplayName(product) ?? product.name}</span>
          {cart ? <b>{typeof product.price === "number" ? formatOrderMoney(product.price) : "Liên hệ báo giá"}</b> : null}
        </button>
      </li>)}</ul>
    </div> : null}
  </section>;
};
