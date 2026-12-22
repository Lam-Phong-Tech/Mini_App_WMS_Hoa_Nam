import { useSheetDrag } from "@/motion/sheet-drag";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useParams } from "zmp-ui";
import { useNavigate } from "@/motion/nav";

import { AppShell } from "@/components/app-shell";
import { PublicImage } from "@/components/catalogue/public-image";
import { OrderAddButton, OrderPrice, useCartActions } from "@/components/order-controls";
import { RowSkeleton } from "@/components/catalogue/catalogue-feedback";
import { UiIcon } from "@/components/ui-icon";
import { FollowOaCard } from "@/components/zalo-engage";
import { formatOrderMoney, formatPackConversion } from "@/order/cart-model";
import { CANCEL_REASON_LABELS, formatOrderDateTime, getOrderSteps, isOrderOpen, ORDER_STATUS_META, OrderHistoryEntry, OrderHistoryLine } from "@/order/order-history";
import { formatOrderDate } from "@/pages/order";
import { getContactTargets, getPublicHotline } from "@/services/contact-config";
import { generateOrderIdempotencyKey, toOrderPhone } from "@/services/order-service";
import { openDeviceDialer } from "@/services/phone-dialer";
import { getVietnamesePhoneValidationError } from "@/services/quote-service";
import { FoundationRoute } from "@/routes";
import { useAppContext } from "@/state/app-context";
import { OrderReceipt, useOrderCart } from "@/state/order-context";
import { ApiEnvelope, isApiSuccess, OrderCancelReason, ProductCardDto, PublicOrderDetailDto, PublicOrderStatus } from "@/types/public-api";

const route: FoundationRoute = { key: "orders", path: "/orders", title: "Đơn hàng của tôi", eyebrow: "ĐƠN HÀNG" };

const StatusBadge = ({ status }: { status: PublicOrderStatus }) =>
  <span className={`order-status order-status--${ORDER_STATUS_META[status].tone}`}>{ORDER_STATUS_META[status].label}</span>;

const Unavailable = () => {
  const navigate = useNavigate();
  return <AppShell route={route}><section className="order-screen"><section className="order-empty order-empty--unavailable">
    <span><UiIcon name="package" size={34} /></span>
    <h1>Đặt hàng trực tuyến chưa mở</h1>
    <p>Bạn vẫn có thể gửi yêu cầu tư vấn để Hoa Nam liên hệ báo giá và hỗ trợ đặt hàng.</p>
    <button type="button" className="order-button" onClick={() => navigate("/quote?source=contact", { animate: false })}>Gửi yêu cầu tư vấn</button>
  </section></section></AppShell>;
};

/* Failures ------------------------------------------------------------------ */

interface LookupFailure { message: string; fieldErrors: Record<string, string[]>; retry: boolean }

const describeFailure = (response: ApiEnvelope<unknown>): LookupFailure => {
  if (response.success) return { message: "", fieldErrors: {}, retry: false };
  switch (response.error_code) {
    case "ORDER_NOT_FOUND":
      return { message: "Không tìm thấy đơn với mã và số điện thoại này. Kiểm tra lại mã đơn (dạng PV-…) và số điện thoại đặt hàng.", fieldErrors: {}, retry: false };
    case "RATE_LIMITED":
    case "RATE_LIMIT_EXCEEDED": {
      const seconds = Number(response.meta.retry_after_seconds);
      return { message: `Bạn đã tra cứu nhiều lần. Vui lòng thử lại sau${Number.isFinite(seconds) && seconds > 0 ? ` khoảng ${seconds} giây` : " ít phút"}.`, fieldErrors: {}, retry: false };
    }
    case "VALIDATION_FAILED":
    case "VALIDATION_ERROR":
      return { message: "Thông tin tra cứu chưa hợp lệ.", fieldErrors: response.errors ?? {}, retry: false };
    case "IDEMPOTENCY_CONFLICT":
      return { message: "Yêu cầu hủy đơn này đã được gửi trước đó. Đóng lại và tra cứu đơn để xem trạng thái mới nhất.", fieldErrors: {}, retry: false };
    case "ORDER_NOT_CANCELLABLE":
      return { message: "Đơn đã được xử lý nên không thể hủy trên app. Vui lòng gọi hotline để được hỗ trợ.", fieldErrors: {}, retry: false };
    default:
      return { message: "Chưa kết nối được tới Hoa Nam. Vui lòng kiểm tra mạng và thử lại.", fieldErrors: {}, retry: true };
  }
};

