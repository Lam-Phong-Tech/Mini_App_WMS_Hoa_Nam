import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@/motion/nav";

import { getProductDisplayName } from "@/catalogue/catalogue-utils";
import { createProductSelectionSnapshot } from "@/catalogue/product-identity";
import { AppShell } from "@/components/app-shell";
import { PublicImage } from "@/components/catalogue/public-image";
import { RowSkeleton } from "@/components/catalogue/catalogue-feedback";
import { ProductCard } from "@/components/catalogue/product-card";
import { useRelatedProducts } from "@/hooks/use-product-detail";
import { FreeShippingBar, OrderPackHint, OrderQuantity, OrderTierNudge, useCartActions } from "@/components/order-controls";
import { UiIcon } from "@/components/ui-icon";
import { CartLine, formatOrderMoney, formatPackConversion, formatUnitPrice, getLineBasePrice, getLineTierSaving, toOrderLines } from "@/order/cart-model";
import { formatTimeRange } from "@/order/order-history";
import { getContactTargets, getPublicHotline } from "@/services/contact-config";
import {
  classifyOrderFailure,
  estimateOrderTotals,
  isPickupOpenOn,
  OrderDraft,
  OrderFailureAction,
  OrderFieldErrors,
  validateOrderDraft,
} from "@/services/order-service";
import { DEV_ZALO_PHONE_TOKEN_PREFIX, DEV_ZALO_PROFILE } from "@/services/dev-mock-commerce";
import { openDeviceDialer } from "@/services/phone-dialer";
import { loadProvinces, loadWards } from "@/services/address-kit";
import { LocationPicker } from "@/components/location-picker";
import { canUseZaloFeatures, getZaloDisplayName, getZaloPhoneToken } from "@/services/zalo-features";
import { FoundationRoute } from "@/routes";
import { useAppContext } from "@/state/app-context";
import { CheckoutDraft, OrderReceipt, useOrderCart } from "@/state/order-context";
import { useQuoteWorkflow } from "@/state/quote-workflow-context";
import { ApiEnvelope, FulfillmentMethodCode, FulfillmentOptionsDto, isApiSuccess, LocationDto, PromotionDto, PublicOrderAcceptedDto, PublicOrderInput, VoucherQuoteDto } from "@/types/public-api";
import { AnimatedNumber } from "@/motion/animated-number";

const route: FoundationRoute = { key: "orders", path: "/cart", title: "Đặt hàng", eyebrow: "ĐẶT HÀNG" };
const lineLabel = (line: CartLine) => line.product.primary_code ?? line.product.model ?? line.product.name;

const OrderSteps = ({ step }: { step: number }) => <ol className="order-steps" aria-label="Các bước đặt hàng">{["Giỏ hàng", "Nhận hàng", "Xác nhận"].map((label, index) => <li key={label} className={index + 1 <= step ? "is-current" : ""} aria-current={index + 1 === step ? "step" : undefined}><span>{index + 1 < step ? <UiIcon name="check" size={16} /> : index + 1}</span>{label}</li>)}</ol>;

const OrderUnavailable = () => {
  const navigate = useNavigate();
  return <AppShell route={route}><section className="order-screen" aria-labelledby="order-unavailable-title">
    <button type="button" className="order-back" onClick={() => navigate("/home", { animate: false })}><UiIcon name="arrowLeft" size={19} />Trang chủ</button>
    <section className="order-empty order-empty--unavailable hn-empty">
      <span className="hn-empty__icon"><UiIcon name="shoppingCart" size={34} /></span>
      <h1 id="order-unavailable-title">Đặt hàng trực tuyến chưa mở</h1>
      <p>Bạn vẫn có thể gửi yêu cầu tư vấn để Hoa Nam liên hệ báo giá và hỗ trợ đặt hàng.</p>
      <button type="button" className="order-button" onClick={() => navigate("/quote?source=contact", { animate: false })}>Gửi yêu cầu tư vấn <UiIcon name="arrowRight" size={20} /></button>
      <button type="button" className="order-empty__link" onClick={() => navigate("/products", { animate: false })}>Xem sản phẩm</button>
    </section>
  </section></AppShell>;
};

const OrderEmpty = () => {
  const navigate = useNavigate();
  return <section className="order-empty hn-empty"><span className="hn-empty__icon"><UiIcon name="shoppingCart" size={34} /></span><h2>Giỏ hàng đang trống</h2><p>Chọn sản phẩm và số lượng để đặt hàng.</p><button type="button" className="order-button" onClick={() => navigate("/products", { animate: false })}>Khám phá sản phẩm <UiIcon name="arrowRight" size={20} /></button>
    <button type="button" className="order-button order-button--secondary" onClick={() => navigate("/orders", { animate: false })}><UiIcon name="truck" size={19} />Đơn hàng của tôi</button></section>;
};

const EstimateRows = ({ subtotal, discount = 0, shippingFee, total, hasUnpricedItems, shippingKnown, tierSaving = 0, voucherCode = null, shippingDiscount = 0 }: { subtotal: number; discount?: number; shippingFee: number; total: number; hasUnpricedItems: boolean; shippingKnown: boolean; tierSaving?: number; voucherCode?: string | null; shippingDiscount?: number }) =>
  <div className="order-totals">
    <dl>
    <div><dt>Tạm tính</dt><dd><AnimatedNumber value={subtotal} format={formatOrderMoney} /></dd></div>
    {tierSaving > 0 ? <div className="order-totals__saving"><dt>Đã gồm giá sỉ</dt><dd>tiết kiệm {formatOrderMoney(tierSaving)}</dd></div> : null}
    {discount > 0 ? <div className="order-totals__discount"><dt>Mã giảm giá{voucherCode ? ` (${voucherCode})` : ""}</dt><dd>−{formatOrderMoney(discount)}</dd></div> : null}
    <div><dt>Phí giao hàng</dt><dd>{shippingKnown ? shippingFee ? formatOrderMoney(shippingFee) : shippingDiscount > 0 ? <span className="order-totals__free">Miễn phí <small>({voucherCode})</small></span> : "Miễn phí" : "Tính ở bước tiếp theo"}</dd></div>
    <div className="order-totals__total"><dt>Tổng dự kiến</dt><dd><AnimatedNumber value={total} format={formatOrderMoney} /></dd></div>
    </dl>
    <p>{hasUnpricedItems ? "Có sản phẩm chưa công bố giá: Hoa Nam sẽ báo giá khi xác nhận đơn. " : ""}Số tiền chính xác được Hoa Nam xác nhận khi tạo đơn. Thanh toán khi nhận hàng.</p>
  </div>;

/* Voucher (P11) ------------------------------------------------------------ */

type VoucherState =
  | { phase: "idle" }
  | { phase: "checking"; code: string }
  | { phase: "applied"; quote: VoucherQuoteDto }
  | { phase: "error"; code: string; message: string };

