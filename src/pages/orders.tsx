import { cleanParagraph, formatLocalPhone, INPUT_LIMITS, isOrderCode, keepNames, limitTyping, normalizeOrderCode, PHONE_EXAMPLE, typeOrderCode, typePhone } from "@/validation/text-input";
import { CountBadge, formatCount } from "@/components/count-badge";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useParams } from "zmp-ui";
import { useBack, useNavigate, useReplaceSearch } from "@/motion/nav";
import { smoothScrollTo } from "@/motion/smooth-scroll";

import { getProductDisplayName } from "@/catalogue/catalogue-utils";
import { AppShell } from "@/components/app-shell";
import { BottomSheet, useLingering } from "@/components/bottom-sheet";
import { ProductRail } from "@/components/catalogue/product-rail";
import { PublicImage } from "@/components/catalogue/public-image";
import { CopyCode } from "@/components/copy-code";
import { useReorder, useStillHere } from "@/components/order-controls";
import { OrderPeek } from "@/components/order-peek";
import { OrderingUnavailable } from "@/components/ordering-unavailable";
import { useOrderThumbs } from "@/components/order-thumbs";
import { RowSkeleton } from "@/components/catalogue/catalogue-feedback";
import { StoreMapCard } from "@/components/store-map-card";
import { UiIcon } from "@/components/ui-icon";
import { FollowOaCard } from "@/components/zalo-engage";
import { useAppSnackbar } from "@/hooks/use-app-snackbar";
import { useFreshOrders } from "@/hooks/use-fresh-orders";
import { formatOrderMoney, formatPackConversion, MAX_CART_LINES } from "@/order/cart-model";
import { CANCEL_REASON_LABELS, formatOrderDateTime, formatReceiveDate, formatRecentTime, formatTimeRange, getOrderSteps, isOrderOpen, ORDER_STATUS_META } from "@/order/order-history";
import { formatRetryWait } from "@/services/api-client";
import { toTelHref } from "@/services/contact-config";
import { getSupportHotline } from "@/services/floating-support-config";
import { generateOrderIdempotencyKey, getOrderUnit, needsPaymentCall, toOrderPhone } from "@/services/order-service";
import { openDeviceDialer } from "@/services/phone-dialer";
import { getVietnamesePhoneValidationError } from "@/services/quote-service";
import { FoundationRoute } from "@/routes";
import { useAppContext } from "@/state/app-context";
import { OrderReceipt, useOrderCart } from "@/state/order-context";
import { isConnectionFailure } from "@/state/system-state";
import { ApiFailure, ContactPhoneDto, isApiSuccess, OrderCancelReason, ProductCardDto, PublicOrderAcceptedDto, PublicOrderDetailDto } from "@/types/public-api";

const route: FoundationRoute = { key: "orders", path: "/orders", title: "Đơn hàng của tôi", eyebrow: "ĐƠN HÀNG" };

/* Failures ------------------------------------------------------------------ */

/** `call`: chỉ hotline mới xử lý được, nút chính đổi thành nút gọi. `offline`: chưa tới được máy chủ. */
interface LookupFailure { message: string; fieldErrors: Record<string, string[]>; retry: boolean; call?: true; offline?: true }

/** Lỗi không tùy khách đang tra cứu hay đang hủy: mất mạng, máy chủ bận, đang bảo trì. */
const describeServerFailure = (response: ApiFailure): LookupFailure => {
  if (isConnectionFailure(response)) return { message: "Chưa kết nối được tới Hoa\u00a0Nam. Vui lòng kiểm tra mạng và thử lại.", fieldErrors: {}, retry: true, offline: true };
  if (response.error_code === "MAINTENANCE" || response.error_code === "SERVICE_UNAVAILABLE") return { message: "Hệ thống đang bảo trì. Cần gấp, bạn gọi hotline để được phục vụ ngay.", fieldErrors: {}, retry: true };
  return { message: "Máy chủ đang bận. Vui lòng thử lại sau ít phút.", fieldErrors: {}, retry: true };
};

const describeWait = (response: ApiFailure): string => {
  const seconds = Number(response.meta.retry_after_seconds);
  return Number.isFinite(seconds) && seconds > 0 ? `sau khoảng ${formatRetryWait(seconds)}` : "sau ít phút";
};