/* Lookup form ---------------------------------------------------------------- */

const LookupForm = ({ initialCode = "", initialPhone = "", onFound, compact = false }: { initialCode?: string; initialPhone?: string; onFound: (detail: PublicOrderDetailDto, phone: string) => void; compact?: boolean }) => {
  const { api } = useAppContext();
  const [code, setCode] = useState(initialCode);
  const [phone, setPhone] = useState(initialPhone);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<LookupFailure | null>(null);
  const [pending, setPending] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    const next: Record<string, string> = {};
    if (!/^[A-Za-z0-9-]{4,32}$/.test(code.trim())) next.code = "Nhập mã đơn, ví dụ PV-000123.";
    const phoneError = getVietnamesePhoneValidationError(phone);
    if (phoneError) next.phone = phoneError;
    setErrors(next);
    setFailure(null);
    if (Object.keys(next).length) return;
    setPending(true);
    const normalizedPhone = toOrderPhone(phone);
    const response = await api.lookupOrder({ code: code.trim().toUpperCase(), phone: normalizedPhone });
    setPending(false);
    if (response.success) { onFound(response.data, normalizedPhone); return; }
    const described = describeFailure(response);
    setFailure(described);
    setErrors(Object.fromEntries(Object.entries(described.fieldErrors).map(([field, messages]) => [field, messages[0]])));
  };
  return <form className={`order-card order-lookup${compact ? " order-lookup--compact" : ""}`} onSubmit={submit} noValidate aria-labelledby="order-lookup-title">
    <h2 id="order-lookup-title">Tra cứu đơn hàng</h2>
    <p className="order-muted-note">Nhập mã đơn và số điện thoại đã dùng khi đặt hàng.</p>
    <label htmlFor="lookup-code">Mã đơn hàng</label>
    <input id="lookup-code" value={code} autoCapitalize="characters" placeholder="Ví dụ PV-000123" maxLength={32} aria-invalid={Boolean(errors.code)} onChange={(event) => setCode(event.target.value)} />
    {errors.code ? <p className="order-field-error" role="alert">{errors.code}</p> : null}
    <label htmlFor="lookup-phone">Số điện thoại đặt hàng</label>
    <input id="lookup-phone" type="tel" inputMode="tel" autoComplete="tel" value={phone} placeholder="Ví dụ 0912345678" maxLength={20} aria-invalid={Boolean(errors.phone)} onChange={(event) => setPhone(event.target.value)} />
    {errors.phone ? <p className="order-field-error" role="alert">{errors.phone}</p> : null}
    {failure?.message ? <p className="order-field-error order-lookup__failure" role="alert">{failure.message}</p> : null}
    <button type="submit" className="order-button" disabled={pending} aria-busy={pending}>{pending ? "Đang tra cứu…" : <><UiIcon name="search" size={19} />Tra cứu</>}</button>
  </form>;
};

/* Orders list ---------------------------------------------------------------- */

/** "Mua lại": adds what can still be ordered, then opens the cart. */
const useReorder = () => {
  const cart = useOrderCart();
  const actions = useCartActions();
  const navigate = useNavigate();
  const [pending, setPending] = useState<string | null>(null);
  const reorder = async (code: string, lines: OrderHistoryLine[]) => {
    if (!cart || !actions || pending) return;
    setPending(code);
    const result = await cart.reorder(lines);
    setPending(null);
    if (!result.added) { actions.notify("Các sản phẩm trong đơn này hiện không còn nhận đặt hàng.", false); return; }
    if (result.skipped) actions.notify(`Đã thêm ${result.added} sản phẩm. ${result.skipped} sản phẩm hiện hết hàng hoặc ngừng bán.`, false);
    navigate("/cart", { animate: false });
  };
  return { reorder, pending };
};