const VOUCHER_MESSAGES: Record<string, string> = {
  VOUCHER_INVALID: "Mã giảm giá không đúng hoặc đã hết hạn.",
  VOUCHER_NOT_APPLICABLE: "Mã chưa áp dụng được cho đơn này.",
  VALIDATION_FAILED: "Mã giảm giá không hợp lệ.",
};

/** Re-prices the voucher whenever the code, the items or the method change. */
const useVoucher = (code: string, items: { product_id: string; quantity: number }[], method: FulfillmentMethodCode) => {
  const { api } = useAppContext();
  const [state, setState] = useState<VoucherState>({ phase: "idle" });
  const [nonce, setNonce] = useState(0);
  const itemsKey = JSON.stringify(items);
  useEffect(() => {
    if (!code) { setState({ phase: "idle" }); return undefined; }
    let active = true;
    setState({ phase: "checking", code });
    const parsed = JSON.parse(itemsKey) as { product_id: string; quantity: number }[];
    api.quoteVoucher({ code, items: parsed, fulfillment_method: method }).then((response) => {
      if (!active) return;
      if (isApiSuccess(response)) setState({ phase: "applied", quote: response.data });
      else setState({ phase: "error", code, message: response.errors?.code?.[0] ?? VOUCHER_MESSAGES[response.error_code ?? ""] ?? "Chưa kiểm tra được mã. Vui lòng thử lại." });
    }, () => { if (active) setState({ phase: "error", code, message: "Chưa kiểm tra được mã. Vui lòng thử lại." }); });
    return () => { active = false; };
  }, [api, code, itemsKey, method, nonce]);
  const recheck = useCallback(() => setNonce((value) => value + 1), []);
  return { state, recheck };
};

/** Codes from running promotions (P10), offered as one-tap chips. */
const usePromotionCodes = () => {
  const { api } = useAppContext();
  const [codes, setCodes] = useState<{ code: string; title: string }[]>([]);
  useEffect(() => {
    let active = true;
    api.getPromotions().then((response) => {
      if (!active || !isApiSuccess(response)) return;
      setCodes(response.data.flatMap((promotion) => promotion.voucher_code ? [{ code: promotion.voucher_code, title: promotion.title }] : []));
    }, () => undefined);
    return () => { active = false; };
  }, [api]);
  return codes;
};

