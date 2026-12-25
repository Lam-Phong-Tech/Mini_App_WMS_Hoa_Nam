import { Fragment } from "react";

import { useBack, useNavigate } from "@/motion/nav";

import { AppShell } from "@/components/app-shell";
import { CopyCode } from "@/components/copy-code";
import { UiIcon } from "@/components/ui-icon";
import { useAppSnackbar } from "@/hooks/use-app-snackbar";
import { formatOrderDateTime } from "@/order/order-history";
import { getFoundationRoute } from "@/routes";
import { toTelHref } from "@/services/contact-config";
import { getSupportHotline } from "@/services/floating-support-config";
import { openDeviceDialer } from "@/services/phone-dialer";
import { getShortRequestId } from "@/services/quote-service";
import { useAppContext } from "@/state/app-context";
import { useOrderCart } from "@/state/order-context";
import { QuoteReceipt, useQuoteWorkflow } from "@/state/quote-workflow-context";

const route = getFoundationRoute("requests");

const KIND_LABELS = { preorder: "Đặt trước", bulk: "Báo giá", order: "Đặt hàng", advice: "Tư vấn" } as const;
const MAX_SHOWN = 3;

/** Từng máy trong yêu cầu: tên, rồi mã, phiên bản và số lượng. */
const describeProducts = ({ products, items }: QuoteReceipt) => products.map((product) => {
  const quantity = items.find((item) => item.product_id === product.product_id)?.quantity;
  return {
    id: product.product_id, name: product.name,
    detail: [product.model === product.name ? null : product.model, product.variant_name, quantity ? `số\u00a0lượng\u00a0${quantity.toLocaleString("vi-VN")}` : null].filter(Boolean).join(", "),
  };
});

const RequestReceiptsPage = () => {
  const navigate = useNavigate();
  // Bật đặt hàng: trang này nằm dưới tab "Hỗ trợ", nút quay lại về đó.
  const ordering = useOrderCart() !== null;
  const { receipts, addReceipt, removeReceipt } = useQuoteWorkflow();
  const { openSnackbar } = useAppSnackbar();
  const { config } = useAppContext();
  // Cấu hình công khai trước; thiếu thì dùng số hotline của bản triển khai (như tab Hỗ trợ), không để nút xám.
  const hotline = getSupportHotline(config);
  const hotlineHref = toTelHref(hotline.tel);
  const goBack = useBack(ordering ? "/contact" : "/home");
  const selectProducts = () => navigate("/selection", { animate: false });
  // Đây là nơi duy nhất còn giữ mã yêu cầu: chạm nhầm thì lấy lại được.
  const remove = (receipt: QuoteReceipt) => {
    removeReceipt(receipt.request_id);
    openSnackbar({ text: "Đã xóa yêu cầu", type: "default", icon: false, duration: 5000, action: { text: "Hoàn tác", close: true, onClick: () => addReceipt(receipt) } });
  };
  return <AppShell route={route} title="Yêu cầu đã gửi" titleId="requests-screen-title" onBack={goBack} worksOffline>
    {!receipts.length ? <section className="hn-empty" aria-labelledby="requests-empty-title">
      <span className="hn-empty__icon"><UiIcon name="send" size={28} /></span>
      <h2 id="requests-empty-title">Chưa có yêu&nbsp;cầu để xem&nbsp;lại</h2>
      <p>Yêu cầu bạn gửi sẽ nằm ở&nbsp;đây cho tới khi bạn đóng app.</p>
      <button type="button" className="order-button" onClick={selectProducts}>Chọn sản phẩm</button>
      <a className="hn-empty__link" href={hotlineHref} onClick={(event) => { event.preventDefault(); openDeviceDialer(hotline.tel, hotlineHref); }}><UiIcon name="phone" size={20} strokeWidth={2} />Gọi hotline {hotline.display}</a>
    </section> : <section className="request-list" aria-labelledby="requests-screen-title">
      <p className="versus__note">Để giữ riêng tư, danh sách này chỉ giữ tới khi bạn đóng app. Hãy lưu mã yêu cầu nếu cần liên hệ lại.</p>
      <ul>{receipts.map((receipt) => <li key={receipt.request_id}>
        {describeProducts(receipt).slice(0, MAX_SHOWN).map((product) => <Fragment key={product.id}><b>{product.name}</b>{product.detail ? <span>{product.detail}</span> : null}</Fragment>)}
        {receipt.products.length > MAX_SHOWN ? <span>và {receipt.products.length - MAX_SHOWN} sản phẩm khác</span> : null}
        <span>{KIND_LABELS[receipt.kind ?? "advice"]}, đã tiếp nhận{receipt.sent_at ? ` ${formatOrderDateTime(receipt.sent_at)}` : ""}</span>
        <CopyCode label="Mã yêu cầu" code={receipt.request_id} short={getShortRequestId(receipt.request_id)} />
        <button type="button" className="stage-link" onClick={() => remove(receipt)}>Xóa khỏi danh sách</button>
      </li>)}</ul>
      <button type="button" className="order-button order-button--secondary" onClick={selectProducts}>Gửi yêu cầu khác</button>
    </section>}
  </AppShell>;
};

export default RequestReceiptsPage;