const HistoryItem = ({ entry, onOpen, onReorder, reordering }: { entry: OrderHistoryEntry; onOpen: () => void; onReorder: (() => void) | null; reordering: boolean }) =>
  <li className="order-history-card">
    <button type="button" className="order-history-item" onClick={onOpen}>
      <span className="order-history-item__top"><b>{entry.code}</b><StatusBadge status={entry.last_status} /></span>
      <span className="order-history-item__copy">{entry.first_item || "Đơn hàng"}{entry.item_count > 1 ? ` và ${entry.item_count - 1} sản phẩm khác` : ""}</span>
      <span className="order-history-item__meta"><small>{formatOrderDateTime(entry.created_at)} · {entry.fulfillment_method === "DELIVERY" ? "Giao tận nơi" : "Nhận tại cửa hàng"}</small><strong>{formatOrderMoney(entry.total)}{entry.has_unpriced_items ? " + báo giá" : ""}</strong></span>
    </button>
    <div className="order-history-card__actions">
      {onReorder ? <button type="button" className="order-chip-button" disabled={reordering} aria-busy={reordering} onClick={onReorder}><UiIcon name={reordering ? "loaderCircle" : "reorder"} size={16} />Mua lại</button> : null}
      <button type="button" className="order-chip-button order-chip-button--primary" onClick={onOpen}>{isOrderOpen(entry.last_status) ? <><UiIcon name="truck" size={16} />Theo dõi</> : <>Xem chi tiết <UiIcon name="arrowRight" size={16} /></>}</button>
    </div>
  </li>;

type OrdersTab = "open" | "closed";

export const OrdersPage = () => {
  const cart = useOrderCart();
  const navigate = useNavigate();
  const { reorder, pending } = useReorder();
  const openCount = cart?.history.filter((entry) => isOrderOpen(entry.last_status)).length ?? 0;
  const [tab, setTab] = useState<OrdersTab>(openCount || !cart?.history.length ? "open" : "closed");
  if (!cart) return <Unavailable />;
  const open = (code: string) => navigate(`/orders/${encodeURIComponent(code)}`, { animate: false });
  const tabs: [OrdersTab, string, number][] = [["open", "Đang xử lý", openCount], ["closed", "Đã xong", cart.history.length - openCount]];
  const shown = cart.history.filter((entry) => isOrderOpen(entry.last_status) === (tab === "open"));
  return <AppShell route={route}><section className="order-screen" aria-labelledby="orders-title">
    <header className="order-heading"><span>ĐƠN HÀNG</span><h1 id="orders-title">Đơn hàng của tôi</h1><p>Theo dõi đơn đang giao và mua lại nhanh các đơn trước.</p></header>
    <div className="order-layout">
      <section className="order-card" aria-labelledby="orders-device-title">
        <h2 id="orders-device-title" className="order-visually-hidden">Đơn trên thiết bị này</h2>
        <div className="order-tabs" role="tablist" aria-label="Lọc đơn hàng">{tabs.map(([key, label, count]) =>
          <button key={key} type="button" role="tab" id={`orders-tab-${key}`} aria-selected={tab === key} aria-controls="orders-panel" className={tab === key ? "is-active" : undefined} onClick={() => setTab(key)}>{label}{count ? <span>{count}</span> : null}</button>)}</div>
        <div id="orders-panel" role="tabpanel" aria-labelledby={`orders-tab-${tab}`}>
          {shown.length ? <ul className="order-history">{shown.map((entry) => <HistoryItem key={entry.code} entry={entry} onOpen={() => open(entry.code)}
            onReorder={entry.lines?.length ? () => void reorder(entry.code, entry.lines!) : null} reordering={pending === entry.code} />)}</ul>
            : <div className="order-history-empty"><UiIcon name="packageOpen" size={30} /><p>{tab === "open" ? "Không có đơn nào đang xử lý." : "Chưa có đơn đã hoàn tất hoặc đã hủy."}</p><button type="button" className="order-text-button" onClick={() => navigate("/products", { animate: false })}>Khám phá sản phẩm <UiIcon name="arrowRight" size={16} /></button></div>}
        </div>
        <p className="order-session-note"><UiIcon name="info" size={16} />Thiết bị chỉ lưu mã đơn và sản phẩm đã mua để bạn xem lại, mua lại; số điện thoại chỉ được nhớ nếu bạn chọn "Lưu thông tin nhận hàng" khi đặt.</p>
      </section>
      <LookupForm onFound={(detail, phone) => { cart.rememberLookup(detail, phone); open(detail.code); }} />
    </div>
  </section></AppShell>;
};