/** `knownCode`: khách mở một đơn có sẵn và chỉ nhập số điện thoại, nên không bảo khách kiểm tra lại mã. */
const describeFailure = (response: ApiFailure, knownCode?: string): LookupFailure => {
  switch (response.error_code) {
    case "ORDER_NOT_FOUND":
      return { message: knownCode ? `Số điện thoại chưa khớp với đơn ${knownCode}. Vui lòng nhập số đã dùng khi đặt.`
        : "Không tìm thấy đơn với mã và số điện thoại này. Kiểm tra lại mã đơn (dạng PV-…) và số điện thoại đặt hàng.", fieldErrors: {}, retry: false };
    case "RATE_LIMITED":
    case "RATE_LIMIT_EXCEEDED":
      return { message: `Bạn đã tra cứu nhiều lần. Vui lòng thử lại ${describeWait(response)}.`, fieldErrors: {}, retry: false };
    case "VALIDATION_FAILED":
    case "VALIDATION_ERROR": {
      const fieldErrors = response.errors ?? {};
      // Từng ô đã có lời báo riêng thì không lặp thêm một câu chung.
      return { message: fieldErrors.code || fieldErrors.phone ? "" : "Thông tin tra cứu chưa hợp lệ.", fieldErrors, retry: false };
    }
    default:
      return describeServerFailure(response);
  }
};

const describeCancelFailure = (response: ApiFailure): LookupFailure => {
  switch (response.error_code) {
    case "ORDER_NOT_CANCELLABLE":
      return { message: "Đơn đã được xử lý nên không thể hủy trên app. Vui lòng gọi hotline để được hỗ trợ.", fieldErrors: {}, retry: false, call: true };
    case "RATE_LIMITED":
    case "RATE_LIMIT_EXCEEDED":
      return { message: `Bạn vừa thử hủy nhiều lần. Vui lòng thử lại ${describeWait(response)}.`, fieldErrors: {}, retry: true };
    case "VALIDATION_FAILED":
    case "VALIDATION_ERROR":
    case "IDEMPOTENCY_CONFLICT":
    case "ORDER_NOT_FOUND":
      return { message: "Chưa hủy được đơn. Vui lòng gọi hotline để được hỗ trợ.", fieldErrors: {}, retry: false, call: true };
    default:
      return describeServerFailure(response);
  }
};

/* Lookup form ---------------------------------------------------------------- */

/** `knownCode`: mở lại một đơn đã biết mã, chỉ cần hỏi số điện thoại. Đứng dưới danh sách đơn, nơi đã có nút chính, thì nút không tô đặc. */
const LookupForm = ({ knownCode, initialPhone = "", onFound }: { knownCode?: string; initialPhone?: string; onFound: (detail: PublicOrderDetailDto, phone: string) => void }) => {
  const { api } = useAppContext();
  const [code, setCode] = useState(knownCode ?? "");
  const [phone, setPhone] = useState(initialPhone);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<LookupFailure | null>(null);
  const [pending, setPending] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const clear = (field: string) => { setErrors((current) => { const next = { ...current }; delete next[field]; return next; }); setFailure(null); };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    const next: Record<string, string> = {};
    const wanted = normalizeOrderCode(code);
    if (!wanted) next.code = "Vui lòng nhập mã đơn.";
    else if (!isOrderCode(wanted)) next.code = "Mã đơn có dạng PV-000123.";
    const phoneError = getVietnamesePhoneValidationError(phone);
    if (phoneError) next.phone = phoneError;
    setErrors(next);
    setFailure(null);
    if (Object.keys(next).length) {
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    setPending(true);
    const normalizedPhone = toOrderPhone(phone);
    if (wanted !== code) setCode(wanted);
    const response = await api.lookupOrder({ code: wanted, phone: normalizedPhone });
    setPending(false);
    if (response.success) { onFound(response.data, normalizedPhone); return; }
    const described = describeFailure(response, knownCode);
    setFailure(described);
    setErrors(Object.fromEntries(Object.entries(described.fieldErrors).map(([field, messages]) => [field, messages[0]])));
  };
  return <form className="order-lookup" ref={formRef} onSubmit={submit} noValidate aria-labelledby="order-lookup-title">
    <h2 id="order-lookup-title">{knownCode ? "Xác nhận số điện thoại" : "Tra cứu đơn hàng"}</h2>
    <p className="order-muted-note">{knownCode ? "Để bảo vệ thông tin nhận hàng, hãy nhập số điện thoại đã dùng khi đặt." : "Nhập mã đơn và số điện thoại đã dùng khi đặt hàng."}</p>
    {knownCode ? null : <div className="st-field"><label htmlFor="lookup-code">Mã đơn hàng</label>
      <input id="lookup-code" value={code} autoCapitalize="characters" placeholder="Ví dụ PV-000123" maxLength={INPUT_LIMITS.orderCode} autoComplete="off" autoCorrect="off" spellCheck={false} aria-invalid={Boolean(errors.code)} aria-describedby={errors.code ? "lookup-code-error" : undefined} onChange={(event) => { setCode(typeOrderCode(event.target.value)); clear("code"); }} /></div>}
    {errors.code ? <p id="lookup-code-error" className="order-field-error" role="alert">{errors.code}</p> : null}
    <div className="st-field"><label htmlFor="lookup-phone">Số điện thoại đặt hàng</label>
      <input id="lookup-phone" type="tel" inputMode="tel" autoComplete="tel" value={phone} placeholder={PHONE_EXAMPLE} maxLength={INPUT_LIMITS.phone} aria-invalid={Boolean(errors.phone)} aria-describedby={errors.phone ? "lookup-phone-error" : undefined} onChange={(event) => { setPhone(typePhone(event.target.value)); clear("phone"); }} /></div>
    {errors.phone ? <p id="lookup-phone-error" className="order-field-error" role="alert">{errors.phone}</p> : null}
    {failure?.message ? <p className="order-field-error" role="alert">{failure.message}</p> : null}
    <button type="submit" className={`order-button${knownCode ? "" : " order-button--secondary"}`} disabled={pending} aria-busy={pending}>{pending ? "Đang tra cứu…" : knownCode ? "Xem đơn hàng" : "Tra cứu"}</button>
  </form>;
};

