import { useEffect, useMemo, useState } from "react";

import { CountBadge } from "@/components/count-badge";
import { MACHINE_IMAGES } from "@/catalogue/machine-images";
import { UiIcon, UiIconName } from "@/components/ui-icon";
import { useNavigate } from "@/motion/nav";
import { isOrderOpen } from "@/order/order-history";
import { formatSupportDays, getSupportStatus } from "@/services/contact-config";
import { executeSupportAction } from "@/services/floating-support-actions";
import { getFloatingSupportActions, getSupportHotline, SupportAction, SupportActionId } from "@/services/floating-support-config";
import { useOrderCart } from "@/state/order-context";
import { PublicConfigDto } from "@/types/public-api";

interface SupportProps { config: PublicConfigDto | null; now?: Date }

/** Ba kênh, giờ làm việc và trạng thái "đang làm việc / ngoài giờ" dùng chung cho phần đầu và phần thân. */
const useSupport = ({ config, now }: SupportProps) => {
  const navigate = useNavigate();
  const [clock, setClock] = useState(() => now ?? new Date());
  useEffect(() => {
    if (now) return undefined;
    const timer = window.setInterval(() => setClock(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, [now]);
  // ordering = false: kênh thứ ba là form gửi yêu cầu (giỏ hàng đã có tab riêng).
  const channels = useMemo(() => getFloatingSupportActions(config, false).filter((action) => action.target), [config]);
  const [busy, setBusy] = useState<SupportActionId | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const hours = config?.support_hours?.intervals ?? [];
  const status = getSupportStatus(hours, clock);
  const open = async (action: SupportAction | undefined) => {
    if (!action?.target || busy) return;
    setFailure(null);
    setBusy(action.id);
    try { await executeSupportAction(action.target, (route) => navigate(route, { animate: false })); }
    catch { setFailure("Không mở được kênh hỗ trợ. Vui lòng thử lại hoặc chọn kênh khác."); }
    finally { setBusy(null); }
  };
  return {
    navigate, busy, failure, hours, status, open,
    // Không có lịch thì coi như đang nhận: không tự nói "ngoài giờ" khi chưa biết.
    offHours: status !== null && !status.open,
    channel: (id: SupportActionId) => channels.find((action) => action.id === id),
  };
};

/** Phần đầu tối của tab "Hỗ trợ": trong giờ thì chat là nút chính, ngoài giờ thì gửi yêu cầu là nút chính. */
export const SupportHead = (props: SupportProps) => {
  const { busy, failure, status, open, offHours, channel } = useSupport(props);
  const zalo = channel("zalo");
  const hotline = channel("hotline");
  const request = channel("request");
  const main = offHours || !zalo ? request : zalo;
  const side = offHours ? zalo : hotline;
  return <header className="stage-head support-head">
    <div className="support-head__copy">
      <h1 id="support-hub-title">Chưa biết chọn máy nào?</h1>
      {status ? <p className={`support-head__status${status.open ? " is-open" : ""}`}><i aria-hidden="true" />{status.open ? `Đang làm việc, đến ${status.until}` : `Ngoài giờ, mở lại ${status.reopensAt}${status.day ? ` ${status.day}` : ""}`}</p>
        : <p className="support-head__status">Nhân viên Hoa Nam tư vấn theo việc bạn cần làm.</p>}
      <div className="support-head__actions">
        {main ? <button type="button" className={`support-head__main support-head__main--${main.id}`} aria-busy={busy === main.id} onClick={() => void open(main)}>
          <UiIcon name={main.id === "zalo" ? "message" : "send"} size={20} />{main.id === "zalo" ? "Chat Zalo" : "Gửi yêu cầu"}
        </button> : null}
        {side ? <button type="button" className={`support-head__side support-head__side--${side.id}`} aria-label={side.id === "zalo" ? "Chat Zalo" : `Gọi hotline ${side.subtitle}`} aria-busy={busy === side.id} onClick={() => void open(side)}>
          <UiIcon name={side.id === "zalo" ? "message" : "phone"} size={22} />
        </button> : null}
      </div>
      <p className="support-head__failure" role="status" aria-live="polite">{failure}</p>
    </div>
    <img className="support-head__machine" src={MACHINE_IMAGES.DCPB968} alt="" />
  </header>;
};

/** Phần thân: bốn ô việc hay làm, rồi hotline và giờ hỗ trợ. */
export const SupportBody = (props: SupportProps) => {
  const { navigate, hours, open, offHours, channel, failure } = useSupport(props);
  const cart = useOrderCart();
  const runningOrders = cart?.history.filter((entry) => isOrderOpen(entry.last_status)).length ?? 0;
  const hotline = getSupportHotline(props.config);
  const tiles: { id: string; icon: UiIconName; title: string; badge?: number; onClick: () => void }[] = [
    { id: "orders", icon: "package", title: "Đơn hàng của tôi", badge: runningOrders, onClick: () => navigate("/orders") },
    offHours
      ? { id: "hotline", icon: "phone", title: "Gọi điện trong giờ", onClick: () => void open(channel("hotline")) }
      : { id: "request", icon: "send", title: "Gửi yêu cầu báo giá", onClick: () => void open(channel("request")) },
    { id: "requests", icon: "clipboard", title: "Yêu cầu đã gửi", onClick: () => navigate("/requests") },
    { id: "help", icon: "bookOpen", title: "Hướng dẫn, câu hỏi hay gặp", onClick: () => navigate("/help") },
  ];
  return <section className="support-hub" aria-labelledby="support-hub-title">
    <ul className="support-tiles">
      {tiles.map((tile) => <li key={tile.id}>
        <button type="button" className={`support-tile support-tile--${tile.id}`} onClick={tile.onClick}>
          <UiIcon name={tile.icon} size={24} strokeWidth={1.8} />
          <span>{tile.title}</span>
          <CountBadge count={tile.badge ?? 0} label="đơn đang xử lý" />
        </button>
      </li>)}
    </ul>
    {failure ? <p className="order-field-error" role="alert">{failure}</p> : null}
    <dl className="support-facts">
      <div><dt>Hotline</dt><dd><button type="button" className="stage-link support-facts__hotline" onClick={() => void open(channel("hotline"))}>{hotline.display}</button></dd></div>
      {hours.length ? <div><dt>Giờ hỗ trợ</dt><dd>{hours.map((interval, index) => <span key={`${interval.days.join("-")}:${interval.opens_at}:${index}`}>{formatSupportDays(interval.days)}: {interval.opens_at}–{interval.closes_at}</span>)}</dd></div> : null}
    </dl>
  </section>;
};