/* After checkout: what goes with what was just bought ------------------------- */

const MAX_SUGGESTIONS = 8;

const OrderSuggestions = ({ receipt }: { receipt: OrderReceipt }) => {
  const { api } = useAppContext();
  const navigate = useNavigate();
  const [products, setProducts] = useState<ProductCardDto[]>([]);
  useEffect(() => {
    let active = true;
    const bought = new Set(receipt.lines.map((line) => line.product.product_id));
    const slugs = Array.from(new Set(receipt.lines.map((line) => line.product.slug))).slice(0, 3);
    void Promise.all(slugs.map((slug) => api.getRelatedProducts(slug, undefined, MAX_SUGGESTIONS))).then((responses) => {
      if (!active) return;
      const seen = new Set<string>();
      setProducts(responses.flatMap((response) => isApiSuccess(response) ? response.data : [])
        .filter((product) => !bought.has(product.product_id) && !seen.has(product.product_id) && Boolean(seen.add(product.product_id)))
        .slice(0, MAX_SUGGESTIONS));
    });
    return () => { active = false; };
  }, [api, receipt]);
  if (!products.length) return null;
  return <section className="order-card order-suggestions" aria-labelledby="order-suggestions-title">
    <div className="order-section-heading"><h2 id="order-suggestions-title">Thường mua kèm</h2><button type="button" className="order-text-button" onClick={() => navigate("/products", { animate: false })}>Xem thêm</button></div>
    <ul>{products.map((product) => <li key={product.product_id}>
      <button type="button" className="order-suggestions__open" onClick={() => navigate(`/products/${encodeURIComponent(product.slug)}`, { animate: false })}>
        <PublicImage media={product.cover_media} alt={product.name} className="order-suggestions__image" />
        <small>{product.primary_code ?? product.model ?? ""}</small>
        <b>{product.name}</b>
        <OrderPrice product={product} />
      </button>
      <OrderAddButton product={product} />
    </li>)}</ul>
  </section>;
};

/* Order detail --------------------------------------------------------------- */

/** Before P4 exists on the backend, the receipt from P2 still shows the order. */
export const receiptToDetail = (receipt: OrderReceipt): PublicOrderDetailDto => ({
  ...receipt.order,
  time_slot_label: receipt.recipient.slotLabel,
  payment_method: receipt.order.fulfillment_method === "DELIVERY" ? "COD" : "AT_STORE",
  recipient_name: receipt.recipient.full_name,
  recipient_phone: receipt.recipient.phone,
  address: receipt.order.fulfillment_method === "DELIVERY" ? receipt.recipient.place : null,
  province_name: null,
  ward_name: null,
  pickup_point: receipt.order.fulfillment_method === "PICKUP" ? { name: receipt.recipient.place, address: "", phone: null, open_time: null, close_time: null, maps_url: null } : null,
  note: null,
  items: receipt.lines.map((line) => ({
    product_id: line.skuId,
    name: line.product.name,
    code: line.product.primary_code ?? line.product.model ?? null,
    variant_name: line.variantName,
    unit: line.unit,
    quantity: line.quantity,
    unit_price: line.unitPrice,
    line_total: line.unitPrice === null ? null : line.unitPrice * line.quantity,
    pack_size: line.packSize ?? null,
  })),
  history: [{ status: receipt.order.status, at: receipt.order.created_at, note: "Hoa Nam đã nhận đơn." }],
  can_cancel: false,
  cancel_reason: null,
  updated_at: receipt.order.created_at,
});

