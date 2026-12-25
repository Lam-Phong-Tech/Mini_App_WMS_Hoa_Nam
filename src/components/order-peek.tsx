import { PublicImage } from "@/components/catalogue/public-image";
import { useOrderThumbs } from "@/components/order-thumbs";
import { UiIcon } from "@/components/ui-icon";
import { formatOrderMoney } from "@/order/cart-model";
import { formatOrderDateTime, getOrderSteps, isOrderOpen, ORDER_STATUS_META, OrderHistoryEntry } from "@/order/order-history";

/**
 * Một đơn đã đặt: trạng thái, hàng, thanh bước, tổng tiền. Bấm cả khối để mở chi tiết.
 * Dùng chung ở "Đơn hàng của tôi" và tab Hỗ trợ (`brief`: bỏ ngày đặt và tổng tiền).
 */
export const OrderPeek = ({ order, brief = false, reordering = false, onOpen, onReorder }: {
  order: OrderHistoryEntry; brief?: boolean; reordering?: boolean; onOpen: () => void; onReorder?: () => void;
}) => {
  const first = order.lines?.[0];
  const thumb = useOrderThumbs(order.lines, 1).get(first?.sku_id ?? "");
  const steps = getOrderSteps(order.fulfillment_method);
  const reached = steps.indexOf(order.last_status);
  const { label, tone } = ORDER_STATUS_META[order.last_status];
  return <article className={`order-peek order-peek--${tone}`}>
    <button type="button" className="order-peek__open" onClick={onOpen}>
      <span className="order-peek__head"><b>{label}</b><small>{order.code}</small></span>
      <span className="order-peek__goods">
        {/* Giữ sẵn chỗ cho ảnh: ảnh tới sau không đẩy tên và nút phía dưới. */}
        {first ? thumb ? <PublicImage media={thumb.media} alt="" className="order-peek__image" /> : <i className="order-peek__image" /> : null}
        <span><b>{order.first_item || "Đơn hàng"}</b>{order.item_count > 1 ? <small>và {order.item_count - 1} sản phẩm khác</small> : null}</span>
        <UiIcon name="chevronRight" size={20} />
      </span>
      {isOrderOpen(order.last_status) ? <span className="order-peek__steps" aria-hidden="true">{steps.map((step, index) => <i key={step} className={index <= reached ? "is-done" : undefined} />)}</span> : null}
      {brief ? null : <small>Đặt {formatOrderDateTime(order.created_at)}, {order.fulfillment_method === "DELIVERY" ? "giao tận nơi" : "nhận tại cửa hàng"}</small>}
    </button>
    {/* Tổng tiền và "Mua lại" chung một hàng, thẳng chân chữ; phần còn lại của khối vẫn mở chi tiết (nút trên phủ cả khối). */}
    {brief ? null : <div className="order-peek__foot">
      <strong>{formatOrderMoney(order.total)}{order.has_unpriced_items ? " + báo giá" : ""}</strong>
      {onReorder ? <button type="button" className="stage-link order-peek__again" disabled={reordering} aria-busy={reordering} aria-label={`Mua lại đơn ${order.code}`} onClick={onReorder}>{reordering ? "Đang thêm…" : "Mua lại"}</button> : null}
    </div>}
  </article>;
};