const VoucherBox = ({ state, disabled, onApply, onRemove }: { state: VoucherState; disabled: boolean; onApply: (code: string) => void; onRemove: () => void }) => {
  const [text, setText] = useState("");
  const suggestions = usePromotionCodes();
  const appliedCode = state.phase === "applied" ? state.quote.code : null;
  const submit = (code: string) => {
    const value = code.trim().toUpperCase();
    if (value) onApply(value);
  };
  return <section className="order-voucher" aria-labelledby="order-voucher-title">
    <h3 id="order-voucher-title"><UiIcon name="ticket" size={17} />Mã giảm giá</h3>
    {state.phase === "applied" ? <div className="order-voucher__applied" role="status">
      <span><b>{state.quote.code}</b><small>{state.quote.title}</small>
        {state.quote.ends_at ? <small>Hạn dùng: {new Date(state.quote.ends_at).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Ho_Chi_Minh" })}</small> : null}</span>
      <button type="button" className="order-text-button" disabled={disabled} onClick={() => { setText(""); onRemove(); }}>Bỏ mã</button>
    </div> : <form className="order-voucher__form" onSubmit={(event) => { event.preventDefault(); submit(text); }}>
      <input aria-label="Nhập mã giảm giá" placeholder="Nhập mã giảm giá" maxLength={20} autoCapitalize="characters" value={text} disabled={disabled}
        aria-invalid={state.phase === "error"} aria-describedby={state.phase === "error" ? "order-voucher-error" : undefined}
        onChange={(event) => setText(event.target.value.toUpperCase())} />
      <button type="submit" className="order-button order-button--secondary" disabled={disabled || !text.trim() || state.phase === "checking"}>{state.phase === "checking" ? "Đang kiểm tra…" : "Áp dụng"}</button>
    </form>}
    {state.phase === "error" ? <p id="order-voucher-error" className="order-field-error" role="alert">{state.code}: {state.message} <button type="button" className="order-text-button" onClick={onRemove}>Bỏ mã</button></p> : null}
    {suggestions.length && !appliedCode ? <div className="order-voucher__chips" aria-label="Mã đang có">
      {suggestions.map((item) => <button key={item.code} type="button" disabled={disabled} onClick={() => { setText(item.code); submit(item.code); }}><b>{item.code}</b><small>{item.title}</small></button>)}
    </div> : null}
  </section>;
};

/* Cart ------------------------------------------------------------------- */

/** Dòng hỗ trợ thay nút hỗ trợ nổi ở giỏ và thanh toán (nút nổi che giá và nút xóa). */
const OrderHelpLine = ({ hotline, hotlineHref }: { hotline: ReturnType<typeof getPublicHotline>; hotlineHref: ReturnType<typeof getContactTargets>["hotlineHref"] }) => {
  const navigate = useNavigate();
  return <p className="order-help-line"><UiIcon name="headset" size={16} />Cần hỗ trợ khi đặt hàng? {hotline && hotlineHref
    ? <a href={hotlineHref} onClick={(event) => { event.preventDefault(); openDeviceDialer(hotline.tel, hotlineHref); }}>Gọi {hotline.display}</a>
    : <button type="button" onClick={() => navigate("/contact", { animate: false })}>Liên hệ Hoa Nam</button>}</p>;
};

/** Ví mã ở giỏ: chọn sẵn một mã đang chạy (P10); mã được kiểm tra thật ở bước đặt hàng (P11). */
const CartVouchers = () => {
  const cart = useOrderCart();
  const { api } = useAppContext();
  const [promotions, setPromotions] = useState<PromotionDto[]>([]);
  useEffect(() => {
    let active = true;
    api.getPromotions().then((response) => { if (active && isApiSuccess(response)) setPromotions(response.data.filter((item) => item.voucher_code)); }, () => undefined);
    return () => { active = false; };
  }, [api]);
  if (!cart) return null;
  const chosen = cart.draft.voucher_code;
  if (!promotions.length) return <p className="order-session-note order-session-note--promo"><UiIcon name="ticket" size={16} />Có mã giảm giá? Nhập ở bước tiếp theo.</p>;
  return <div className="cart-vouchers">
    <p className="cart-vouchers__title"><UiIcon name="ticket" size={16} />Mã giảm giá<small>{chosen ? "Kiểm tra và trừ tiền ở bước sau" : "Chọn một mã để dùng cho đơn này"}</small></p>
    <ul>{promotions.map((item) => {
      const selected = chosen === item.voucher_code;
      return <li key={item.id}><button type="button" aria-pressed={selected} className={selected ? "is-selected" : undefined}
        onClick={() => cart.setDraft({ ...cart.draft, voucher_code: selected ? "" : item.voucher_code as string })}>
        <b>{item.voucher_code}</b><small>{item.title}</small>{selected ? <UiIcon name="check" size={16} /> : null}
      </button></li>;
    })}</ul>
  </div>;
};

/** Gợi ý thêm cho đơn: sản phẩm liên quan tới món đầu giỏ, chưa có trong giỏ. */
const CartSuggestions = ({ lines }: { lines: CartLine[] }) => {
  const { api } = useAppContext();
  const related = useRelatedProducts(api, lines.find((line) => !line.unavailable)?.product.slug);
  const inCart = new Set(lines.map((line) => line.product.product_id));
  const products = related.products.filter((product) => !inCart.has(product.product_id) && product.availability === "IN_STOCK").slice(0, 6);
  if (!products.length) return null;
  return <section className="cart-suggest" aria-labelledby="cart-suggest-title">
    <h2 id="cart-suggest-title">Gợi ý thêm cho đơn này</h2>
    <div className="cart-suggest__list">{products.map((product) => <ProductCard key={product.product_id} product={product} returnPath="/cart" />)}</div>
  </section>;
};

export const OrderCartPage = () => {
  const navigate = useNavigate();
  const cart = useOrderCart();
  const actions = useCartActions();
  const { api, config } = useAppContext();
  const [priceNotice, setPriceNotice] = useState(false);
  // Only for the free-shipping nudge; checkout reloads P1 for the real rules.
  const [freeShippingFrom, setFreeShippingFrom] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    void api.getFulfillmentOptions().then((response) => {
      const delivery = isApiSuccess(response) && response.data.methods.some((method) => method.code === "DELIVERY" && method.enabled);
      if (active && delivery && isApiSuccess(response)) setFreeShippingFrom(response.data.free_shipping_from);
    });
    return () => { active = false; };
  }, [api]);
  const refresh = cart?.refresh;
  // Prices and stock can change while a cart waits on the device.
  useEffect(() => { if (refresh) void refresh().then((changed) => setPriceNotice(changed.length > 0)); }, [refresh]);
  if (!cart) return <OrderUnavailable />;
  const hotline = getPublicHotline(config);
  const { hotlineHref } = getContactTargets(config);
  const blocked = cart.lines.some((line) => line.unavailable);
  const openProduct = (line: CartLine) => navigate(`/products/${encodeURIComponent(line.product.slug)}`, { animate: false });
  const estimate = estimateOrderTotals(toOrderLines(cart.lines.filter((line) => !line.unavailable)), "PICKUP", { shipping_fee: 0, free_shipping_from: null });
  const tierSaving = cart.lines.filter((line) => !line.unavailable).reduce((sum, line) => sum + getLineTierSaving(line), 0);
  const freeShipping = freeShippingFrom !== null && estimate.subtotal >= freeShippingFrom;
  return <AppShell route={route}>
    <section className="order-screen order-screen--cart" aria-labelledby="order-cart-title">
      <button type="button" className="order-back" onClick={() => navigate("/products", { animate: false })}><UiIcon name="arrowLeft" size={19} />Tiếp tục chọn sản phẩm</button>
      <header className="order-heading"><span>ĐẶT HÀNG</span><h1 id="order-cart-title">Giỏ hàng của bạn</h1>{cart.lines.length ? <p>Chọn số lượng rồi điền thông tin nhận hàng.</p> : null}</header>
      {cart.lines.length ? <OrderSteps step={1} /> : null}
      {priceNotice ? <p className="order-session-note" role="status"><UiIcon name="info" size={16} />Giá một số sản phẩm vừa được cập nhật. Vui lòng kiểm tra lại.</p> : null}
      {!cart.lines.length ? <OrderEmpty /> : <div className="order-layout">
        <section className="order-card" aria-label="Sản phẩm trong giỏ"><div className="order-section-heading"><h2>Sản phẩm đã chọn</h2><span>{cart.lines.length} sản phẩm</span></div>
          <ul className="order-lines order-lines--cart">{cart.lines.map((line) => <li key={line.key} className={line.unavailable ? "is-unavailable" : undefined}>
            <button type="button" className="order-lines__photo" aria-label={`Xem ${getProductDisplayName(line.product)}`} onClick={() => openProduct(line)}><PublicImage media={line.product.cover_media} alt="" className="order-lines__image" /></button>
            <div className="order-lines__copy">
              <small>{lineLabel(line)}{line.variantName ? ` · ${line.variantName}` : ""}</small>
              <h3><button type="button" className="order-lines__name" onClick={() => openProduct(line)}>{getProductDisplayName(line.product)}</button></h3>
              <strong>{formatUnitPrice(line.unitPrice, line.unit)}</strong>
              {line.unavailable ? <p className="order-field-error" role="alert">Sản phẩm vừa hết hàng hoặc ngừng bán. Hãy xóa khỏi giỏ hoặc <button type="button" className="order-text-button" onClick={() => openProduct(line)}>đăng ký đặt trước</button>.</p>
                : <><div className="order-lines__row"><OrderQuantity quantity={line.quantity} label={lineLabel(line)} onChange={(quantity) => cart.updateQuantity(line.key, quantity)} />
                  <strong>{line.unitPrice === null ? "Liên hệ" : formatOrderMoney(line.unitPrice * line.quantity)}</strong></div>
                  <OrderPackHint quantity={line.quantity} packSize={line.packSize} unit={line.unit} onChange={(quantity) => cart.updateQuantity(line.key, quantity)} />
                  <OrderTierNudge basePrice={getLineBasePrice(line)} unitPrice={line.unitPrice} tiers={line.priceTiers} unit={line.unit} quantity={line.quantity} onChange={(quantity) => cart.updateQuantity(line.key, quantity)} /></>}
            </div>
            <button type="button" className="order-lines__remove" aria-label={`Xóa ${lineLabel(line)} khỏi giỏ`} onClick={() => actions?.remove(line)}><UiIcon name="trash" size={18} /></button>
          </li>)}</ul>
        </section>
        <aside className="order-card order-summary"><h2>Tóm tắt giỏ hàng</h2>
          <FreeShippingBar subtotal={estimate.subtotal} freeShippingFrom={freeShippingFrom} />
          <EstimateRows {...estimate} tierSaving={tierSaving} shippingKnown={freeShipping} />
          <CartVouchers />
          <button type="button" className="order-button" disabled={blocked} onClick={() => navigate("/checkout", { animate: false })}>Tiếp tục nhận hàng <UiIcon name="arrowRight" size={20} /></button>
          {blocked ? <p className="order-field-error" role="alert">Xóa sản phẩm không còn bán trước khi tiếp tục.</p> : null}
          <p className="order-session-note"><UiIcon name="info" size={16} />Giỏ hàng được lưu trên thiết bị này. Thông tin người nhận chỉ được lưu khi bạn chọn.</p>
          <OrderHelpLine hotline={hotline} hotlineHref={hotlineHref} />
        </aside>
        <CartSuggestions lines={cart.lines} />
        {/* Điện thoại dùng thanh này, máy tính bảng dùng nút trong Tóm tắt: CSS chỉ hiện một nút. */}
        <div className="order-sticky-bar">
          {blocked ? <p className="order-sticky-bar__blocked">Bỏ sản phẩm hết hàng khỏi giỏ để tiếp tục.</p> : <FreeShippingBar subtotal={estimate.subtotal} freeShippingFrom={freeShippingFrom} compact />}
          <div><small>{estimate.hasUnpricedItems ? "Tạm tính (chưa gồm SP liên hệ giá)" : "Tạm tính"}</small><strong><AnimatedNumber value={estimate.subtotal} format={formatOrderMoney} /></strong></div>
          <button type="button" className="order-button" disabled={blocked} onClick={() => navigate("/checkout", { animate: false })}>Tiếp tục <UiIcon name="arrowRight" size={18} /></button>
        </div>
      </div>}
    </section>
  </AppShell>;
};