/* Orders list ---------------------------------------------------------------- */

type OrdersTab = "open" | "closed";

export const OrdersPage = () => {
  const cart = useOrderCart();
  const navigate = useNavigate();
  const goBack = useBack("/contact");
  const { search } = useLocation();
  const replaceSearch = useReplaceSearch();
  const { reorder, pending } = useReorder();
  const here = useStillHere();
  useFreshOrders();
  if (!cart) return <OrderingUnavailable route={route} title="Đơn hàng của tôi" icon="package" />;
  const openCount = cart.history.filter((entry) => isOrderOpen(entry.last_status)).length;
  // Tab khách chọn nằm trên đường dẫn nên xem một đơn rồi quay lại vẫn còn. Chưa chọn thì theo số đơn đang xử lý lúc này.
  const chosen = new URLSearchParams(search).get("tab");
  const tab: OrdersTab = chosen === "open" || chosen === "closed" ? chosen : openCount || !cart.history.length ? "open" : "closed";
  const open = (code: string) => navigate(`/orders/${encodeURIComponent(code)}`, { animate: false });
  const tabs: [OrdersTab, string, number][] = [["open", "Đang xử lý", openCount], ["closed", "Đã xong", cart.history.length - openCount]];
  const shown = cart.history.filter((entry) => isOrderOpen(entry.last_status) === (tab === "open"));
  return <AppShell route={route} title="Đơn hàng của tôi" titleId="orders-title" onBack={goBack}>
    <div className="orders">
      <section aria-labelledby="orders-title">
        <div className="chip-links" role="tablist" aria-label="Lọc đơn hàng">{tabs.map(([key, label, count]) =>
          <button key={key} type="button" role="tab" id={`orders-tab-${key}`} aria-selected={tab === key} aria-controls="orders-panel" onClick={() => replaceSearch(`/orders?tab=${key}`)}><span>{label}</span><CountBadge count={count} label="đơn" /></button>)}</div>
        <div id="orders-panel" role="tabpanel" aria-labelledby={`orders-tab-${tab}`}>
          {shown.length ? <ul className="orders__list">{shown.map((entry) => <li key={entry.code}><OrderPeek order={entry} onOpen={() => open(entry.code)}
            onReorder={entry.lines?.length ? () => void reorder(entry.code, entry.lines!) : undefined} reordering={pending === entry.code} /></li>)}</ul>
            : <div className="hn-empty"><span className="hn-empty__icon"><UiIcon name="packageOpen" size={30} /></span><h2>{tab === "open" ? "Chưa có đơn đang xử lý" : "Chưa có đơn đã xong"}</h2><p>{tab === "open" ? "Đơn bạn đặt sẽ hiện ở đây, kèm từng bước tới lúc nhận hàng." : "Đơn đã hoàn tất hoặc đã hủy sẽ nằm ở\u00a0đây."}</p><button type="button" className="order-button" onClick={() => navigate("/products", { animate: false })}>Khám phá sản phẩm</button></div>}
        </div>
        {shown.length ? <p className="order-muted-note">Đơn chỉ lưu trên điện thoại này. Đổi điện thoại thì tra cứu bằng mã đơn và số điện thoại.</p> : null}
      </section>
      <LookupForm onFound={(detail, phone) => { cart.rememberLookup(detail, phone); if (here.current) open(detail.code); }} />
    </div>
  </AppShell>;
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
  return <section className="order-suggestions" aria-labelledby="order-suggestions-title">
    <div className="order-section-heading"><h2 id="order-suggestions-title">Có thể bạn cần thêm</h2><button type="button" className="stage-link" onClick={() => navigate("/products", { animate: false })}>Tất cả<UiIcon name="chevronRight" size={18} /></button></div>
    <ProductRail products={products} returnPath="/orders" label="Có thể bạn cần thêm" />
  </section>;
};

