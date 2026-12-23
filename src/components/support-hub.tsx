import { useMemo, useState } from "react";

import { UiIcon, UiIconName } from "@/components/ui-icon";
import { useNavigate } from "@/motion/nav";
import { formatSupportDays } from "@/services/contact-config";
import { executeSupportAction } from "@/services/floating-support-actions";
import { getFloatingSupportActions, SupportAction, SupportActionId } from "@/services/floating-support-config";
import { PublicConfigDto } from "@/types/public-api";

const CHANNEL_COPY: Record<SupportActionId, { title: string; note: (action: SupportAction) => string }> = {
  zalo: { title: "Chat Zalo", note: () => "Nhắn tin trực tiếp với nhân viên tư vấn" },
  hotline: { title: "Gọi hotline", note: (action) => action.subtitle },
  request: { title: "Gửi yêu cầu tư vấn", note: () => "Báo giá số lượng lớn, đặt trước, hỏi hàng" },
};

const SELF_SERVICE = [
  { path: "/orders", icon: "package", title: "Đơn hàng của tôi", note: "Theo dõi, hủy hoặc mua lại đơn" },
  { path: "/help", icon: "bookOpen", title: "Hướng dẫn & câu hỏi thường gặp", note: "Cách đặt hàng, giá và thanh toán" },
  { path: "/requests", icon: "send", title: "Yêu cầu đã gửi", note: "Xem lại yêu cầu tư vấn, đặt trước" },
] as const satisfies ReadonlyArray<{ path: string; icon: UiIconName; title: string; note: string }>;

const ChannelIcon = ({ id }: { id: SupportActionId }) => (id === "zalo"
  ? <span className="support-hub__icon support-hub__icon--zalo" aria-hidden="true">Zalo</span>
  : <span className={`support-hub__icon support-hub__icon--${id}`} aria-hidden="true"><UiIcon name={id === "hotline" ? "phone" : "send"} size={22} strokeWidth={2} /></span>);

/**
 * Trang của tab "Hỗ trợ" khi bật đặt hàng, thay cho nút hỗ trợ nổi. Ba kênh lấy từ cùng
 * cấu hình với nút nổi (thứ tự, nguồn dự phòng không đổi); kênh chưa cấu hình thì ẩn.
 */
export const SupportHub = ({ config }: { config: PublicConfigDto | null }) => {
  const navigate = useNavigate();
  // ordering = false: kênh thứ ba là form gửi yêu cầu (giỏ hàng đã có tab riêng).
  const channels = useMemo(() => getFloatingSupportActions(config, false).filter((action) => action.target), [config]);
  const [busy, setBusy] = useState<SupportActionId | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const supportHours = config?.support_hours?.intervals ?? [];

  const open = async (action: SupportAction) => {
    if (!action.target || busy) return;
    setFailure(null);
    setBusy(action.id);
    try { await executeSupportAction(action.target, (route) => navigate(route, { animate: false })); }
    catch { setFailure("Không mở được kênh hỗ trợ. Vui lòng thử lại hoặc chọn kênh khác."); }
    finally { setBusy(null); }
  };

  return (
    <section className="support-hub" aria-labelledby="support-hub-title">
      <header className="support-hub__intro contact-screen__intro">
        <h1 id="support-hub-title">Hỗ trợ</h1>
        <p>Hoa Nam hỗ trợ bạn chọn hàng, đặt hàng và theo dõi đơn.</p>
      </header>

      <section className="support-hub__group" aria-labelledby="support-hub-channels">
        <h2 id="support-hub-channels">Liên hệ nhanh</h2>
        <ul className="support-hub__list">
          {channels.map((action) => (
            <li key={action.id}>
              <button type="button" className={`support-hub__row support-hub__row--${action.id}`} aria-busy={busy === action.id} onClick={() => void open(action)}>
                <ChannelIcon id={action.id} />
                <span className="support-hub__copy"><strong>{CHANNEL_COPY[action.id].title}</strong><small>{CHANNEL_COPY[action.id].note(action)}</small></span>
                <UiIcon className="support-hub__arrow" name="chevronRight" size={20} />
              </button>
            </li>
          ))}
        </ul>
        <p className="support-hub__status" role="status" aria-live="polite">{failure}</p>
      </section>

      <section className="support-hub__group" aria-labelledby="support-hub-self">
        <h2 id="support-hub-self">Tự tra cứu</h2>
        <ul className="support-hub__list">
          {SELF_SERVICE.map((item) => (
            <li key={item.path}>
              <button type="button" className="support-hub__row" onClick={() => navigate(item.path)}>
                <span className="support-hub__icon" aria-hidden="true"><UiIcon name={item.icon} size={22} strokeWidth={1.9} /></span>
                <span className="support-hub__copy"><strong>{item.title}</strong><small>{item.note}</small></span>
                <UiIcon className="support-hub__arrow" name="chevronRight" size={20} />
              </button>
            </li>
          ))}
        </ul>
      </section>

      {supportHours.length ? (
        <section className="support-hub__group support-hub__hours" aria-labelledby="support-hub-hours">
          <h2 id="support-hub-hours">Giờ hỗ trợ</h2>
          <dl>
            {supportHours.map((interval, index) => (
              <div key={`${interval.days.join("-")}:${interval.opens_at}:${index}`}>
                <dt>{formatSupportDays(interval.days)}</dt>
                <dd>{interval.opens_at} – {interval.closes_at}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}
    </section>
  );
};
