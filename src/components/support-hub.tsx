import { useEffect, useMemo, useState } from "react";

import { CountBadge } from "@/components/count-badge";
import { ORDER_QUESTIONS, REQUEST_QUESTIONS } from "@/catalogue/help-questions";
import { MACHINE_IMAGES, type MachineImageCode } from "@/catalogue/machine-images";
import { AutoCarousel } from "@/components/auto-carousel";
import { FaqList } from "@/components/faq-list";
import { OrderThumbs } from "@/components/order-thumbs";
import { UiIcon, UiIconName } from "@/components/ui-icon";
import { useNavigate } from "@/motion/nav";
import { getOrderSteps, isOrderOpen, ORDER_STATUS_META, OrderHistoryEntry } from "@/order/order-history";
import { formatSupportDays, getSupportStatus, getSupportWeek } from "@/services/contact-config";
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
    navigate, busy, failure, hours, status, open, clock,
    // Không có lịch thì coi như đang nhận: không tự nói "ngoài giờ" khi chưa biết.
    offHours: status !== null && !status.open,
    channel: (id: SupportActionId) => channels.find((action) => action.id === id),
  };
};

const CHANNEL_ICONS: Record<string, UiIconName> = { zalo: "message", hotline: "phone", request: "send" };

/**
 * Phần đầu tab "Hỗ trợ": trạng thái làm việc, ba tình huống hay gặp (tự chạy) và ba kênh liên hệ đứng yên
 * một chỗ. Trong giờ thì chat là nút chính, ngoài giờ thì gửi yêu cầu là nút chính.
 */
export const SupportHead = (props: SupportProps) => {
  const { navigate, busy, failure, status, open, offHours, channel } = useSupport(props);
  const ordering = useOrderCart() !== null;
  const zalo = channel("zalo");
  const request = channel("request");
  const main = offHours || !zalo ? request : zalo;
  const sides = [zalo, channel("hotline"), request].filter((action): action is SupportAction => Boolean(action) && action?.id !== main?.id);
  const labels: Record<string, string> = { zalo: "Chat Zalo", hotline: "Gọi hotline", request: "Gửi yêu cầu" };
  const situations: { key: string; title: string; text: string; cta: string; image: MachineImageCode; onClick: () => void }[] = [
    { key: "choose", title: "Chưa biết chọn máy nào?", text: "Kể việc cần làm, nhân viên Hoa Nam chọn máy cùng bạn.", cta: "Nhờ tư vấn", image: "DCPB968", onClick: () => void open(main) },
    { key: "bulk", title: "Cần mua số lượng lớn?", text: "Gửi danh sách máy và số lượng để nhận báo giá.", cta: "Nhận báo giá", image: "DCZC02-26", onClick: () => void open(request) },
    ordering
      ? { key: "order", title: "Đơn của bạn tới đâu rồi?", text: "Xem từng bước, từ lúc nhận đơn tới lúc giao.", cta: "Xem đơn hàng", image: "D211508", onClick: () => navigate("/orders", { animate: false }) }
      : { key: "sent", title: "Đã gửi yêu cầu rồi?", text: "Xem lại sản phẩm và nội dung bạn đã gửi.", cta: "Xem yêu cầu", image: "D211508", onClick: () => navigate("/requests", { animate: false }) },
  ];
  return <header className="stage-head support-head">
    <div className="support-head__title">
      <h1 id="support-hub-title">Hỗ trợ</h1>
      {status ? <p className={`support-head__status${status.open ? " is-open" : ""}`}><i aria-hidden="true" />{status.open ? `Đang làm việc, đến ${status.until}` : `Ngoài giờ, mở lại ${status.reopensAt}${status.day ? ` ${status.day}` : ""}`}</p> : null}
    </div>
    <AutoCarousel className="support-stage" label="Hoa Nam giúp được gì" slides={situations.map((item) => ({ key: item.key, label: item.title, render: ({ active }) =>
      <article className="support-slide">
        <div className="support-slide__copy">
          <h2>{item.title}</h2>
          <p>{item.text}</p>
          <button type="button" tabIndex={active ? undefined : -1} onClick={item.onClick}>{item.cta} <UiIcon name="arrowRight" size={18} /></button>
        </div>
        <img className="support-slide__machine" src={MACHINE_IMAGES[item.image]} alt="" draggable={false} />
      </article> }))} />
    <div className="support-channels" role="group" aria-label="Kênh liên hệ">
      {main ? <button type="button" className={`support-head__main support-head__main--${main.id}`} aria-busy={busy === main.id} onClick={() => void open(main)}>
        <UiIcon name={CHANNEL_ICONS[main.id]} size={22} /><span>{labels[main.id]}</span>
      </button> : null}
      {sides.map((side) => <button key={side.id} type="button" className={`support-head__side support-head__side--${side.id}`} aria-busy={busy === side.id} onClick={() => void open(side)}>
        <UiIcon name={CHANNEL_ICONS[side.id]} size={22} /><span>{labels[side.id]}</span>
      </button>)}
    </div>
    <p className="support-head__failure" role="status" aria-live="polite">{failure}</p>
  </header>;
};