/* Order detail --------------------------------------------------------------- */

/** Đơn lớn: cách thanh toán do Hoa Nam gọi chốt, không ghi "khi nhận hàng" như đơn thường. */
const isPaymentToConfirm = (order: PublicOrderAcceptedDto) => order.payment_to_confirm ?? needsPaymentCall(order);
/** Câu thanh toán ở chi tiết đơn; đơn lớn đã hủy thì không còn gì để chốt. */
export const describePayment = (detail: PublicOrderDetailDto): string | null => isPaymentToConfirm(detail)
  ? detail.status === "CANCELLED" ? null : detail.status === "NEW" ? "Hoa\u00a0Nam sẽ gọi để chốt thanh toán." : "Thanh toán theo thỏa thuận với Hoa\u00a0Nam."
  : detail.payment_method === "COD" ? "Thanh toán khi nhận hàng." : "Thanh toán tại cửa hàng.";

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
        <div><b>{state === "done" ? ORDER_STATUS_META[step].passed ?? ORDER_STATUS_META[step].label : ORDER_STATUS_META[step].label}</b>
          {event ? <small>{formatOrderDateTime(event.at)}{event.note && state === "current" ? <><br />{event.note}</> : null}</small> : null}</div>
      </li>;
    })}
    {cancelled ? <li className="is-cancelled"><span className="order-timeline__dot"><UiIcon name="x" size={14} /></span><div><b>Đã hủy</b>{cancelled.at || cancelled.note ? <small>{cancelled.at ? formatOrderDateTime(cancelled.at) : ""}{cancelled.at && cancelled.note ? <br /> : null}{cancelled.note ?? ""}</small> : null}</div></li> : null}
  </ol>;
};

const CANCEL_REASONS = Object.entries(CANCEL_REASON_LABELS) as [OrderCancelReason, string][];

