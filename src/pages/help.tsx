import { useBack, useNavigate } from "@/motion/nav";

import { ORDER_QUESTIONS, REQUEST_QUESTIONS } from "@/catalogue/help-questions";
import { AppShell } from "@/components/app-shell";
import { FaqList } from "@/components/faq-list";
import { UiIcon } from "@/components/ui-icon";
import { getFoundationRoute } from "@/routes";
import { getOfflineHotline, toTelHref } from "@/services/contact-config";
import { openDeviceDialer } from "@/services/phone-dialer";
import { useAppContext } from "@/state/app-context";
import { useOrderCart } from "@/state/order-context";

const route = getFoundationRoute("help");

const steps = [
  "Tìm sản phẩm phù hợp",
  "Chọn sản phẩm quan tâm",
  "Gửi thông tin cần tư vấn",
] as const;

const HelpPage = () => {
  const navigate = useNavigate();
  const ordering = useOrderCart() !== null;
  const { config } = useAppContext();
  const hotline = getOfflineHotline(config);
  const goBack = useBack(ordering ? "/contact" : "/home");

  return <AppShell route={route} title="Hướng dẫn" titleId="help-screen-title" onBack={goBack} worksOffline>
    <section className="help-screen" aria-labelledby="help-screen-title">
      <h2>{ordering ? "Đặt hàng trong 3 bước" : "Gửi yêu cầu trong 3 bước"}</h2>
      <ol className="step-list" aria-label={ordering ? "Ba bước đặt hàng" : "Ba bước gửi yêu cầu tư vấn"}>
        {(ordering ? ["Thêm máy vào giỏ và chọn số lượng", "Điền thông\u00a0tin nhận\u00a0hàng", "Kiểm tra lại và đặt hàng"] : steps).map((step, index) => <li key={step}><span>{index + 1}</span><strong>{step}</strong></li>)}
      </ol>

      <h2>Câu hỏi hay gặp</h2>
      <FaqList questions={ordering ? ORDER_QUESTIONS : REQUEST_QUESTIONS} />

      <section className="help-more" aria-labelledby="help-more-title">
        <h2 id="help-more-title">Bạn cần hỗ trợ thêm?</h2>
        <p>Gửi sản phẩm quan tâm hoặc trao đổi trực tiếp với nhân viên tư vấn.</p>
        <div>
          <button type="button" className="order-button order-button--secondary" onClick={() => navigate("/selection", { animate: false })}>Chọn sản phẩm</button>
          <button type="button" className="order-button" onClick={() => openDeviceDialer(hotline.tel, toTelHref(hotline.tel))}><UiIcon name="phone" size={20} />Gọi hotline</button>
        </div>
      </section>
    </section>
  </AppShell>;
};

export default HelpPage;
