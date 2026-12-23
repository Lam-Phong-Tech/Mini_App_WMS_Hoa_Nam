import { useNavigate } from "@/motion/nav";

import { AppShell } from "@/components/app-shell";
import { UiIcon } from "@/components/ui-icon";
import { getFoundationRoute } from "@/routes";
import { getContactTargets, getPublicHotline } from "@/services/contact-config";
import { openDeviceDialer } from "@/services/phone-dialer";
import { useAppContext } from "@/state/app-context";
import { useOrderCart } from "@/state/order-context";
import { useQuoteWorkflow } from "@/state/quote-workflow-context";

const route = getFoundationRoute("requests");

const RequestReceiptsPage = () => {
  const navigate = useNavigate();
  // Bật đặt hàng: trang này nằm dưới tab "Hỗ trợ", nút quay lại về đó.
  const ordering = useOrderCart() !== null;
  const { receipts, removeReceipt } = useQuoteWorkflow();
  const { config } = useAppContext();
  const hotline = getPublicHotline(config);
  const { hotlineHref } = getContactTargets(config);
  const selectProducts = () => navigate("/selection", { animate: false });
  return <AppShell route={route}>
    <section className="requests-screen" aria-labelledby="requests-screen-title">
      <header className="requests-screen__heading">
        <button type="button" className="requests-screen__back" onClick={() => navigate(ordering ? "/contact" : "/home", { animate: false })}><UiIcon name="arrowLeft" size={20} strokeWidth={2} />{ordering ? "Hỗ trợ" : "Trang chủ"}</button>
        <h1 id="requests-screen-title">Yêu cầu đã gửi</h1>
        <p>Xem lại nội dung yêu cầu đã được tiếp nhận trong lần mở trang này.</p>
      </header>
      <p className="requests-screen__privacy">Để giữ riêng tư thông tin liên hệ, danh sách này không được lưu trên thiết bị. Khi tải lại hoặc đóng trang, thông tin sẽ không còn hiển thị tại đây. Hãy lưu mã yêu cầu để liên hệ tư vấn khi cần.</p>
      <div className="requests-screen__count" role="status">{receipts.length} yêu cầu</div>
      {!receipts.length ? <section className="requests-screen__empty hn-empty" aria-labelledby="requests-empty-title">
        <span className="hn-empty__icon"><UiIcon name="send" size={20} strokeWidth={2} /></span>
        <h2 id="requests-empty-title">Chưa có yêu cầu để xem lại</h2>
        <p>Yêu cầu xuất hiện tại đây sau khi được tiếp nhận thành công trong lần mở trang này.</p>
        <button type="button" className="requests-screen__select" onClick={selectProducts}>Chọn sản phẩm để gửi yêu cầu <UiIcon name="arrowRight" size={20} strokeWidth={2} /></button>
        {hotline && hotlineHref ? <a className="requests-screen__hotline" href={hotlineHref} onClick={(event) => { event.preventDefault(); openDeviceDialer(hotline.tel, hotlineHref); }}><UiIcon name="phone" size={20} strokeWidth={2} />Gọi hotline</a> : <button type="button" className="requests-screen__hotline" disabled><UiIcon name="phone" size={20} strokeWidth={2} />Gọi hotline</button>}
      </section> : <>
        <section className="receipt-list">{receipts.map((receipt) => <article key={receipt.request_id}><span><UiIcon name="check" size={19} /></span><div><strong>{receipt.request_id}</strong><small>{receipt.products.map((product) => product.model ?? product.name).join(" · ") || `${receipt.items.length} sản phẩm`}</small><small>Đã tiếp nhận · {receipt.items.length} sản phẩm</small></div><button type="button" onClick={() => removeReceipt(receipt.request_id)}>Xóa khỏi màn hình</button></article>)}</section>
        <button type="button" className="requests-screen__select" onClick={selectProducts}>Chọn sản phẩm để gửi yêu cầu <UiIcon name="arrowRight" size={20} strokeWidth={2} /></button>
      </>}
    </section>
  </AppShell>;
};

export default RequestReceiptsPage;