/** Đơn đang chạy gần nhất: ảnh hàng, trạng thái và thanh bước, chạm vào là tới chi tiết đơn. */
const RunningOrder = ({ order, more, onOpen }: { order: OrderHistoryEntry; more: number; onOpen: () => void }) => {
  const steps = getOrderSteps(order.fulfillment_method);
  const reached = steps.indexOf(order.last_status);
  return <button type="button" className="support-order" onClick={onOpen}>
    <span className="support-order__head"><b>{ORDER_STATUS_META[order.last_status].label}</b><small>Đơn {order.code}</small></span>
    <span className="support-order__row">
      {order.lines ? <OrderThumbs lines={order.lines} total={order.lines.length} /> : null}
      <span className="support-order__copy">{order.first_item}{order.item_count > 1 ? ` và ${order.item_count - 1} sản phẩm khác` : ""}</span>
      <UiIcon name="chevronRight" size={20} />
    </span>
    <span className="support-order__steps" aria-hidden="true">{steps.map((step, index) => <i key={step} className={index <= reached ? "is-done" : undefined} />)}</span>
    {more > 0 ? <small className="support-order__more">và {more} đơn khác đang xử lý</small> : null}
  </button>;
};

/** Phần thân: đơn đang chạy, câu hỏi mở tại chỗ, các mục hay dùng, hotline và lịch làm việc. */
export const SupportBody = (props: SupportProps) => {
  const { navigate, hours, open, channel, failure, clock } = useSupport(props);
  const cart = useOrderCart();
  const running = cart?.history.filter((entry) => isOrderOpen(entry.last_status)) ?? [];
  const hotline = getSupportHotline(props.config);
  const rows: { id: string; icon: UiIconName; title: string; text: string; badge?: number; path: string }[] = [
    { id: "orders", icon: "package", title: "Đơn hàng của tôi", text: "Theo dõi, mua lại, hủy đơn", badge: running.length, path: "/orders" },
    { id: "requests", icon: "clipboard", title: "Yêu cầu đã gửi", text: "Báo giá, đặt trước, tư vấn", path: "/requests" },
    { id: "help", icon: "bookOpen", title: "Hướng dẫn đặt hàng", text: "Ba bước, kèm mọi câu hỏi", path: "/help" },
  ];
  return <section className="support-hub" aria-labelledby="support-hub-title">
    {running.length ? <RunningOrder order={running[0]} more={running.length - 1} onOpen={() => navigate(`/orders/${encodeURIComponent(running[0].code)}`, { animate: false })} /> : null}
    <ul className="support-rows">
      {rows.map((row) => <li key={row.id}>
        <button type="button" className={`support-row support-row--${row.id}`} onClick={() => navigate(row.path, { animate: false })}>
          <span className="support-row__icon"><UiIcon name={row.icon} size={22} strokeWidth={1.8} /></span>
          <span className="support-row__copy"><b>{row.title}</b><small>{row.text}</small></span>
          <CountBadge count={row.badge ?? 0} label="đơn đang xử lý" />
          <UiIcon name="chevronRight" size={20} />
        </button>
      </li>)}
    </ul>
    <section className="support-faq" aria-labelledby="support-faq-title">
      <h2 id="support-faq-title">Câu hỏi hay gặp</h2>
      <FaqList questions={(cart ? ORDER_QUESTIONS : REQUEST_QUESTIONS).slice(0, 4)} />
    </section>
    {failure ? <p className="order-field-error" role="alert">{failure}</p> : null}
    <section className="support-facts" aria-label="Hotline và giờ hỗ trợ">
      <div className="support-facts__call">
        <span><small>Hotline</small><b className="support-facts__hotline">{hotline.display}</b></span>
        <button type="button" aria-label={`Gọi hotline ${hotline.display}`} onClick={() => void open(channel("hotline"))}><UiIcon name="phoneCall" size={22} /></button>
      </div>
      {hours.length ? <div className="support-facts__hours">
        <small>Giờ hỗ trợ</small>
        <ol className="support-week">{getSupportWeek(hours, clock).map((day) => <li key={day.day} className={`${day.open ? "is-open" : ""}${day.today ? " is-today" : ""}`.trim() || undefined}
          aria-label={`${day.label}: ${day.open ? "làm việc" : "nghỉ"}${day.today ? " (hôm nay)" : ""}`}>{day.short}</li>)}</ol>
        <p>{hours.map((interval, index) => <span key={`${interval.days.join("-")}:${interval.opens_at}:${index}`}>{formatSupportDays(interval.days)}: {interval.opens_at}–{interval.closes_at}</span>)}</p>
      </div> : null}
    </section>
  </section>;
};