const Timeline = ({ detail }: { detail: PublicOrderDetailDto }) => {
  const steps = getOrderSteps(detail.fulfillment_method);
  const reached = new Map(detail.history.map((event) => [event.status, event]));
  // Cancelled even when the backend sent no CANCELLED event (the time is then unknown).
  const isCancelled = detail.status === "CANCELLED";
  const cancelled = isCancelled ? reached.get("CANCELLED") ?? { status: "CANCELLED" as const, at: "", note: null } : null;
  const currentIndex = steps.indexOf(detail.status);
  const lastReached = cancelled ? Math.max(...steps.map((step, index) => reached.has(step) ? index : -1)) : currentIndex;
  return <ol className="order-timeline" aria-label="Tiến trình đơn hàng">
    {/* A cancelled order shows only the steps it went through, then "Đã hủy". */}
    {(cancelled ? steps.slice(0, lastReached + 1) : steps).map((step, index) => {
      const event = reached.get(step);
      const state = index < lastReached || (index === lastReached && (detail.status === "DONE" || cancelled)) ? "done" : index === lastReached && !cancelled ? "current" : "todo";
      return <li key={step} className={`is-${state}`} aria-current={state === "current" ? "step" : undefined}>
        <span className="order-timeline__dot">{state === "done" ? <UiIcon name="check" size={14} /> : null}</span>
        <div><b>{ORDER_STATUS_META[step].label}</b>{event ? <small>{formatOrderDateTime(event.at)}{event.note ? ` · ${event.note}` : ""}</small> : null}</div>
      </li>;
    })}
    {cancelled ? <li className="is-cancelled"><span className="order-timeline__dot"><UiIcon name="x" size={14} /></span><div><b>Đã hủy</b>{cancelled.at || cancelled.note ? <small>{cancelled.at ? formatOrderDateTime(cancelled.at) : ""}{cancelled.at && cancelled.note ? " · " : ""}{cancelled.note ?? ""}</small> : null}</div></li> : null}
  </ol>;
};

const CANCEL_REASONS = Object.entries(CANCEL_REASON_LABELS) as [OrderCancelReason, string][];

