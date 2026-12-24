import { useNavigate } from "@/motion/nav";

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

  return <AppShell route={route} title="Hướng dẫn" titleId="help-screen-title"
    onBack={() => (ordering ? navigate("/contact", { animate: false }) : navigate("/home", { animate: false }))}>
    <section className="help-screen" aria-labelledby="help-screen-title">
      <h2>{ordering ? "Đặt hàng trong 3 bước" : "Gửi yêu cầu trong 3 bước"}</h2>
      <ol className="help-steps" aria-label={ordering ? "Ba bước đặt hàng" : "Ba bước gửi yêu cầu tư vấn"}>
        {(ordering ? ["Thêm máy vào giỏ và chọn số lượng", "Điền thông tin nhận hàng", "Kiểm tra lại và đặt hàng"] : steps).map((step, index) => <li key={step}><span>{index + 1}</span><strong>{step}</strong></li>)}
      </ol>

      <h2>Câu hỏi hay gặp</h2>
      <FaqList questions={ordering ? ORDER_QUESTIONS : REQUEST_QUESTIONS} />

      <aside className="help-support" aria-label="Hỗ trợ thêm">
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