/* Checkout --------------------------------------------------------------- */

const STEP2_FIELDS = ["full_name", "phone", "fulfillment_method", "pickup_point_id", "address", "province_code", "province_name", "ward_name", "requested_date", "time_slot", "note"];
const WEEKDAYS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const MAX_DATE_OPTIONS = 31;

export const formatOrderDate = (isoDate: string) => {
  const date = new Date(`${isoDate}T00:00:00Z`);
  return `${WEEKDAYS[date.getUTCDay()]}, ${isoDate.slice(8, 10)}/${isoDate.slice(5, 7)}/${isoDate.slice(0, 4)}`;
};

/** Every selectable date in the P1 window, minus days the pickup point is closed. */
export const getDateOptions = (options: FulfillmentOptionsDto, draft: Pick<CheckoutDraft, "fulfillment_method" | "pickup_point_id">): string[] => {
  const point = draft.fulfillment_method === "PICKUP" ? options.pickup_points.find((item) => item.id === draft.pickup_point_id) : null;
  const dates: string[] = [];
  const cursor = new Date(`${options.date_from}T00:00:00Z`);
  while (dates.length < MAX_DATE_OPTIONS) {
    const iso = cursor.toISOString().slice(0, 10);
    if (iso > options.date_to) break;
    if (!point || isPickupOpenOn(point, iso)) dates.push(iso);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
};

/** Keeps the draft consistent with freshly loaded options. */
export const reconcileDraft = (draft: CheckoutDraft, options: FulfillmentOptionsDto): CheckoutDraft => {
  const enabled = options.methods.filter((method) => method.enabled).map((method) => method.code);
  const fulfillment_method = enabled.includes(draft.fulfillment_method) ? draft.fulfillment_method : enabled[0] ?? draft.fulfillment_method;
  const pickup_point_id = options.pickup_points.some((point) => point.id === draft.pickup_point_id)
    ? draft.pickup_point_id : options.pickup_points.length === 1 ? options.pickup_points[0].id : "";
  const dates = getDateOptions(options, { fulfillment_method, pickup_point_id });
  const requested_date = dates.includes(draft.requested_date) ? draft.requested_date : dates[0] ?? "";
  const time_slot = options.time_slots.some((slot) => slot.code === draft.time_slot) ? draft.time_slot : options.time_slots[0]?.code ?? "";
  return { ...draft, fulfillment_method, pickup_point_id, requested_date, time_slot };
};

type OptionsState = { phase: "loading" } | { phase: "error" } | { phase: "ready"; options: FulfillmentOptionsDto };

const FieldError = ({ id, errors }: { id: string; errors: OrderFieldErrors }) =>
  errors[id]?.length ? <p id={`order-${id}-error`} className="order-field-error" role="alert">{errors[id][0]}</p> : null;

const getLimits = (options: FulfillmentOptionsDto) =>
  options.limits ? { maxItems: options.limits.max_items, maxQuantity: options.limits.max_quantity } : undefined;

/**
 * "Điền nhanh từ Zalo": name from the Zalo profile and phone from a one-time
 * token the backend resolves (P8). Each needs the customer's consent in Zalo.
 * The DEV preview has no Zalo bridge, so it uses a sample profile.
 */
// Tự điền Zalo chỉ thử một lần mỗi lần mở app: khách từ chối thì không hỏi lại.
let zaloAutoTried = false;

const ZaloAutofill = ({ onFill, needsFill, current }: {
  onFill: (values: { full_name?: string; phone?: string }, onlyEmpty: boolean) => void; needsFill: boolean;
  /** Giá trị đang có trong hai ô: dòng "Đã điền…" chỉ còn đúng khi khách chưa sửa lại. */
  current: { full_name: string; phone: string };
}) => {
  const cart = useOrderCart();
  const { api } = useAppContext();
  const [state, setState] = useState<"idle" | "pending" | "done" | "partial" | "failed">("idle");
  const [filled, setFilled] = useState<{ full_name: string; phone: string } | null>(null);
  const available = Boolean(cart && (cart.mockMode || canUseZaloFeatures()));
  const fill = async (onlyEmpty: boolean) => {
    if (!cart) return;
    setState("pending");
    const name = cart.mockMode ? DEV_ZALO_PROFILE.name : await getZaloDisplayName();
    const token = cart.mockMode ? `${DEV_ZALO_PHONE_TOKEN_PREFIX}${Date.now()}` : await getZaloPhoneToken();
    const phoneResponse = token ? await api.resolveZaloPhone(token) : null;
    const phone = phoneResponse && isApiSuccess(phoneResponse) ? phoneResponse.data.phone : null;
    onFill({ ...(name ? { full_name: name } : {}), ...(phone ? { phone } : {}) }, onlyEmpty);
    setFilled(name && phone ? { full_name: name, phone } : null);
    setState(name && phone ? "done" : name || phone ? "partial" : "failed");
  };
  // Mặc định tự điền ngay khi vào bước Nhận hàng (Zalo tự hỏi quyền), khách không phải bấm.
  useEffect(() => {
    if (!available || !needsFill || zaloAutoTried) return;
    zaloAutoTried = true;
    void fill(true);
  }, [available]);
  if (!available) return null;
  if (state === "pending") return <div className="order-zalo-fill is-pending" role="status" aria-live="polite">
    <span className="order-zalo-fill__logo" aria-hidden="true">Zalo</span>
    <span><b>Đang lấy thông tin từ Zalo…</b><small>Họ tên và số điện thoại của bạn</small></span>
    <span className="hn-spinner" aria-hidden="true" />
  </div>;
  if (state === "done") {
    // Khách đã xóa/sửa hai ô thì không khẳng định "Đã điền" nữa (trước đây dòng xanh vẫn hiện cạnh lỗi đỏ).
    const untouched = filled !== null && current.full_name === filled.full_name && current.phone === filled.phone;
    return untouched
      ? <p className="order-zalo-fill__done" role="status"><UiIcon name="checkCircle" size={17} /><span>Đã điền họ tên và số điện thoại từ Zalo.</span></p>
      : <p className="order-zalo-fill__done order-zalo-fill__done--again"><button type="button" className="order-text-button" onClick={() => void fill(false)}>Điền lại họ tên và số điện thoại từ Zalo</button></p>;
  }
  return <div className="order-zalo-fill">
    <button type="button" onClick={() => void fill(false)}>
      <span className="order-zalo-fill__logo" aria-hidden="true">Zalo</span>
      <span><b>Điền nhanh từ Zalo</b><small>Họ tên và số điện thoại Zalo của bạn</small></span>
    </button>
    {state === "partial" ? <p role="status">Chỉ lấy được một phần thông tin. Vui lòng nhập phần còn thiếu.</p> : null}
    {state === "failed" ? <p role="status">Chưa lấy được thông tin từ Zalo. Vui lòng nhập tay.</p> : null}
  </div>;
};

export const OrderCheckoutPage = () => {
  const cart = useOrderCart();
  const { api, config } = useAppContext();
  const { setSelectedItems, rememberSelectedProducts } = useQuoteWorkflow();
  const navigate = useNavigate();
  const [optionsState, setOptionsState] = useState<OptionsState>({ phase: "loading" });
  const [step, setStep] = useState<2 | 3>(2);
  const [errors, setErrors] = useState<OrderFieldErrors>({});
  const [failure, setFailure] = useState<OrderFailureAction | null>(null);
  const [pending, setPending] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  // P6/P7 (proposed): when the province list is unavailable the form falls
  // back to one free-text address line, so ordering never depends on it.
  const [provinces, setProvinces] = useState<LocationDto[] | "loading" | "failed">("loading");
  const [wards, setWards] = useState<LocationDto[]>([]);
  const [wardsLoading, setWardsLoading] = useState(false);
  useEffect(() => {
    let active = true;
    void loadProvinces(() => api.getProvinces()).then((response) => {
      if (active) setProvinces(isApiSuccess(response) && response.data.length ? response.data : "failed");
    });
    return () => { active = false; };
  }, [api]);
  const provinceCode = cart?.draft.province_code ?? "";
  useEffect(() => {
    let active = true;
    setWards([]);
    setWardsLoading(Boolean(provinceCode));
    if (provinceCode) void loadWards(provinceCode, () => api.getWards(provinceCode)).then((response) => {
      if (!active) return;
      setWardsLoading(false);
      if (isApiSuccess(response)) setWards(response.data);
    });
    return () => { active = false; };
  }, [api, provinceCode]);

  const loadOptions = useCallback(async () => {
    setOptionsState({ phase: "loading" });
    const response = await api.getFulfillmentOptions();
    setOptionsState(isApiSuccess(response) ? { phase: "ready", options: response.data } : { phase: "error" });
    return isApiSuccess(response) ? response.data : null;
  }, [api]);
  useEffect(() => { void loadOptions(); }, [loadOptions]);

  const options = optionsState.phase === "ready" ? optionsState.options : null;
  const setDraft = cart?.setDraft;
  const currentDraft = cart?.draft;
  useEffect(() => {
    if (options && currentDraft && setDraft) {
      const next = reconcileDraft(currentDraft, options);
      if (JSON.stringify(next) !== JSON.stringify(currentDraft)) setDraft(next);
    }
  }, [options, currentDraft, setDraft]);

  const dateOptions = useMemo(() => options && currentDraft ? getDateOptions(options, currentDraft) : [], [options, currentDraft]);
  // "Mua ngay" skips the cart screen: re-read prices and stock here too.
  const [priceNotice, setPriceNotice] = useState(false);
  const refreshCart = cart?.refresh;
  useEffect(() => { if (refreshCart) void refreshCart().then((changed) => setPriceNotice(changed.length > 0)); }, [refreshCart]);
  const voucherItems = useMemo(() => (cart?.lines ?? []).map((line) => ({ product_id: line.skuId, quantity: line.quantity })), [cart?.lines]);
  const voucher = useVoucher(currentDraft?.voucher_code ?? "", voucherItems, currentDraft?.fulfillment_method ?? "DELIVERY");

  if (!cart) return <OrderUnavailable />;
  // Lives in the cart context, not this screen: leaving checkout after a
  // timeout must not give the same order a new Idempotency-Key.
  const session = cart.getCheckoutSession();
  const { submission, keys } = session;
  const draft = cart.draft;
  const update = <K extends keyof CheckoutDraft>(field: K, value: CheckoutDraft[K]) => {
    cart.setDraft({ ...draft, [field]: value });
    setErrors((current) => { const next = { ...current }; delete next[field]; return next; });
    setFailure(null);
  };
  const structured = Array.isArray(provinces);
  const toOrderDraft = (): OrderDraft => ({
    province_code: structured ? draft.province_code : null,
    province_name: structured ? draft.province_name : null,
    ward_name: structured ? draft.ward_name : null,
    structured_address: structured,
    lines: toOrderLines(cart.lines),
    full_name: draft.full_name,
    phone: draft.phone,
    fulfillment_method: draft.fulfillment_method,
    pickup_point_id: draft.pickup_point_id || null,
    address: draft.address,
    requested_date: draft.requested_date,
    time_slot: draft.time_slot || null,
    note: draft.note,
    consent: draft.consent,
    voucher_code: voucher.state.phase === "applied" ? voucher.state.quote.code : null,
  });
  const focusFirstError = () => requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());

  const review = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!options) return;
    // Consent is asked on the review step; validate everything else now.
    const result = validateOrderDraft({ ...toOrderDraft(), consent: true }, options, getLimits(options));
    setErrors(result.errors);
    if (!result.valid) { focusFirstError(); return; }
    setStep(3);
    requestAnimationFrame(() => headingRef.current?.focus());
  };

  const handleResult = async (result: ApiEnvelope<PublicOrderAcceptedDto>, payload: PublicOrderInput) => {
    if (result.success) {
      const place = payload.fulfillment_method === "PICKUP"
        ? options?.pickup_points.find((point) => point.id === payload.pickup_point_id)?.name ?? "Nhận tại cửa hàng"
        : payload.address ?? "";
      const receipt: OrderReceipt = {
        order: result.data,
        lines: cart.lines,
        recipient: { full_name: payload.full_name, phone: payload.phone, place, slotLabel: options?.time_slots.find((slot) => slot.code === payload.time_slot)?.label ?? null },
      };
      cart.complete(receipt);
      session.lastAttempt = null;
      navigate(`/orders/${encodeURIComponent(result.data.code)}?placed=1`, { animate: false, replace: true });
      return;
    }
    const action = classifyOrderFailure(result);
    setFailure(action);
    // A voucher that stopped applying is re-checked so the box explains why.
    if (action.fieldErrors.voucher_code) voucher.recheck();
    if (action.kind === "fields") {
      setErrors(action.fieldErrors);
      if (Object.keys(action.fieldErrors).some((field) => STEP2_FIELDS.includes(field))) { setStep(2); focusFirstError(); }
      if (Object.keys(action.fieldErrors).some((field) => field.startsWith("items"))) void cart.refresh();
      session.lastAttempt = null;
    } else if (action.kind === "consent") {
      cart.setDraft({ ...draft, consent: false });
      session.lastAttempt = null;
      await loadOptions();
    } else if (action.kind === "conflict") {
      keys.forget(payload);
      session.lastAttempt = null;
    }
    // network / unknown / rate-limited keep lastAttempt so "Thử lại" reuses the same key.
  };

  const placeOrder = async () => {
    if (!options || pending) return;
    const result = validateOrderDraft(toOrderDraft(), options, getLimits(options));
    if (!result.valid || !result.value) { setErrors(result.errors); return; }
    const attempt = { payload: result.value, key: keys.getKey(result.value) };
    session.lastAttempt = attempt;
    setPending(true); setFailure(null);
    try { await handleResult(await submission.retry(api, attempt.payload, attempt.key), attempt.payload); }
    finally { setPending(false); }
  };

  const retry = async () => {
    const attempt = session.lastAttempt;
    if (!attempt || pending) return;
    setPending(true); setFailure(null);
    try { await handleResult(await submission.retry(api, attempt.payload, attempt.key), attempt.payload); }
    finally { setPending(false); }
  };

  const switchToQuote = () => {
    setSelectedItems(cart.lines.map((line) => ({ product_id: line.product.product_id, variant_id: line.variantId, quantity: line.quantity })));
    rememberSelectedProducts(cart.lines.map((line) => createProductSelectionSnapshot(line.product)));
    navigate("/quote", { animate: false });
  };

  const hotline = getPublicHotline(config);
  const { hotlineHref } = getContactTargets(config);
  const appliedQuote = voucher.state.phase === "applied" ? voucher.state.quote : null;
  const estimate = options ? estimateOrderTotals(toOrderLines(cart.lines), draft.fulfillment_method, options, appliedQuote) : null;
  const tierSaving = cart.lines.reduce((sum, line) => sum + getLineTierSaving(line), 0);
  const voucherBlocking = Boolean(draft.voucher_code) && voucher.state.phase !== "applied";
  const unavailableLines = cart.lines.filter((line) => line.unavailable);
  const pickupPoint = options?.pickup_points.find((point) => point.id === draft.pickup_point_id) ?? null;
  const invalid = (field: string) => Boolean(errors[field]?.length);
  const describedBy = (field: string) => invalid(field) ? `order-${field}-error` : undefined;

  return <AppShell route={route}>
    <section className="order-screen order-screen--checkout" aria-labelledby="order-checkout-title">
      <button type="button" className="order-back" disabled={pending} onClick={() => step === 3 ? setStep(2) : navigate("/cart", { animate: false })}><UiIcon name="arrowLeft" size={19} />{step === 3 ? "Sửa thông tin nhận hàng" : "Quay lại giỏ hàng"}</button>
      <header className="order-heading"><span>ĐẶT HÀNG</span><h1 id="order-checkout-title" ref={headingRef} tabIndex={-1}>{step === 2 ? "Thông tin nhận hàng" : "Kiểm tra đơn hàng"}</h1><p>{step === 2 ? "Nhập người nhận, cách nhận và thời gian nhận hàng." : "Kiểm tra lại trước khi đặt hàng."}</p></header>
      <OrderSteps step={step} />
      {priceNotice ? <p className="order-session-note" role="status"><UiIcon name="info" size={16} />Giá một số sản phẩm vừa được cập nhật. Vui lòng kiểm tra lại tổng tiền.</p> : null}
      {unavailableLines.length ? <div className="order-failure" role="alert"><p className="order-field-error">{unavailableLines.map(lineLabel).join(", ")} vừa hết hàng hoặc ngừng bán. Xóa khỏi giỏ trước khi đặt hàng.</p><button type="button" className="order-text-button" onClick={() => navigate("/cart", { animate: false })}>Mở giỏ hàng</button></div> : null}
      {!cart.lines.length ? <OrderEmpty />
        : optionsState.phase === "loading" ? <RowSkeleton rows={2} label="Đang tải cách nhận hàng" />
        : !options ? <section className="order-card" role="alert"><h2>Chưa tải được cách nhận hàng</h2><p>Vui lòng kiểm tra kết nối và thử lại.</p><button type="button" className="order-button" onClick={() => void loadOptions()}>Thử lại</button></section>
        : <div className="order-layout">
        {step === 2 ? <form ref={formRef} className="order-card order-shipping-form" onSubmit={review} noValidate aria-label="Thông tin người nhận">
          <h2>Người nhận</h2>
          {cart.savedRecipient && draft.full_name === cart.savedRecipient.full_name && draft.phone === cart.savedRecipient.phone
            ? <p className="order-saved-recipient" role="status"><UiIcon name="checkCircle" size={17} /><span>Đã điền thông tin bạn lưu lần trước.</span><button type="button" className="order-text-button" onClick={() => { cart.forgetRecipient(); setErrors({}); }}>Xóa thông tin đã lưu</button></p>
            : <ZaloAutofill needsFill={!draft.full_name.trim() || !draft.phone.trim()} current={{ full_name: draft.full_name, phone: draft.phone }} onFill={(values, onlyEmpty) => {
              cart.setDraft((current) => ({
                ...current,
                ...(values.full_name && (!onlyEmpty || !current.full_name.trim()) ? { full_name: values.full_name } : {}),
                ...(values.phone && (!onlyEmpty || !current.phone.trim()) ? { phone: values.phone } : {}),
              }));
              setErrors((current) => { const next = { ...current }; if (values.full_name) delete next.full_name; if (values.phone) delete next.phone; return next; });
            }} />}
          <label htmlFor="order-full_name">Họ và tên <span aria-hidden="true">*</span></label>
          <input id="order-full_name" name="full_name" autoComplete="name" placeholder="Nhập họ và tên người nhận" maxLength={100} value={draft.full_name} required aria-invalid={invalid("full_name")} aria-describedby={describedBy("full_name")} onChange={(event) => update("full_name", event.target.value)} />
          <FieldError id="full_name" errors={errors} />
          <label htmlFor="order-phone">Số điện thoại <span aria-hidden="true">*</span></label>
          <input id="order-phone" name="phone" type="tel" autoComplete="tel" inputMode="tel" placeholder="Ví dụ 0912345678" maxLength={20} value={draft.phone} required aria-invalid={invalid("phone")} aria-describedby={describedBy("phone")} onChange={(event) => update("phone", event.target.value)} />
          <FieldError id="phone" errors={errors} />

          <fieldset className="order-delivery" aria-invalid={invalid("fulfillment_method")}><legend>Cách nhận hàng</legend>
            {options.methods.filter((method) => method.enabled).map((method) => <label key={method.code}>
              <input type="radio" name="fulfillment_method" value={method.code} checked={draft.fulfillment_method === method.code} onChange={() => update("fulfillment_method", method.code)} />
              <span>{method.code === "DELIVERY"
                ? <><b>Giao đến địa chỉ</b><small>{options.free_shipping_from !== null ? `Phí ${formatOrderMoney(options.shipping_fee)} · miễn phí từ ${formatOrderMoney(options.free_shipping_from)}` : `Phí ${formatOrderMoney(options.shipping_fee)}`}</small></>
                : <><b>Nhận tại cửa hàng</b><small>Miễn phí</small></>}</span>
            </label>)}
          </fieldset>
          <FieldError id="fulfillment_method" errors={errors} />

          {draft.fulfillment_method === "DELIVERY" ? <>
            {provinces === "loading" ? <p className="order-muted-note" role="status">Đang tải danh sách tỉnh/thành…</p> : null}
            {structured ? <>
              <label htmlFor="order-province_code">Tỉnh/Thành phố <span aria-hidden="true">*</span></label>
              <LocationPicker id="order-province_code" label="Chọn tỉnh/thành phố" placeholder="Chọn tỉnh/thành phố" items={provinces} value={draft.province_name}
                invalid={invalid("province_code")} describedBy={describedBy("province_code")} onSelect={(province) => {
                  cart.setDraft({ ...draft, province_code: province.code, province_name: province.name, ward_name: draft.province_code === province.code ? draft.ward_name : "" });
                  setErrors((current) => { const next = { ...current }; delete next.province_code; delete next.ward_name; return next; });
                  setFailure(null);
                }} />
              <FieldError id="province_code" errors={errors} />
              <label htmlFor="order-ward_name">Phường/Xã <span aria-hidden="true">*</span></label>
              {wards.length
                ? <LocationPicker id="order-ward_name" label="Chọn phường/xã" placeholder="Chọn phường/xã" items={wards} value={draft.ward_name}
                  invalid={invalid("ward_name")} describedBy={describedBy("ward_name")} onSelect={(ward) => update("ward_name", ward.name)} />
                : <input id="order-ward_name" name="ward_name" autoComplete="address-level2" maxLength={100} disabled={!draft.province_code} placeholder={!draft.province_code ? "Chọn tỉnh/thành phố trước" : wardsLoading ? "Đang tải phường/xã…" : "Nhập tên phường/xã"} value={draft.ward_name} aria-invalid={invalid("ward_name")} aria-describedby={describedBy("ward_name")} onChange={(event) => update("ward_name", event.target.value)} />}
              <FieldError id="ward_name" errors={errors} />
              <label htmlFor="order-address">Số nhà, tên đường <span aria-hidden="true">*</span></label>
              <input id="order-address" name="address" autoComplete="address-line1" placeholder="Ví dụ 12 Lê Lợi" maxLength={300} value={draft.address} aria-invalid={invalid("address")} aria-describedby={describedBy("address")} onChange={(event) => update("address", event.target.value)} />
              <FieldError id="address" errors={errors} />
            </> : provinces === "failed" ? <>
              <label htmlFor="order-address">Địa chỉ nhận hàng <span aria-hidden="true">*</span></label>
              <textarea id="order-address" name="address" autoComplete="street-address" rows={3} placeholder="Số nhà, đường, phường/xã, tỉnh/thành phố" maxLength={500} value={draft.address} required aria-invalid={invalid("address")} aria-describedby={describedBy("address")} onChange={(event) => update("address", event.target.value)} />
              <FieldError id="address" errors={errors} />
            </> : null}
          </> : <fieldset className="order-delivery" aria-invalid={invalid("pickup_point_id")}><legend>Điểm nhận hàng</legend>
            {options.pickup_points.map((point) => <label key={point.id}>
              <input type="radio" name="pickup_point_id" value={point.id} checked={draft.pickup_point_id === point.id} onChange={() => update("pickup_point_id", point.id)} />
              <span><b>{point.name}</b><small>{point.address}{point.open_time && point.close_time ? ` · ${point.open_time}–${point.close_time}` : ""}</small></span>
            </label>)}
          </fieldset>}
          {draft.fulfillment_method === "PICKUP" ? <FieldError id="pickup_point_id" errors={errors} /> : null}

          <label htmlFor="order-requested_date">Ngày nhận hàng <span aria-hidden="true">*</span></label>
          <select id="order-requested_date" name="requested_date" value={draft.requested_date} aria-invalid={invalid("requested_date")} aria-describedby={describedBy("requested_date")} onChange={(event) => update("requested_date", event.target.value)}>
            {dateOptions.length ? dateOptions.map((date) => <option key={date} value={date}>{formatOrderDate(date)}</option>) : <option value="">Không có ngày phù hợp</option>}
          </select>
          <FieldError id="requested_date" errors={errors} />
          {options.time_slots.length ? <>
            <label htmlFor="order-time_slot">Khung giờ <span aria-hidden="true">*</span></label>
            <select id="order-time_slot" name="time_slot" value={draft.time_slot} aria-invalid={invalid("time_slot")} aria-describedby={describedBy("time_slot")} onChange={(event) => update("time_slot", event.target.value)}>
              {options.time_slots.map((slot) => <option key={slot.code} value={slot.code}>{formatTimeRange(slot.label)}</option>)}
            </select>
            <FieldError id="time_slot" errors={errors} />
          </> : null}

          <label htmlFor="order-note">Ghi chú <small>(không bắt buộc)</small></label>
          <textarea id="order-note" name="note" rows={3} maxLength={1000} placeholder="Lưu ý cho đơn hàng" value={draft.note} aria-invalid={invalid("note")} onChange={(event) => update("note", event.target.value)} />
          <FieldError id="note" errors={errors} />
          <label className="order-remember"><input type="checkbox" checked={cart.rememberRecipient} onChange={(event) => cart.setRememberRecipient(event.target.checked)} /><span><b>Lưu thông tin nhận hàng cho lần đặt sau</b><small>Chỉ lưu trên thiết bị này. Bạn có thể xóa bất cứ lúc nào.</small></span></label>
          {options.checkout_note ? <p className="order-session-note"><UiIcon name="info" size={16} />{options.checkout_note}</p> : null}
          <section className="order-payment"><UiIcon name="info" size={20} /><div><strong>{draft.fulfillment_method === "DELIVERY" ? "Thanh toán khi nhận hàng" : "Thanh toán tại cửa hàng"}</strong><p>Chưa hỗ trợ thanh toán trực tuyến.</p></div></section>
          <button className="order-button" type="submit">Kiểm tra đơn hàng <UiIcon name="arrowRight" size={20} /></button>
        </form> : <section className="order-review">
          <article className="order-card"><div className="order-section-heading"><h2>Thông tin nhận hàng</h2><button type="button" className="order-text-button" disabled={pending} onClick={() => setStep(2)}>Chỉnh sửa</button></div>
            <dl className="order-shipping-details">
              <div><dt>Người nhận</dt><dd>{draft.full_name}</dd></div>
              <div><dt>Số điện thoại</dt><dd>{draft.phone}</dd></div>
              <div><dt>Hình thức</dt><dd>{draft.fulfillment_method === "DELIVERY" ? "Giao đến địa chỉ" : "Nhận tại cửa hàng"}</dd></div>
              <div><dt>{draft.fulfillment_method === "DELIVERY" ? "Địa chỉ" : "Điểm nhận"}</dt><dd>{draft.fulfillment_method === "DELIVERY" ? (structured ? [draft.address, draft.ward_name, draft.province_name].map((part) => part.trim()).filter(Boolean).join(", ") : draft.address) : <>{pickupPoint?.name}{pickupPoint?.address ? <><br />{pickupPoint.address}</> : null}</>}</dd></div>
              <div><dt>Thời gian</dt><dd>{formatOrderDate(draft.requested_date)}{draft.time_slot ? ` · ${formatTimeRange(options.time_slots.find((slot) => slot.code === draft.time_slot)?.label)}` : ""}</dd></div>
              {draft.note ? <div><dt>Ghi chú</dt><dd>{draft.note}</dd></div> : null}
            </dl>
          </article>
          <article className="order-card"><div className="order-section-heading"><h2>Sản phẩm</h2><button type="button" className="order-text-button" disabled={pending} onClick={() => navigate("/cart", { animate: false })}>Sửa giỏ hàng</button></div><ReviewLines lines={cart.lines} /></article>
        </section>}
        <aside className="order-card order-summary"><h2>Tóm tắt đơn hàng</h2>
          {estimate && options && draft.fulfillment_method === "DELIVERY" ? <FreeShippingBar subtotal={estimate.subtotal} freeShippingFrom={options.free_shipping_from} /> : null}
          <VoucherBox state={voucher.state} disabled={pending} onApply={(code) => { if (code === draft.voucher_code) voucher.recheck(); else cart.setDraft((current) => ({ ...current, voucher_code: code })); setFailure(null); }} onRemove={() => { cart.setDraft((current) => ({ ...current, voucher_code: "" })); setFailure(null); }} />
          {estimate ? <EstimateRows {...estimate} tierSaving={tierSaving} voucherCode={appliedQuote?.code ?? null} shippingDiscount={appliedQuote?.shipping_discount ?? 0} shippingKnown /> : null}
          {step === 3 ? <>
            <label className="order-acknowledge"><input type="checkbox" checked={draft.consent} disabled={pending} aria-invalid={invalid("consent")} onChange={(event) => update("consent", event.target.checked)} /><span>Tôi đồng ý để Hoa Nam dùng họ tên, số điện thoại và địa chỉ để xử lý và giao đơn hàng này{config?.privacy_policy_url ? <> (<a href={config.privacy_policy_url} target="_blank" rel="noopener noreferrer">chính sách dữ liệu</a>)</> : null}.</span></label>
            <FieldError id="consent" errors={errors} />
            {voucherBlocking ? <p className="order-field-error">{voucher.state.phase === "checking" ? "Đang kiểm tra mã giảm giá…" : "Bỏ mã giảm giá chưa hợp lệ hoặc chọn mã khác trước khi đặt hàng."}</p> : null}
            <button type="button" className="order-button" disabled={!draft.consent || pending || voucherBlocking || unavailableLines.length > 0} aria-busy={pending} aria-describedby={draft.consent ? undefined : "order-consent-hint"} onClick={() => void placeOrder()}>{pending ? "Đang gửi đơn…" : <>Đặt hàng <UiIcon name="check" size={20} /></>}</button>
            {draft.consent ? null : <p id="order-consent-hint" className="order-consent-hint">Tích ô đồng ý ở trên để đặt hàng.</p>}
          </> : <p className="order-session-note"><UiIcon name="info" size={16} />Bạn còn một bước kiểm tra trước khi đặt hàng.</p>}
          {failure ? <div className="order-failure" role="alert">
            <p className="order-field-error">{failure.message}{failure.retryAfterSeconds ? ` (khoảng ${failure.retryAfterSeconds} giây)` : ""}</p>
            {(failure.kind === "network" || failure.kind === "unknown" || failure.kind === "rate-limited") && session.lastAttempt ? <button type="button" className="order-button" disabled={pending} onClick={() => void retry()}>Thử lại</button> : null}
            {failure.kind === "disabled" ? <button type="button" className="order-button" onClick={switchToQuote}>Gửi yêu cầu tư vấn</button> : null}
            {failure.kind === "fields" && Object.keys(failure.fieldErrors).some((field) => field.startsWith("items")) ? <button type="button" className="order-text-button" onClick={() => navigate("/cart", { animate: false })}>Kiểm tra giỏ hàng</button> : null}
            {hotline && hotlineHref ? <a className="order-text-button" href={hotlineHref} onClick={(event) => { event.preventDefault(); openDeviceDialer(hotline.tel, hotlineHref); }}><UiIcon name="phone" size={16} />Gọi hotline {hotline.display}</a> : null}
          </div> : null}
          {/* The floating support button is hidden here (it covered the totals), so offer help inline. */}
          {!failure ? <OrderHelpLine hotline={hotline} hotlineHref={hotlineHref} /> : null}
        </aside>
      </div>}
    </section>
  </AppShell>;
};

const ReviewLines = ({ lines }: { lines: CartLine[] }) => <ul className="order-review-lines">{lines.map((line) => <li key={line.key}><PublicImage media={line.product.cover_media} alt={line.product.name} /><span><b>{lineLabel(line)}</b><span>{getProductDisplayName(line.product)}</span>{line.variantName ? <small>{line.variantName}</small> : null}<small>{formatUnitPrice(line.unitPrice, line.unit)} × {line.quantity} {line.unit.toLocaleLowerCase("vi")}</small>{formatPackConversion(line.quantity, line.packSize, line.unit) ? <small className="order-pack-hint">Quy đổi: {formatPackConversion(line.quantity, line.packSize, line.unit)}</small> : null}</span><strong>{line.unitPrice === null ? "Liên hệ" : formatOrderMoney(line.unitPrice * line.quantity)}</strong></li>)}</ul>;