const CancelSheet = ({ detail, phone, onClose, onDone }: { detail: PublicOrderDetailDto; phone: string; onClose: () => void; onDone: (detail: PublicOrderDetailDto) => void }) => {
  const { api } = useAppContext();
  const [reason, setReason] = useState<OrderCancelReason | null>(null);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<LookupFailure | null>(null);
  // After the first send the reason is locked: a retry must resend the exact
  // same body under the same key, or the server answers with a conflict.
  const [sent, setSent] = useState(false);
  // One key per cancel intent: a retry after a timeout cannot cancel twice.
  const key = useRef(generateOrderIdempotencyKey());
  const dialogRef = useRef<HTMLDivElement>(null);
  const drag = useSheetDrag(() => { if (!pending) onClose(); });
  useEffect(() => {
    dialogRef.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape" && !pending) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, pending]);
  const submit = async () => {
    if (!reason || pending) return;
    setPending(true); setFailure(null); setSent(true);
    const response = await api.cancelOrder(detail.code, { phone, reason_code: reason, note: note.trim() || null }, key.current);
    setPending(false);
    if (response.success) onDone(response.data);
    else setFailure(describeFailure(response));
  };
  return <div className="order-sheet" role="presentation" onClick={(event) => { if (event.target === event.currentTarget && !pending) onClose(); }}>
    <div className="order-sheet__panel" role="dialog" aria-modal="true" aria-labelledby="cancel-title" tabIndex={-1} ref={dialogRef}>
      <h2 id="cancel-title" className="order-sheet__grab" {...drag}>Hủy đơn {detail.code}?</h2>
      <p className="order-muted-note">Chọn lý do để Hoa Nam phục vụ bạn tốt hơn. Đơn đã hủy không thể khôi phục.</p>
      <fieldset className="order-delivery" aria-label="Lý do hủy">
        {CANCEL_REASONS.map(([code, label]) => <label key={code}><input type="radio" name="cancel-reason" value={code} checked={reason === code} disabled={pending || sent} onChange={() => setReason(code)} /><span><b>{label}</b></span></label>)}
      </fieldset>
      {reason === "OTHER" ? <textarea className="order-sheet__note" rows={3} maxLength={500} value={note} placeholder="Lý do cụ thể (không bắt buộc)" aria-label="Lý do cụ thể" readOnly={sent} onChange={(event) => setNote(event.target.value)} /> : null}
      {failure ? <p className="order-field-error" role="alert">{failure.message}</p> : null}
      <div className="order-sheet__actions">
        <button type="button" className="order-button order-button--secondary" disabled={pending} onClick={onClose}>Giữ đơn</button>
        <button type="button" className="order-button order-button--danger" disabled={!reason || pending} aria-busy={pending} onClick={() => void submit()}>{pending ? "Đang hủy…" : failure?.retry ? "Thử lại" : "Hủy đơn"}</button>
      </div>
    </div>
  </div>;
};

type DetailState =
  | { phase: "loading" }
  | { phase: "need-phone" }
  | { phase: "ready"; detail: PublicOrderDetailDto; fromReceipt: boolean }
  | { phase: "error"; failure: LookupFailure };

export const OrderDetailPage = () => {
  const cart = useOrderCart();
  const { api, config } = useAppContext();
  const navigate = useNavigate();
  const location = useLocation();
  const { code = "" } = useParams<{ code: string }>();
  const [state, setState] = useState<DetailState>({ phase: "loading" });
  const [cancelOpen, setCancelOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const receipt = cart?.receipts.find((item) => item.order.code === code) ?? null;
  // RAM phone from this session first; otherwise the phone the customer chose
  // to remember at checkout, so reopening an order does not ask again.
  const savedPhone = cart?.savedRecipient?.phone ?? null;
  const phone = cart?.phoneFor(code) ?? savedPhone;
  const justPlaced = Boolean(receipt) && new URLSearchParams(location.search).get("placed") === "1";
  const rememberLookup = cart?.rememberLookup;
  const { reorder, pending: reordering } = useReorder();
  const reorderLines = cart?.history.find((entry) => entry.code === code)?.lines ?? null;

  const load = useCallback(async (lookupPhone: string) => {
    setState({ phase: "loading" });
    const response = await api.lookupOrder({ code, phone: lookupPhone });
    if (response.success) {
      rememberLookup?.(response.data, lookupPhone);
      setState({ phase: "ready", detail: response.data, fromReceipt: false });
    } else if (receipt) {
      setState({ phase: "ready", detail: receiptToDetail(receipt), fromReceipt: true });
    } else {
      setState({ phase: "error", failure: describeFailure(response) });
    }
  }, [api, code, receipt, rememberLookup]);

  useEffect(() => {
    if (!cart) return;
    if (phone) void load(phone);
    else setState({ phase: "need-phone" });
    // Load once per order code; later refreshes are explicit.
  }, [code, Boolean(cart)]);

  if (!cart) return <Unavailable />;
  const hotline = getPublicHotline(config);
  const { hotlineHref } = getContactTargets(config);
  const copyCode = async () => {
    try { await navigator.clipboard?.writeText(code); setCopied(true); } catch { setCopied(false); }
  };

  return <AppShell route={route}><section className="order-screen" aria-labelledby="order-detail-title">
    <button type="button" className="order-back" onClick={() => navigate("/orders", { animate: false })}><UiIcon name="arrowLeft" size={19} />Đơn hàng của tôi</button>
    {justPlaced && receipt ? <section className="order-card order-result order-success" role="status">
      <span className="order-confetti" aria-hidden="true">{Array.from({ length: 14 }, (_, index) => <i key={index}></i>)}</span>
      <span className="order-result__icon"><UiIcon name="check" size={34} strokeWidth={3} /></span>
      <h2>Đặt hàng thành công!</h2>
      <ul className="order-success__thumbs" aria-label="Sản phẩm đã đặt">{receipt.lines.slice(0, 4).map((line) =>
        <li key={line.key}><PublicImage media={line.product.cover_media} alt={line.product.name} className="order-success__thumb" /></li>)}
        {receipt.lines.length > 4 ? <li className="order-success__more">+{receipt.lines.length - 4}</li> : null}</ul>
      <p className="order-success__meta"><span>Mã đơn <b>{receipt.order.code}</b></span><span>{formatOrderMoney(receipt.order.total)}{receipt.order.has_unpriced_items ? " + báo giá" : ""}</span></p>
      <p>Hoa Nam sẽ gọi xác nhận đơn trong giờ làm việc. {receipt.order.fulfillment_method === "DELIVERY" ? "Thanh toán khi nhận hàng." : "Thanh toán tại cửa hàng khi nhận."}</p>
      <div className="order-success__actions">
        <button type="button" className="order-button" onClick={() => document.getElementById("order-status-title")?.scrollIntoView({ behavior: "smooth", block: "center" })}><UiIcon name="truck" size={20} />Theo dõi đơn hàng</button>
        <button type="button" className="order-button order-button--secondary" onClick={() => navigate("/products", { animate: false })}>Tiếp tục mua sắm</button>
      </div>
    </section> : null}
    <header className="order-heading order-detail-heading">
      <span>ĐƠN HÀNG</span>
      <h1 id="order-detail-title">{code}</h1>
      <div className="order-detail-heading__actions">
        <button type="button" className="order-chip-button" onClick={() => void copyCode()}><UiIcon name="copy" size={16} />{copied ? "Đã sao chép" : "Sao chép mã"}</button>
        {state.phase === "ready" && !state.fromReceipt && phone ? <button type="button" className="order-chip-button" onClick={() => void load(phone)}><UiIcon name="refreshCw" size={16} />Cập nhật</button> : null}
      </div>
    </header>

    {state.phase === "loading" ? <RowSkeleton rows={3} label="Đang tải đơn hàng" /> : null}
    {state.phase === "need-phone" ? <LookupForm initialCode={code} initialPhone={savedPhone ?? ""} compact onFound={(detail, lookupPhone) => { cart.rememberLookup(detail, lookupPhone); setState({ phase: "ready", detail, fromReceipt: false }); }} /> : null}
    {state.phase === "error" ? <section className="order-card" role="alert"><h2>Chưa xem được đơn hàng</h2><p>{state.failure.message}</p>
      {state.failure.retry && phone ? <button type="button" className="order-button" onClick={() => void load(phone)}>Thử lại</button> : <button type="button" className="order-button" onClick={() => setState({ phase: "need-phone" })}>Nhập lại số điện thoại</button>}
    </section> : null}

    {state.phase === "ready" ? (() => {
      const detail = state.detail;
      const meta = ORDER_STATUS_META[detail.status];
      return <>
        {notice ? <p className="order-session-note order-notice" role="status"><UiIcon name="checkCircle" size={16} />{notice}</p> : null}
        {state.fromReceipt ? <p className="order-session-note" role="note"><UiIcon name="info" size={16} />Chưa tra cứu được trạng thái mới nhất. Đang hiển thị thông tin lúc đặt hàng.</p> : null}
        <section className={`order-card order-status-card order-status-card--${meta.tone}`} aria-labelledby="order-status-title">
          <div className="order-status-card__head"><StatusBadge status={detail.status} /><small>Cập nhật {formatOrderDateTime(detail.updated_at)}</small></div>
          <h2 id="order-status-title">{meta.label}</h2>
          <p>{detail.status === "CANCELLED" && detail.cancel_reason ? `Lý do: ${detail.cancel_reason}` : meta.description}</p>
          {state.fromReceipt ? null : <Timeline detail={detail} />}
        </section>
        <div className="order-layout">
          <div className="order-review">
            <section className="order-card" aria-labelledby="order-receive-title"><h2 id="order-receive-title">Nhận hàng</h2>
              <dl className="order-shipping-details">
                <div><dt>Hình thức</dt><dd>{detail.fulfillment_method === "DELIVERY" ? "Giao tận nơi" : "Nhận tại cửa hàng"}</dd></div>
                <div><dt>Thời gian</dt><dd>{formatOrderDate(detail.requested_date)}{detail.time_slot_label ? ` · ${detail.time_slot_label}` : ""}</dd></div>
                {detail.fulfillment_method === "DELIVERY"
                  ? <div><dt>Địa chỉ</dt><dd>{[detail.address, detail.ward_name && !detail.address?.includes(detail.ward_name) ? detail.ward_name : null, detail.province_name && !detail.address?.includes(detail.province_name) ? detail.province_name : null].filter(Boolean).join(", ")}</dd></div>
                  : detail.pickup_point ? <div><dt>Điểm nhận</dt><dd>{detail.pickup_point.name}{detail.pickup_point.address ? <><br />{detail.pickup_point.address}</> : null}{detail.pickup_point.open_time && detail.pickup_point.close_time ? <><br />Mở cửa {detail.pickup_point.open_time}–{detail.pickup_point.close_time}</> : null}{detail.pickup_point.maps_url ? <><br /><a href={detail.pickup_point.maps_url} target="_blank" rel="noopener noreferrer">Xem bản đồ <UiIcon name="arrowUpRight" size={14} /></a></> : null}</dd></div> : null}
                <div><dt>Người nhận</dt><dd>{detail.recipient_name} · {detail.recipient_phone}</dd></div>
                <div><dt>Thanh toán</dt><dd>{detail.payment_method === "COD" ? "Thanh toán khi nhận hàng" : "Thanh toán tại cửa hàng"}</dd></div>
                {detail.note ? <div><dt>Ghi chú</dt><dd>{detail.note}</dd></div> : null}
              </dl>
            </section>
            <section className="order-card" aria-labelledby="order-items-title"><div className="order-section-heading"><h2 id="order-items-title">Sản phẩm</h2><span>{detail.items.length} dòng</span></div>
              <ul className="order-detail-lines">{detail.items.map((item) => <li key={item.product_id}>
                <div><b>{item.code ?? item.name}</b><span>{item.name}{item.variant_name ? ` · ${item.variant_name}` : ""}</span>
                  <small>{item.unit_price === null ? "Liên hệ báo giá" : `${formatOrderMoney(item.unit_price)} / ${item.unit.toLocaleLowerCase("vi")}`} × {item.quantity} {item.unit.toLocaleLowerCase("vi")}</small>
                  {formatPackConversion(item.quantity, item.pack_size, item.unit) ? <small className="order-pack-hint">Quy đổi: {formatPackConversion(item.quantity, item.pack_size, item.unit)}</small> : null}
                </div>
                <strong>{item.line_total === null ? "Liên hệ" : formatOrderMoney(item.line_total)}</strong>
              </li>)}</ul>
            </section>
          </div>
          <aside className="order-card order-summary"><h2>Thanh toán</h2>
            <dl className="order-totals">
              <div><dt>Tiền hàng</dt><dd>{formatOrderMoney(detail.subtotal)}</dd></div>
              {detail.discount ? <div className="order-totals__discount"><dt>Mã giảm giá{detail.voucher_code ? ` (${detail.voucher_code})` : ""}</dt><dd>−{formatOrderMoney(detail.discount)}</dd></div> : null}
              <div><dt>Phí giao hàng</dt><dd>{detail.shipping_fee ? formatOrderMoney(detail.shipping_fee) : "Miễn phí"}</dd></div>
              <div className="order-totals__total"><dt>Tổng cộng</dt><dd>{formatOrderMoney(detail.total)}</dd></div>
              {detail.has_unpriced_items ? <p>Đơn có sản phẩm chưa công bố giá. Hoa Nam sẽ báo giá phần này khi gọi xác nhận.</p> : null}
              <p>Đặt lúc {formatOrderDateTime(detail.created_at)}</p>
            </dl>
            {reorderLines && !justPlaced ? <button type="button" className="order-button" disabled={Boolean(reordering)} aria-busy={Boolean(reordering)} onClick={() => void reorder(code, reorderLines)}><UiIcon name="reorder" size={20} />Mua lại đơn này</button> : null}
            {detail.can_cancel && phone ? <button type="button" className="order-button order-button--secondary" onClick={() => setCancelOpen(true)}>Hủy đơn</button> : null}
            {hotline && hotlineHref ? <a className="order-text-button" href={hotlineHref} onClick={(event) => { event.preventDefault(); openDeviceDialer(hotline.tel, hotlineHref); }}><UiIcon name="phone" size={16} />Cần hỗ trợ? Gọi {hotline.display}</a> : null}
            <button type="button" className="order-text-button" onClick={() => navigate("/products", { animate: false })}>Tiếp tục mua sắm <UiIcon name="arrowRight" size={16} /></button>
          </aside>
        </div>
        {justPlaced ? <FollowOaCard /> : null}
        {justPlaced && receipt ? <OrderSuggestions receipt={receipt} /> : null}
        {cancelOpen && phone ? <CancelSheet detail={detail} phone={phone} onClose={() => setCancelOpen(false)} onDone={(updated) => {
          setCancelOpen(false);
          cart.rememberLookup(updated, phone);
          setState({ phase: "ready", detail: updated, fromReceipt: false });
          setNotice(`Đã hủy đơn ${updated.code}.`);
        }} /> : null}
      </>;
    })() : null}
  </section></AppShell>;
};
