import { useNavigate } from "@/motion/nav";

import { AppShell } from "@/components/app-shell";
import { UiIcon } from "@/components/ui-icon";
import { getFoundationRoute } from "@/routes";
import { getOfflineHotline, toTelHref } from "@/services/contact-config";
import { openDeviceDialer } from "@/services/phone-dialer";
import { useAppContext } from "@/state/app-context";
import { useOrderCart } from "@/state/order-context";

const route = getFoundationRoute("help");

const questions = [
  ["Tôi có cần đăng nhập để xem và gửi yêu cầu không?", "Bạn có thể xem danh mục, tìm sản phẩm và gửi yêu cầu tư vấn mà không cần tạo tài khoản hoặc đăng nhập."],
  ["“Sẵn hàng” và “Đặt trước” khác nhau thế nào?", "“Sẵn hàng” là sản phẩm được giới thiệu ở trạng thái có sẵn. “Đặt trước” cho phép bạn để lại nhu cầu để được tư vấn khả năng cung cấp. Nhân viên tư vấn sẽ xác nhận khả năng đáp ứng trước khi bạn chốt đặt hàng."],
  ["Làm thế nào để gửi yêu cầu cho nhiều sản phẩm?", "Mở “Yêu cầu nhiều sản phẩm”, chọn các model quan tâm rồi bấm “Tiếp tục”. Kiểm tra danh sách, nhập họ tên, số điện thoại và ghi chú nếu cần trước khi gửi."],
  ["Gửi yêu cầu có nghĩa là đã chốt đơn hàng chưa?", "Yêu cầu giúp Hoa Nam tiếp nhận nhu cầu và liên hệ tư vấn. Bạn sẽ trao đổi với nhân viên tư vấn để thống nhất thông tin đặt hàng."],
  ["Tôi chưa gửi được yêu cầu, nên làm gì?", "Giữ trang đang mở để không mất nội dung đã nhập. Kiểm tra thông tin, thử gửi lại hoặc gọi hotline để được hỗ trợ."],
  ["Tôi có thể xem lại sản phẩm đã lưu ở thiết bị khác không?", "Danh sách đã xem và đã lưu nằm trong trình duyệt trên thiết bị bạn đang dùng. Danh sách không đồng bộ sang thiết bị khác và sẽ mất khi bạn xóa dữ liệu trình duyệt."],
  ["Thông tin liên hệ của tôi được dùng để làm gì?", "Họ tên, số điện thoại, sản phẩm và ghi chú được dùng để tiếp nhận nhu cầu và liên hệ tư vấn sản phẩm. Chỉ cung cấp những thông tin cần thiết cho việc tư vấn."],
] as const;

const steps = [
  "Tìm sản phẩm phù hợp",
  "Chọn sản phẩm quan tâm",
  "Gửi thông tin cần tư vấn",
] as const;

const orderQuestions = [
  ["Sản phẩm nào đặt hàng được trên app?", "Sản phẩm đang có hàng. Sản phẩm tạm hết hàng có nút “Đăng ký đặt trước” để Hoa Nam liên hệ khi có hàng."],
  ["Giá trên app đã là giá cuối cùng chưa?", "Tổng tiền trong giỏ là tạm tính. Số tiền chính xác do Hoa Nam xác nhận khi tạo đơn; sản phẩm “Liên hệ báo giá” sẽ được báo giá khi gọi xác nhận."],
  ["Một đơn đặt được bao nhiêu sản phẩm?", "Tối đa 20 dòng sản phẩm, mỗi dòng tối đa 9.999 đơn vị (mặc định tính theo chiếc)."],
  ["Thông tin nhận hàng được lưu ở đâu?", "Giỏ hàng được lưu trên thiết bị. Họ tên, số điện thoại và địa chỉ chỉ gửi kèm đơn tới Hoa Nam, không lưu lại trên thiết bị."],
  ["Có thanh toán trực tuyến không?", "Chưa. Bạn thanh toán khi nhận hàng hoặc tại cửa hàng."],
] as const;

const HelpPage = () => {
  const navigate = useNavigate();
  const ordering = useOrderCart() !== null;
  const { config } = useAppContext();
  const hotline = getOfflineHotline(config);

  return <AppShell route={route}>
    <section className="help-screen" aria-labelledby="help-screen-title">
      <header className="help-screen__intro">
        {/* Bật đặt hàng: trang này nằm dưới tab "Hỗ trợ", nút quay lại về đó. */}
        <button className="help-screen__back" type="button" onClick={() => (ordering ? navigate("/contact", { animate: false }) : navigate("/home", { animate: false }))}>
          <UiIcon name="arrowLeft" size={21} /> {ordering ? "Hỗ trợ" : "Trang chủ"}
        </button>
        <h1 id="help-screen-title">Hướng dẫn &amp; câu hỏi thường gặp</h1>
        <p>{ordering ? "Đặt hàng sản phẩm còn hàng, đăng ký đặt trước sản phẩm tạm hết." : "Tìm sản phẩm, gửi nhu cầu và kết nối với Hoa Nam."}</p>
      </header>

      <ol className="help-steps" aria-label={ordering ? "Ba bước đặt hàng" : "Ba bước gửi yêu cầu tư vấn"}>
        {(ordering ? ["Thêm sản phẩm và chọn số lượng", "Điền thông tin nhận hàng", "Kiểm tra và đặt hàng"] : steps).map((step, index) => <li key={step}><span>{index + 1}</span><strong>{step}</strong></li>)}
      </ol>

      <section className="faq-list" aria-label="Câu hỏi thường gặp">
        {(ordering ? orderQuestions : questions).map(([title, text]) => <details key={title}>
          <summary><span>{title}</span><UiIcon name="chevronRight" size={22} /></summary>
          <p>{text}</p>
        </details>)}
      </section>

      <aside className="help-support" aria-label="Hỗ trợ thêm">
        <span className="help-support__icon"><UiIcon name="bookOpen" size={28} /></span>
        <div className="help-support__copy">
          <h2>Bạn cần hỗ trợ thêm?</h2>
          <p>Gửi sản phẩm quan tâm hoặc trao đổi trực tiếp với nhân viên tư vấn.</p>
        </div>
        <div className="help-support__actions">
          <button type="button" className="help-support__select" onClick={() => navigate("/selection", { animate: false })}>
            Chọn sản phẩm <UiIcon name="arrowRight" size={21} />
          </button>
          <button type="button" className="help-support__hotline" onClick={() => openDeviceDialer(hotline.tel, toTelHref(hotline.tel))}>
            <UiIcon name="phone" size={22} /> Gọi hotline
          </button>
        </div>
      </aside>
    </section>
  </AppShell>;
};

export default HelpPage;