const CancelSheet = ({ detail, phone, hotline, closing, onClose, onDone }: { detail: PublicOrderDetailDto; phone: string; hotline: ContactPhoneDto; closing: boolean; onClose: () => void; onDone: (detail: PublicOrderDetailDto) => void }) => {
  const { api } = useAppContext();
  const [reason, setReason] = useState<OrderCancelReason | null>(null);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<LookupFailure | null>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  // Cùng lý do thì cùng khóa: gửi lại sau khi quá hạn chờ không hủy hai lần. Khách đổi lý do thì là khóa khác,
  // nếu không máy chủ sẽ báo nội dung không khớp.
  const keys = useRef(new Map<string, string>());
  const submit = async () => {
    if (!reason || pending) return;
    const cleanNote = reason === "OTHER" ? cleanParagraph(note) || null : null;
    const body = `${reason}|${cleanNote ?? ""}`;
    if (!keys.current.has(body)) keys.current.set(body, generateOrderIdempotencyKey());
    setPending(true); setFailure(null);
    const response = await api.cancelOrder(detail.code, { phone, reason_code: reason, note: cleanNote }, keys.current.get(body)!);
    // Máy chủ không cho hủy nữa có thể vì lần bấm trước đã hủy xong mà câu trả lời bị rớt giữa đường.
    const latest = !response.success && (response.error_code === "ORDER_NOT_CANCELLABLE" || response.error_code === "IDEMPOTENCY_CONFLICT")
      ? await api.lookupOrder({ code: detail.code, phone }) : null;
    setPending(false);
    if (response.success) onDone(response.data);
    else if (latest?.success && latest.data.status === "CANCELLED") onDone(latest.data);
    else setFailure(describeCancelFailure(response));
  };
  // Ô ghi lý do hiện ra dưới cùng, có thể nằm khuất sau hàng nút.
  useEffect(() => { if (reason === "OTHER") noteRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [reason]);
  return <BottomSheet className="cancel-sheet" title={`Hủy đơn ${detail.code}?`} hint="Đơn đã hủy không khôi phục được. Cho Hoa&nbsp;Nam biết lý do nhé." closing={closing} locked={pending} onClose={onClose}
    foot={<>
      <button type="button" className="order-button order-button--secondary" disabled={pending} onClick={onClose}>Giữ đơn</button>
      {failure?.call ? <button type="button" className="order-button" onClick={() => openDeviceDialer(hotline.tel, toTelHref(hotline.tel))}><UiIcon name="phone" size={20} />Gọi hotline</button>
        : <button type="button" className="order-button order-button--danger" disabled={!reason || pending} aria-busy={pending} onClick={() => void submit()}>{pending ? "Đang hủy…" : failure?.retry ? "Thử lại" : "Hủy đơn"}</button>}
    </>}>
    <fieldset className="choice-list" aria-label="Lý do hủy">
      {CANCEL_REASONS.map(([code, label]) => <label key={code}><input type="radio" name="cancel-reason" value={code} checked={reason === code} disabled={pending} onChange={() => { setReason(code); setFailure(null); }} /><span>{label}</span></label>)}
    </fieldset>
    {reason === "OTHER" ? <div className="st-field"><label htmlFor="cancel-note">Lý do cụ thể (không bắt buộc)</label>
      <textarea ref={noteRef} id="cancel-note" rows={2} maxLength={INPUT_LIMITS.cancelNote} value={note} placeholder="Ví dụ đặt nhầm máy" readOnly={pending} onChange={(event) => setNote(limitTyping(event.target.value.replace(/[<>]/g, ""), INPUT_LIMITS.cancelNote))} /></div> : null}
    {failure ? <p className="order-field-error" role="alert">{failure.message}</p> : null}
  </BottomSheet>;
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
  const [refreshing, setRefreshing] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelShown, cancelClosing] = useLingering(cancelOpen || null);
  const { openSnackbar } = useAppSnackbar();
  const goBack = useBack("/orders");
  const receipt = cart?.receipts.find((item) => item.order.code === code) ?? null;
  // RAM phone from this session first; otherwise the phone the customer chose
  // to remember at checkout, so reopening an order does not ask again.
  const phone = cart?.phoneFor(code) ?? cart?.guessPhone(code) ?? null;
  const justPlaced = Boolean(receipt) && new URLSearchParams(location.search).get("placed") === "1";
  const rememberLookup = cart?.rememberLookup;
  const { reorder, pending: reordering } = useReorder();
  const reorderLines = cart?.history.find((entry) => entry.code === code)?.lines ?? null;
  const thumbs = useOrderThumbs(reorderLines, MAX_CART_LINES);

  const load = useCallback(async (lookupPhone: string) => {
    // Mã trên đường dẫn có thể bị sửa tay: sai dạng thì báo không tìm thấy, không gọi API.
    if (!isOrderCode(code)) { setState({ phase: "error", failure: { message: "Mã đơn không hợp lệ. Mã đơn có dạng PV-000123.", fieldErrors: {}, retry: false } }); return; }
    setState({ phase: "loading" });
    const response = await api.lookupOrder({ code, phone: lookupPhone });
    if (response.success) {
      rememberLookup?.(response.data, lookupPhone);
      setState({ phase: "ready", detail: response.data, fromReceipt: false });
    } else if (receipt) {
      setState({ phase: "ready", detail: receiptToDetail(receipt), fromReceipt: true });
    } else if (response.error_code === "ORDER_NOT_FOUND" && cart && !cart.phoneFor(code)) {
      // Đơn này đặt bằng số khác số đã lưu: hỏi số, không báo lỗi khách chưa hề gây ra.
      cart.rejectGuess(code);
      setState({ phase: "need-phone" });
    } else {
      setState({ phase: "error", failure: describeFailure(response, code) });
    }
  }, [api, code, receipt, rememberLookup]);

  // "Làm mới": giữ nguyên nội dung đang xem, không đổi cả trang thành khung chờ.
  const refresh = async (lookupPhone: string) => {
    if (refreshing) return;
    setRefreshing(true);
    const response = await api.lookupOrder({ code, phone: lookupPhone });
    setRefreshing(false);
    if (response.success) {
      rememberLookup?.(response.data, lookupPhone);
      setState({ phase: "ready", detail: response.data, fromReceipt: false });
    }
    openSnackbar({ text: response.success ? `${ORDER_STATUS_META[response.data.status].label}, cập nhật lúc ${formatRecentTime(response.data.updated_at)}` : describeFailure(response, code).message, type: "default", icon: false, duration: response.success ? 3000 : 5000 });
  };

  useEffect(() => {
    if (!cart) return;
    if (phone || !isOrderCode(code)) void load(phone ?? "");
    else setState({ phase: "need-phone" });
    // Load once per order code; later refreshes are explicit.
  }, [code, Boolean(cart)]);

  if (!cart) return <OrderingUnavailable route={route} title="Đơn hàng của tôi" icon="package" />;
  const hotline = getSupportHotline(config);
  const hotlineHref = toTelHref(hotline.tel);

  if (justPlaced && receipt) {
    const callPayment = isPaymentToConfirm(receipt.order);
    return <AppShell route={route} activeTab="cart" head={<header className="stage-head stage-head--success order-success" role="status">
      <span className="order-success__check"><UiIcon name="check" size={34} strokeWidth={2.6} /></span>
      <h1 id="order-success-title">Đã nhận đơn của bạn</h1>
      <p>{callPayment ? "Hoa\u00a0Nam sẽ gọi trong giờ làm việc để chốt thanh\u00a0toán." : <>Hoa Nam sẽ gọi xác{"\u00a0"}nhận trong giờ làm việc.</>}</p>
      <ul className="order-success__goods" aria-label="Sản phẩm đã đặt">{receipt.lines.slice(0, 3).map((line) =>
        <li key={line.key}><PublicImage media={line.product.cover_media} alt={line.product.name} /></li>)}
        {receipt.lines.length > 3 ? <li>+{formatCount(receipt.lines.length - 3, 9)}</li> : null}</ul>
    </header>}>
      <section className="order-screen order-screen--success" aria-labelledby="order-success-title">
        <dl className="order-success__meta">
          <div><dt>Mã đơn</dt><dd><b>{receipt.order.code}</b></dd></div>
          <div><dt>Tổng tiền</dt><dd>{receipt.order.has_unpriced_items && !receipt.order.subtotal ? "Chờ báo giá" : <>{formatOrderMoney(receipt.order.total)}{receipt.order.has_unpriced_items ? " + báo giá" : ""}</>}</dd></div>
          <div><dt>Nhận hàng</dt><dd>{formatReceiveDate(receipt.order.requested_date)}{receipt.recipient.slotLabel ? `, ${formatTimeRange(receipt.recipient.slotLabel)}` : ""}
            <small>{receipt.order.fulfillment_method === "DELIVERY" ? "Giao tới " : ""}{keepNames(receipt.recipient.place)}</small></dd></div>
          <div><dt>Thanh toán</dt><dd>{callPayment ? "Chốt khi Hoa\u00a0Nam gọi" : receipt.order.fulfillment_method === "DELIVERY" ? "Khi nhận hàng" : "Tại cửa hàng khi nhận"}</dd></div>
        </dl>
        <button type="button" className="order-button" onClick={() => { navigate(`/orders/${encodeURIComponent(code)}`, { animate: false, replace: true }); smoothScrollTo(0); }}>Xem lại đơn hàng</button>
        <button type="button" className="hn-empty__link" onClick={() => navigate("/home", { animate: false })}>Về trang chủ</button>
        <FollowOaCard />
        <OrderSuggestions receipt={receipt} />
      </section>
    </AppShell>;
  }

  // Đơn đã hủy thì không nhắc lại lịch nhận hàng: khách lướt nhanh dễ tưởng đơn còn hiệu lực.
  const summary = state.phase === "ready" && state.detail.status !== "CANCELLED"
    ? [state.detail.fulfillment_method === "DELIVERY" ? "Giao tận nơi" : "Nhận tại cửa hàng", formatReceiveDate(state.detail.requested_date), state.detail.time_slot_label ? formatTimeRange(state.detail.time_slot_label) : null].filter(Boolean).join(", ")
    : undefined;
  return <AppShell route={route} title={`Đơn ${code}`} titleId="order-detail-title" subtitle={summary} onBack={goBack}><section className="order-screen order-screen--detail" aria-labelledby="order-detail-title">
    {state.phase === "loading" ? <RowSkeleton rows={3} label="Đang tải đơn hàng" /> : null}
    {state.phase === "need-phone" ? <LookupForm knownCode={code} initialPhone={cart.phoneFor(code) ?? cart.guessPhone(code) ?? ""} onFound={(detail, lookupPhone) => { cart.rememberLookup(detail, lookupPhone); setState({ phase: "ready", detail, fromReceipt: false }); }} /> : null}
    {state.phase === "error" ? <section className="hn-empty" role="alert">
      <span className="hn-empty__icon"><UiIcon name={state.failure.offline ? "wifiOff" : "packageOpen"} size={30} /></span>
      <h2>Chưa xem được đơn&nbsp;hàng</h2><p>{state.failure.message}</p>
      {state.failure.retry && phone ? <button type="button" className="order-button" onClick={() => void load(phone)}>Thử lại</button>
        : isOrderCode(code) ? <button type="button" className="order-button" onClick={() => setState({ phase: "need-phone" })}>Nhập lại số điện thoại</button>
          : <button type="button" className="order-button" onClick={() => navigate("/orders", { animate: false, replace: true })}>Về danh sách đơn</button>}
    </section> : null}

    {state.phase === "ready" ? (() => {
      const detail = state.detail;
      const meta = ORDER_STATUS_META[detail.status];
      const payment = describePayment(detail);
      return <>
        {state.fromReceipt ? <p className="order-muted-note" role="note">Chưa tra cứu được trạng thái mới nhất. Đang hiển thị thông tin lúc đặt hàng.</p> : null}
        <section className={`order-card order-status-card order-status-card--${meta.tone}`} aria-labelledby="order-status-title">
          <h2 id="order-status-title">{meta.label}</h2>
          <p>{detail.status === "CANCELLED" && detail.cancel_reason ? `Lý do: ${detail.cancel_reason}` : meta.description}</p>
          <div className="order-status-card__head"><small>Cập nhật {formatOrderDateTime(detail.updated_at)}</small>
            {phone && isOrderOpen(detail.status) ? <button type="button" className="stage-link" disabled={refreshing} aria-busy={refreshing} onClick={() => void refresh(phone)}>{refreshing ? "Đang tải…" : "Làm mới"}</button> : null}</div>
          {state.fromReceipt ? null : <Timeline detail={detail} />}
        </section>
        <div className="order-layout">
          <div className="order-review">
            <section className="order-card" aria-labelledby="order-items-title"><div className="order-section-heading"><h2 id="order-items-title">Sản phẩm</h2><span>{detail.items.length} sản phẩm</span></div>
              <ul className="order-goods">{detail.items.map((item) => {
                // Đơn đặt trên điện thoại này biết đường dẫn sản phẩm: chạm vào dòng để xem lại máy đã mua.
                const slug = reorderLines?.find((line) => line.sku_id === item.product_id)?.slug;
                const packs = formatPackConversion(item.quantity, item.pack_size, getOrderUnit(item.unit));
                const row = <>
                  <PublicImage media={thumbs.get(item.product_id)?.media ?? null} alt="" className="order-goods__image" />
                  <span className="order-goods__copy"><b>{getProductDisplayName({ name: item.name, primary_code: item.code ?? undefined, model: undefined }) ?? item.name}</b>
                    <small>{[item.code, item.variant_name].filter(Boolean).join(", ")}</small>
                    <small>{item.quantity.toLocaleString("vi-VN")} {getOrderUnit(item.unit).toLocaleLowerCase("vi")}{item.quantity > 1 && item.unit_price !== null ? ` × ${formatOrderMoney(item.unit_price)}` : ""}{packs ? ` (${packs})` : ""}</small>
                    <strong>{item.line_total === null ? "Chờ báo giá" : formatOrderMoney(item.line_total)}</strong></span>
                </>;
                return <li key={item.product_id}>{slug
                  ? <button type="button" onClick={() => navigate(`/products/${encodeURIComponent(slug)}`, { animate: false })}>{row}<UiIcon name="chevronRight" size={20} /></button>
                  : <div>{row}</div>}</li>;
              })}</ul>
            </section>
            <section className="order-card" aria-labelledby="order-receive-title"><h2 id="order-receive-title">Nhận hàng</h2>
              <CopyCode label="Mã đơn" code={detail.code} />
              <dl className="order-shipping-details">
                <div><dt>Hình thức</dt><dd>{detail.fulfillment_method === "DELIVERY" ? "Giao tận nơi" : "Nhận tại cửa hàng"}</dd></div>
                <div><dt>Thời gian</dt><dd>{formatReceiveDate(detail.requested_date).replace(/\u00a0(?=\d)/u, " ")}/{detail.requested_date.slice(0, 4)}{detail.time_slot_label ? <><br />{formatTimeRange(detail.time_slot_label)}</> : null}</dd></div>
                <div><dt>Người nhận</dt><dd>{detail.recipient_name}<br />{formatLocalPhone(detail.recipient_phone)}</dd></div>
                {detail.note ? <div><dt>Ghi chú</dt><dd>{detail.note}</dd></div> : null}
                {detail.fulfillment_method === "DELIVERY"
                  ? <div><dt>Địa chỉ</dt><dd>{keepNames([detail.address, detail.ward_name && !detail.address?.includes(detail.ward_name) ? detail.ward_name : null, detail.province_name && !detail.address?.includes(detail.province_name) ? detail.province_name : null].filter(Boolean).join(", "))}</dd></div>
                  : detail.pickup_point ? <div><dt>Điểm nhận</dt><dd>{keepNames(detail.pickup_point.name)}{detail.pickup_point.address ? <><br />{keepNames(detail.pickup_point.address)}</> : null}{detail.pickup_point.open_time && detail.pickup_point.close_time ? <><br />Mở cửa {detail.pickup_point.open_time}–{detail.pickup_point.close_time}</> : null}</dd></div> : null}
              </dl>
              {detail.pickup_point && detail.status !== "CANCELLED" ? <StoreMapCard name={detail.pickup_point.name} address={detail.pickup_point.address} mapsUrl={detail.pickup_point.maps_url} /> : null}
            </section>
          </div>
          <aside className="order-card order-summary"><h2>Thanh toán</h2>
            <div className="order-totals"><dl>{detail.has_unpriced_items && !detail.subtotal ? <div className="order-totals__total"><dt>Tổng tiền</dt><dd>Chờ báo giá</dd></div> : <>
              <div><dt>Tiền hàng</dt><dd>{formatOrderMoney(detail.subtotal)}</dd></div>
              {detail.discount ? <div className="order-totals__discount"><dt>Mã giảm giá{detail.voucher_code ? ` (${detail.voucher_code})` : ""}</dt><dd>−{formatOrderMoney(detail.discount)}</dd></div> : null}
              {detail.fulfillment_method === "DELIVERY" ? <div><dt>Phí giao hàng</dt><dd>{detail.shipping_fee ? formatOrderMoney(detail.shipping_fee) : "Miễn phí"}</dd></div> : null}
              <div className="order-totals__total"><dt>Tổng tiền</dt><dd>{formatOrderMoney(detail.total)}{detail.has_unpriced_items ? " + báo giá" : ""}</dd></div>
            </>}</dl>
              {detail.has_unpriced_items ? <p>Chưa gồm sản phẩm chờ báo giá. Hoa&nbsp;Nam sẽ báo giá khi xác nhận đơn.</p> : null}
              <p>{payment ? <>{payment}<br /></> : null}Đặt lúc {formatOrderDateTime(detail.created_at)}</p>
            </div>
            {reorderLines ? <button type="button" className={`order-button${isOrderOpen(detail.status) ? " order-button--secondary" : ""}`} disabled={Boolean(reordering)} aria-busy={Boolean(reordering)} onClick={() => void reorder(code, reorderLines)}>Mua lại đơn này</button> : null}
            {detail.can_cancel && phone ? <button type="button" className="order-button order-button--quiet" onClick={() => setCancelOpen(true)}>Hủy đơn</button> : null}
            <a className="hn-empty__link" href={hotlineHref} onClick={(event) => { event.preventDefault(); openDeviceDialer(hotline.tel, hotlineHref); }}><UiIcon name="phone" size={18} />Gọi hỗ trợ {hotline.display}</a>
          </aside>
        </div>
        {cancelShown && phone ? <CancelSheet detail={detail} phone={phone} hotline={hotline} closing={cancelClosing} onClose={() => setCancelOpen(false)} onDone={(updated) => {
          setCancelOpen(false);
          cart.rememberLookup(updated, phone);
          setState({ phase: "ready", detail: updated, fromReceipt: false });
          // Nút Hủy nằm cuối trang, trạng thái nằm đầu trang: đưa khách lên để thấy đơn đã đổi.
          smoothScrollTo(0);
          openSnackbar({ text: `Đã hủy đơn ${updated.code}`, type: "default", icon: false, duration: 3500 });
        }} /> : null}
      </>;
    })() : null}
  </section></AppShell>;
};
