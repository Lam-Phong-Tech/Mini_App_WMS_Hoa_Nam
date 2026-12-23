import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useBack, useNavigate } from "@/motion/nav";
import { smoothScrollTo } from "@/motion/smooth-scroll";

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
import { openDeviceDialer } from "@/services/phone-dialer";
import { loadProvinces, loadWards } from "@/services/address-kit";
import { LocationPicker } from "@/components/location-picker";
import { getVietnamesePhoneValidationError } from "@/services/quote-service";
import { useVoucher, VoucherRow } from "@/components/voucher-sheet";
import { ZaloAutofill } from "@/components/zalo-autofill";
import { FoundationRoute } from "@/routes";
import { useAppContext } from "@/state/app-context";
import { CheckoutDraft, OrderReceipt, useOrderCart } from "@/state/order-context";
import { useQuoteWorkflow } from "@/state/quote-workflow-context";
import { ApiEnvelope, FulfillmentMethodCode, FulfillmentOptionsDto, isApiSuccess, LocationDto, PublicOrderAcceptedDto, PublicOrderInput } from "@/types/public-api";
import { AnimatedNumber } from "@/motion/animated-number";

const route: FoundationRoute = { key: "orders", path: "/cart", title: "Đặt hàng", eyebrow: "ĐẶT HÀNG" };
const lineLabel = (line: CartLine) => line.product.primary_code ?? line.product.model ?? line.product.name;

const STEP_LABELS = ["Giỏ hàng", "Nhận hàng", "Kiểm tra đơn"];
/** Thanh tiến độ ba nấc trên nền tối, dưới tiêu đề. */
const OrderSteps = ({ step }: { step: number }) => <ol className="stage-steps" aria-label="Các bước đặt hàng">{STEP_LABELS.map((label, index) => <li key={label} className={index + 1 <= step ? "is-current" : ""} aria-current={index + 1 === step ? "step" : undefined}><span className="sr-only">{label}</span></li>)}</ol>;

const OrderUnavailable = () => {
  const navigate = useNavigate();
  return <AppShell route={route} title="Giỏ hàng" titleId="order-unavailable-title" onBack={() => navigate("/home", { animate: false })}><section className="order-screen" aria-labelledby="order-unavailable-title">
    <section className="order-empty order-empty--unavailable hn-empty">
      <span className="hn-empty__icon"><UiIcon name="shoppingCart" size={34} /></span>
      <h2>Đặt hàng trực tuyến chưa mở</h2>
      <p>Bạn vẫn có thể gửi yêu cầu tư vấn để Hoa Nam liên hệ báo giá và hỗ trợ đặt hàng.</p>
      <button type="button" className="order-button" onClick={() => navigate("/quote?source=contact", { animate: false })}>Gửi yêu cầu tư vấn</button>
      <button type="button" className="order-empty__link" onClick={() => navigate("/products", { animate: false })}>Xem sản phẩm</button>
    </section>
  </section></AppShell>;
};

const OrderEmpty = () => {
  const navigate = useNavigate();
  return <section className="order-empty hn-empty"><span className="hn-empty__icon"><UiIcon name="shoppingCart" size={34} /></span><h2>Giỏ hàng đang trống</h2><p>Chọn sản phẩm và số lượng để đặt hàng.</p><button type="button" className="order-button" onClick={() => navigate("/products", { animate: false })}>Khám phá sản phẩm</button>
    <button type="button" className="order-button order-button--secondary" onClick={() => navigate("/orders", { animate: false })}><UiIcon name="truck" size={19} />Đơn hàng của tôi</button></section>;
};

const EstimateRows = ({ subtotal, discount = 0, shippingFee, total, hasUnpricedItems, shippingKnown, tierSaving = 0, voucherCode = null, shippingDiscount = 0 }: { subtotal: number; discount?: number; shippingFee: number; total: number; hasUnpricedItems: boolean; shippingKnown: boolean; tierSaving?: number; voucherCode?: string | null; shippingDiscount?: number }) =>
  <div className="order-totals">
    <dl>
    <div><dt>Tạm tính</dt><dd><AnimatedNumber value={subtotal} format={formatOrderMoney} /></dd></div>
    {tierSaving > 0 ? <div className="order-totals__saving"><dt>Đã gồm giá sỉ</dt><dd>tiết kiệm {formatOrderMoney(tierSaving)}</dd></div> : null}
    {discount > 0 ? <div className="order-totals__discount"><dt>Mã giảm giá{voucherCode ? ` (${voucherCode})` : ""}</dt><dd>−{formatOrderMoney(discount)}</dd></div> : null}
    <div><dt>Phí giao hàng</dt><dd>{shippingKnown ? shippingFee ? formatOrderMoney(shippingFee) : shippingDiscount > 0 ? <span className="order-totals__free">Miễn phí <small>({voucherCode})</small></span> : "Miễn phí" : "Chọn ở bước sau"}</dd></div>
    <div className="order-totals__total"><dt>Tổng</dt><dd><AnimatedNumber value={total} format={formatOrderMoney} /></dd></div>
    </dl>
    <p>{hasUnpricedItems ? "Có sản phẩm chưa công bố giá: Hoa Nam sẽ báo giá khi xác nhận đơn. " : ""}Số tiền chính xác được Hoa Nam xác nhận khi tạo đơn. Thanh toán khi nhận hàng.</p>
  </div>;

/* Cart ------------------------------------------------------------------- */

/** Dòng hỗ trợ thay nút hỗ trợ nổi ở giỏ và thanh toán (nút nổi che giá và nút xóa). */
const OrderHelpLine = ({ hotline, hotlineHref }: { hotline: ReturnType<typeof getPublicHotline>; hotlineHref: ReturnType<typeof getContactTargets>["hotlineHref"] }) => {
  const navigate = useNavigate();
  return <p className="order-help-line"><UiIcon name="headset" size={16} />Cần hỗ trợ khi đặt hàng? {hotline && hotlineHref
    ? <a href={hotlineHref} onClick={(event) => { event.preventDefault(); openDeviceDialer(hotline.tel, hotlineHref); }}>Gọi {hotline.display}</a>
    : <button type="button" onClick={() => navigate("/contact", { animate: false })}>Liên hệ Hoa Nam</button>}</p>;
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
  // Phí giao và mức miễn phí (P1) để tổng ở giỏ khớp với bước sau; màn nhận hàng tự đọc lại.
  const [options, setOptions] = useState<FulfillmentOptionsDto | null>(null);
  useEffect(() => {
    let active = true;
    void api.getFulfillmentOptions().then((response) => {
      if (active && isApiSuccess(response)) setOptions(response.data);
    });
    return () => { active = false; };
  }, [api]);
  const refresh = cart?.refresh;
  // Prices and stock can change while a cart waits on the device.
  useEffect(() => { if (refresh) void refresh().then((changed) => setPriceNotice(changed.length > 0)); }, [refresh]);
  const goBack = useBack("/products");
  const draft = cart?.draft;
  const deliveryOpen = Boolean(options?.methods.some((method) => method.code === "DELIVERY" && method.enabled));
  const method: FulfillmentMethodCode = options && draft ? reconcileDraft(draft, options).fulfillment_method : draft?.fulfillment_method ?? "DELIVERY";
  const voucherItems = useMemo(() => (cart?.lines ?? []).filter((line) => !line.unavailable).map((line) => ({ product_id: line.skuId, quantity: line.quantity })), [cart?.lines]);
  const voucherCode = draft?.voucher_code ?? "";
  const voucher = useVoucher(voucherCode, voucherItems, method);
  if (!cart) return <OrderUnavailable />;
  const hotline = getPublicHotline(config);
  const { hotlineHref } = getContactTargets(config);
  const blocked = cart.lines.some((line) => line.unavailable);
  const openProduct = (line: CartLine) => navigate(`/products/${encodeURIComponent(line.product.slug)}`, { animate: false });
  const quote = voucher.state.phase === "applied" ? voucher.state.quote : null;
  const estimate = estimateOrderTotals(toOrderLines(cart.lines.filter((line) => !line.unavailable)), options ? method : "PICKUP", options ?? { shipping_fee: 0, free_shipping_from: null }, quote);
  const tierSaving = cart.lines.filter((line) => !line.unavailable).reduce((sum, line) => sum + getLineTierSaving(line), 0);
  const freeShippingFrom = deliveryOpen && method === "DELIVERY" ? options?.free_shipping_from ?? null : null;
  const next = () => navigate("/checkout", { animate: false });
  if (!cart.lines.length) return <AppShell route={route} title="Giỏ hàng" titleId="order-cart-title">
    <section className="order-screen order-screen--cart" aria-labelledby="order-cart-title"><OrderEmpty /></section>
  </AppShell>;
  return <AppShell route={route} title="Giỏ hàng" titleId="order-cart-title" headExtra={<OrderSteps step={1} />} onBack={goBack} showNavigation={false}>
    <section className="order-screen order-screen--cart" aria-labelledby="order-cart-title">
      {priceNotice ? <p className="order-session-note" role="status"><UiIcon name="info" size={16} />Giá một số sản phẩm vừa được cập nhật. Vui lòng kiểm tra lại.</p> : null}
      <div className="order-layout">
        <section className="order-card" aria-label="Sản phẩm trong giỏ">
          <ul className="order-lines order-lines--cart">{cart.lines.map((line) => <li key={line.key} className={line.unavailable ? "is-unavailable" : undefined}>
            <button type="button" className="order-lines__photo" aria-label={`Xem ${getProductDisplayName(line.product)}`} onClick={() => openProduct(line)}><PublicImage media={line.product.cover_media} alt="" className="order-lines__image" /></button>
            <div className="order-lines__copy">
              <h3><button type="button" className="order-lines__name" onClick={() => openProduct(line)}>{getProductDisplayName(line.product)}</button></h3>
              <small>{lineLabel(line)}{line.variantName ? ` · ${line.variantName}` : ""}</small>
              <strong className="order-lines__price">{line.unitPrice === null ? "Liên hệ báo giá" : formatOrderMoney(line.unitPrice * line.quantity)}</strong>
              {line.unitPrice !== null && line.quantity > 1 ? <small>{formatUnitPrice(line.unitPrice, line.unit)}</small> : null}
              {line.unavailable ? <p className="order-field-error" role="alert">Sản phẩm vừa hết hàng hoặc ngừng bán. Hãy xóa khỏi giỏ hoặc <button type="button" className="order-text-button" onClick={() => openProduct(line)}>đăng ký đặt trước</button>.</p>
                : <><div className="order-lines__row"><OrderQuantity quantity={line.quantity} label={lineLabel(line)} onChange={(quantity) => cart.updateQuantity(line.key, quantity)} /></div>
                  <OrderPackHint quantity={line.quantity} packSize={line.packSize} unit={line.unit} onChange={(quantity) => cart.updateQuantity(line.key, quantity)} />
                  <OrderTierNudge basePrice={getLineBasePrice(line)} unitPrice={line.unitPrice} tiers={line.priceTiers} unit={line.unit} quantity={line.quantity} onChange={(quantity) => cart.updateQuantity(line.key, quantity)} /></>}
            </div>
            <button type="button" className="order-lines__remove" aria-label={`Xóa ${lineLabel(line)} khỏi giỏ`} onClick={() => actions?.remove(line)}><UiIcon name="trash" size={20} /></button>
          </li>)}</ul>
        </section>
        <aside className="order-card order-summary" aria-label="Tóm tắt giỏ hàng">
          <VoucherRow state={voucher.state} code={voucherCode} items={voucherItems} method={method} onChange={(code) => cart.setDraft((current) => ({ ...current, voucher_code: code }))} />
          <FreeShippingBar subtotal={estimate.subtotal} freeShippingFrom={freeShippingFrom} />
          <EstimateRows {...estimate} tierSaving={tierSaving} voucherCode={quote?.code ?? null} shippingDiscount={quote?.shipping_discount ?? 0} shippingKnown={options !== null} />
          <button type="button" className="order-button" disabled={blocked} onClick={next}>Tiếp tục</button>
          {blocked ? <p className="order-field-error" role="alert">Xóa sản phẩm không còn bán trước khi tiếp tục.</p> : null}
          <OrderHelpLine hotline={hotline} hotlineHref={hotlineHref} />
        </aside>
        <CartSuggestions lines={cart.lines} />
        {/* Điện thoại dùng thanh này, máy tính bảng dùng nút trong Tóm tắt: CSS chỉ hiện một nút. */}
        <div className="order-sticky-bar">
          {blocked ? <p className="order-sticky-bar__blocked">Bỏ sản phẩm hết hàng khỏi giỏ để tiếp tục.</p> : null}
          <div><small>{estimate.hasUnpricedItems ? "Tổng (chưa gồm món báo giá)" : "Tổng"}</small><strong><AnimatedNumber value={estimate.total} format={formatOrderMoney} /></strong></div>
          <button type="button" className="order-button" disabled={blocked} onClick={next}>Tiếp tục</button>
        </div>
      </div>
    </section>
  </AppShell>;
};

/* Checkout --------------------------------------------------------------- */

const STEP2_FIELDS = ["full_name", "phone", "fulfillment_method", "pickup_point_id", "address", "province_code", "province_name", "ward_name", "requested_date", "time_slot", "note"];
/** Ba nơi khách hay đặt nhất, đưa lên đầu tấm chọn tỉnh. Mã theo danh mục hành chính. */
const POPULAR_PROVINCES = ["Hồ Chí Minh", "Hà Nội", "Đà Nẵng"];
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

const shortDate = (iso: string) => { const date = new Date(`${iso}T00:00:00Z`); return `${WEEKDAYS[date.getUTCDay()]}, ${iso.slice(8, 10)}/${iso.slice(5, 7)}`; };

/** Hàng chip chọn một: ngày nhận, khung giờ. Vuốt ngang khi không đủ chỗ. */
const ChipChoice = ({ name, legend, value, options, invalid, describedBy, onChange }: {
  name: string; legend: string; value: string; options: { value: string; label: string }[]; invalid: boolean; describedBy?: string; onChange: (value: string) => void;
}) => <fieldset className="chip-choice" id={`order-${name}`} aria-invalid={invalid || undefined} aria-describedby={describedBy}>
  <legend>{legend}</legend>
  <div>{options.map((option) => <label key={option.value}><input type="radio" name={name} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} /><span>{option.label}</span></label>)}</div>
</fieldset>;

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
  const [editRecipient, setEditRecipient] = useState(false);
  const goBack = useBack("/cart");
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
    if (!result.valid) {
      if (result.errors.full_name || result.errors.phone) setEditRecipient(true);
      focusFirstError();
      return;
    }
    setStep(3);
    requestAnimationFrame(() => { headingRef.current?.focus({ preventScroll: true }); smoothScrollTo(0); });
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
      if (Object.keys(action.fieldErrors).some((field) => STEP2_FIELDS.includes(field))) { setStep(2); setEditRecipient(Boolean(action.fieldErrors.full_name || action.fieldErrors.phone)); focusFirstError(); }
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

  // Đã có tên và số hợp lệ thì gọn thành một thẻ, bấm "Sửa" mới mở hai ô nhập.
  const recipientReady = !editRecipient && !invalid("full_name") && !invalid("phone") && draft.full_name.trim().length >= 2 && !getVietnamesePhoneValidationError(draft.phone);
  const savedRecipient = cart.savedRecipient && draft.full_name === cart.savedRecipient.full_name && draft.phone === cart.savedRecipient.phone;
  const deliveryFree = Boolean(options && estimate && options.free_shipping_from !== null && estimate.subtotal >= options.free_shipping_from);
  const place = draft.fulfillment_method === "DELIVERY"
    ? structured ? [draft.address, draft.ward_name, draft.province_name].map((part) => part.trim()).filter(Boolean).join(", ") : draft.address
    : [pickupPoint?.name, pickupPoint?.address].filter(Boolean).join(", ");
  const when = `${formatOrderDate(draft.requested_date)}${draft.time_slot ? `, ${formatTimeRange(options?.time_slots.find((slot) => slot.code === draft.time_slot)?.label)}` : ""}`;
  const orderLocked = !draft.consent || pending || voucherBlocking || unavailableLines.length > 0;
  const pressPlaceOrder = () => {
    if (pending) return;
    if (!draft.consent) {
      setErrors((current) => ({ ...current, consent: ["Tích ô đồng ý để đặt hàng."] }));
      const box = document.querySelector<HTMLElement>(".order-acknowledge");
      box?.scrollIntoView({ block: "center", behavior: "smooth" });
      box?.querySelector("input")?.focus({ preventScroll: true });
      return;
    }
    if (!orderLocked) void placeOrder();
  };
  const placeButton = <button type="button" className="order-button" aria-disabled={orderLocked} aria-busy={pending} onClick={pressPlaceOrder}>{pending ? "Đang gửi đơn…" : "Đặt hàng"}</button>;
  const ready = cart.lines.length > 0 && options !== null;

  return <AppShell route={route} title={step === 2 ? "Nhận hàng" : "Kiểm tra đơn"} titleId="order-checkout-title" titleRef={headingRef} headExtra={<OrderSteps step={step} />}
    onBack={() => { if (pending) return; if (step === 3) { setStep(2); smoothScrollTo(0); } else goBack(); }} showNavigation={false}>
    <section className={`order-screen order-screen--checkout order-screen--step${step}`} aria-labelledby="order-checkout-title">
      {priceNotice ? <p className="order-session-note" role="status"><UiIcon name="info" size={16} />Giá một số sản phẩm vừa được cập nhật. Vui lòng kiểm tra lại tổng tiền.</p> : null}
      {unavailableLines.length ? <div className="order-failure" role="alert"><p className="order-field-error">{unavailableLines.map(lineLabel).join(", ")} vừa hết hàng hoặc ngừng bán. Xóa khỏi giỏ trước khi đặt hàng.</p><button type="button" className="order-text-button" onClick={() => navigate("/cart", { animate: false })}>Mở giỏ hàng</button></div> : null}
      {!cart.lines.length ? <OrderEmpty />
        : optionsState.phase === "loading" ? <RowSkeleton rows={2} label="Đang tải cách nhận hàng" />
        : !options ? <section className="order-card" role="alert"><h2>Chưa tải được cách nhận hàng</h2><p>Vui lòng kiểm tra kết nối và thử lại.</p><button type="button" className="order-button" onClick={() => void loadOptions()}>Thử lại</button></section>
        : <div className="order-layout">
        {step === 2 ? <form ref={formRef} id="order-shipping-form" className="order-card order-shipping-form" onSubmit={review} noValidate aria-label="Thông tin nhận hàng">
          <fieldset className="method-switch" aria-invalid={invalid("fulfillment_method")}><legend className="sr-only">Cách nhận hàng</legend>
            {options.methods.filter((method) => method.enabled).map((method) => <label key={method.code}>
              <input type="radio" name="fulfillment_method" value={method.code} checked={draft.fulfillment_method === method.code} onChange={() => update("fulfillment_method", method.code)} />
              <span>{method.code === "DELIVERY"
                ? <><b>Giao tận nơi</b><small>{deliveryFree ? "Miễn phí đơn này" : `Phí ${formatOrderMoney(options.shipping_fee)}`}</small></>
                : <><b>Đến cửa hàng</b><small>Miễn phí</small></>}</span>
            </label>)}
          </fieldset>
          <FieldError id="fulfillment_method" errors={errors} />
          {!deliveryFree && draft.fulfillment_method === "DELIVERY" && estimate ? <FreeShippingBar subtotal={estimate.subtotal} freeShippingFrom={options.free_shipping_from} /> : null}

          <section className="form-block" aria-label="Người nhận">
            {recipientReady ? <div className="recipient-card">
              <span className="recipient-card__icon"><UiIcon name="user" size={24} /></span>
              <span className="recipient-card__copy"><b>{draft.full_name}</b><small>{draft.phone}</small></span>
              <button type="button" className="stage-link" aria-label="Sửa người nhận" onClick={() => { setEditRecipient(true); requestAnimationFrame(() => document.getElementById("order-full_name")?.focus()); }}>Sửa</button>
            </div> : <h2>Người nhận</h2>}
            {savedRecipient
              ? <p className="order-saved-recipient" role="status"><span>Thông tin bạn lưu lần trước.</span><button type="button" className="order-text-button" onClick={() => { cart.forgetRecipient(); setErrors({}); }}>Xóa thông tin đã lưu</button></p>
              : <ZaloAutofill needsFill={!draft.full_name.trim() || !draft.phone.trim()} current={{ full_name: draft.full_name, phone: draft.phone }} onFill={(values, onlyEmpty) => {
                cart.setDraft((current) => ({
                  ...current,
                  ...(values.full_name && (!onlyEmpty || !current.full_name.trim()) ? { full_name: values.full_name } : {}),
                  ...(values.phone && (!onlyEmpty || !current.phone.trim()) ? { phone: values.phone } : {}),
                }));
                setErrors((current) => { const next = { ...current }; if (values.full_name) delete next.full_name; if (values.phone) delete next.phone; return next; });
              }} />}
            {recipientReady ? null : <>
              <div className="st-field"><label htmlFor="order-full_name">Họ và tên <span aria-hidden="true">*</span></label>
                <input id="order-full_name" name="full_name" autoComplete="name" placeholder="Tên người nhận" maxLength={100} value={draft.full_name} required aria-invalid={invalid("full_name")} aria-describedby={describedBy("full_name")} onFocus={() => setEditRecipient(true)} onChange={(event) => update("full_name", event.target.value)} /></div>
              <FieldError id="full_name" errors={errors} />
              <div className="st-field"><label htmlFor="order-phone">Số điện thoại <span aria-hidden="true">*</span></label>
                <input id="order-phone" name="phone" type="tel" autoComplete="tel" inputMode="tel" placeholder="Ví dụ 0912345678" maxLength={20} value={draft.phone} required aria-invalid={invalid("phone")} aria-describedby={describedBy("phone")} onFocus={() => setEditRecipient(true)} onChange={(event) => update("phone", event.target.value)} /></div>
              <FieldError id="phone" errors={errors} />
            </>}
          </section>

          {draft.fulfillment_method === "DELIVERY" ? <section className="form-block" aria-labelledby="order-address-title">
            <h2 id="order-address-title">Địa chỉ giao hàng</h2>
            {provinces === "loading" ? <p className="order-muted-note" role="status">Đang tải danh sách tỉnh, thành phố…</p> : null}
            {structured ? <>
              <div className="st-field"><label htmlFor="order-province_code">Tỉnh/Thành phố <span aria-hidden="true">*</span></label>
                <LocationPicker id="order-province_code" label="Chọn tỉnh, thành phố" placeholder="Chọn tỉnh, thành phố" items={provinces} value={draft.province_name} popular={POPULAR_PROVINCES} total="tỉnh, thành phố"
                  invalid={invalid("province_code")} describedBy={describedBy("province_code")} onSelect={(province) => {
                    cart.setDraft({ ...draft, province_code: province.code, province_name: province.name, ward_name: draft.province_code === province.code ? draft.ward_name : "" });
                    setErrors((current) => { const next = { ...current }; delete next.province_code; delete next.ward_name; return next; });
                    setFailure(null);
                  }} /></div>
              <FieldError id="province_code" errors={errors} />
              <div className={`st-field${draft.province_code ? "" : " is-disabled"}`}><label htmlFor="order-ward_name">Phường/Xã <span aria-hidden="true">*</span></label>
                {wards.length
                  ? <LocationPicker id="order-ward_name" label="Chọn phường, xã" placeholder="Chọn phường, xã" items={wards} value={draft.ward_name} total="phường, xã"
                    context={{ name: draft.province_name, onChange: () => document.getElementById("order-province_code")?.click() }}
                    note="Từ 01/07/2025 địa chỉ mới không còn quận, huyện. Chỉ cần chọn phường hoặc xã."
                    invalid={invalid("ward_name")} describedBy={describedBy("ward_name")} onSelect={(ward) => update("ward_name", ward.name)} />
                  : <input id="order-ward_name" name="ward_name" autoComplete="address-level2" maxLength={100} disabled={!draft.province_code} placeholder={!draft.province_code ? "Chọn tỉnh, thành phố trước" : wardsLoading ? "Đang tải phường, xã…" : "Nhập tên phường, xã"} value={draft.ward_name} aria-invalid={invalid("ward_name")} aria-describedby={describedBy("ward_name")} onChange={(event) => update("ward_name", event.target.value)} />}</div>
              <FieldError id="ward_name" errors={errors} />
              <div className="st-field"><label htmlFor="order-address">Số nhà, tên đường <span aria-hidden="true">*</span></label>
                <input id="order-address" name="address" autoComplete="address-line1" placeholder="Ví dụ 12 Lê Lợi" maxLength={300} value={draft.address} aria-invalid={invalid("address")} aria-describedby={describedBy("address")} onChange={(event) => update("address", event.target.value)} /></div>
              <FieldError id="address" errors={errors} />
            </> : provinces === "failed" ? <>
              <div className="st-field"><label htmlFor="order-address">Địa chỉ nhận hàng <span aria-hidden="true">*</span></label>
                <textarea id="order-address" name="address" autoComplete="street-address" rows={3} placeholder="Số nhà, đường, phường/xã, tỉnh/thành phố" maxLength={500} value={draft.address} required aria-invalid={invalid("address")} aria-describedby={describedBy("address")} onChange={(event) => update("address", event.target.value)} /></div>
              <FieldError id="address" errors={errors} />
            </> : null}
          </section> : <section className="form-block"><fieldset className="order-delivery" aria-invalid={invalid("pickup_point_id")}><legend>Điểm nhận hàng</legend>
            {options.pickup_points.map((point) => <label key={point.id}>
              <input type="radio" name="pickup_point_id" value={point.id} checked={draft.pickup_point_id === point.id} onChange={() => update("pickup_point_id", point.id)} />
              <span><b>{point.name}</b><small>{point.address}{point.open_time && point.close_time ? ` · ${point.open_time}–${point.close_time}` : ""}</small></span>
            </label>)}
          </fieldset><FieldError id="pickup_point_id" errors={errors} /></section>}

          {dateOptions.length ? <ChipChoice name="requested_date" legend="Ngày nhận" value={draft.requested_date} options={dateOptions.map((date) => ({ value: date, label: shortDate(date) }))} invalid={invalid("requested_date")} describedBy={describedBy("requested_date")} onChange={(value) => update("requested_date", value)} />
            : <p className="order-field-error">Không có ngày nhận phù hợp. Hãy chọn cách nhận khác.</p>}
          <FieldError id="requested_date" errors={errors} />
          {options.time_slots.length ? <>
            <ChipChoice name="time_slot" legend="Khung giờ" value={draft.time_slot} options={options.time_slots.map((slot) => ({ value: slot.code, label: formatTimeRange(slot.label) }))} invalid={invalid("time_slot")} describedBy={describedBy("time_slot")} onChange={(value) => update("time_slot", value)} />
            <FieldError id="time_slot" errors={errors} />
          </> : null}

          <section className="form-block" aria-label="Ghi chú">
            <div className="st-field"><label htmlFor="order-note">Ghi chú (không bắt buộc)</label>
              <textarea id="order-note" name="note" rows={2} maxLength={1000} placeholder="Lưu ý cho đơn hàng" value={draft.note} aria-invalid={invalid("note")} onChange={(event) => update("note", event.target.value)} /></div>
            <FieldError id="note" errors={errors} />
            <label className="order-remember"><input type="checkbox" checked={cart.rememberRecipient} onChange={(event) => cart.setRememberRecipient(event.target.checked)} /><span><b>Lưu thông tin nhận hàng cho lần đặt sau</b><small>Chỉ lưu trên thiết bị này. Bạn có thể xóa bất cứ lúc nào.</small></span></label>
            {options.checkout_note ? <p className="order-session-note"><UiIcon name="info" size={16} />{options.checkout_note}</p> : null}
          </section>
        </form> : <section className="order-review">
          <article className="review-tile">
            <span className="recipient-card__icon"><UiIcon name={draft.fulfillment_method === "DELIVERY" ? "mapPin" : "store"} size={22} /></span>
            <dl className="order-shipping-details">
              <div><dt className="sr-only">Người nhận</dt><dd><b>{draft.full_name}</b></dd></div>
              <div><dt className="sr-only">Số điện thoại</dt><dd>{draft.phone}</dd></div>
              <div><dt className="sr-only">{draft.fulfillment_method === "DELIVERY" ? "Địa chỉ giao" : "Điểm nhận"}</dt><dd>{place}</dd></div>
              <div><dt className="sr-only">Thời gian</dt><dd>{when}</dd></div>
              {draft.note ? <div><dt className="sr-only">Ghi chú</dt><dd>Ghi chú: {draft.note}</dd></div> : null}
            </dl>
            <button type="button" className="stage-link" aria-label="Sửa thông tin nhận hàng" disabled={pending} onClick={() => setStep(2)}>Sửa</button>
          </article>
          <article className="review-products"><ReviewLines lines={cart.lines} /><button type="button" className="stage-link" disabled={pending} onClick={() => navigate("/cart", { animate: false })}>Sửa giỏ hàng</button></article>
        </section>}
        <aside className="order-card order-summary" aria-label="Tóm tắt đơn hàng">
          <VoucherRow state={voucher.state} code={draft.voucher_code ?? ""} items={voucherItems} method={draft.fulfillment_method} disabled={pending} onChange={(code) => { cart.setDraft((current) => ({ ...current, voucher_code: code })); setFailure(null); }} />
          <section className="review-tile review-tile--payment"><span className="recipient-card__icon"><UiIcon name={draft.fulfillment_method === "DELIVERY" ? "banknote" : "store"} size={22} /></span>
            <div><b>{draft.fulfillment_method === "DELIVERY" ? "Thanh toán khi nhận hàng" : "Thanh toán tại cửa hàng"}</b><small>Chưa cần trả trước</small></div>
            <span className="review-tile__check" aria-hidden="true"><UiIcon name="check" size={16} strokeWidth={3} /></span></section>
          {estimate ? <EstimateRows {...estimate} tierSaving={tierSaving} voucherCode={appliedQuote?.code ?? null} shippingDiscount={appliedQuote?.shipping_discount ?? 0} shippingKnown /> : null}
          {step === 3 ? <>
            <label className="order-acknowledge"><input type="checkbox" checked={draft.consent} disabled={pending} aria-invalid={invalid("consent")} aria-describedby={describedBy("consent")} onChange={(event) => update("consent", event.target.checked)} /><span>Tôi đồng ý để Hoa Nam dùng họ tên, số điện thoại và địa chỉ để xử lý và giao đơn hàng này{config?.privacy_policy_url ? <> (<a href={config.privacy_policy_url} target="_blank" rel="noopener noreferrer">chính sách dữ liệu</a>)</> : null}.</span></label>
            <FieldError id="consent" errors={errors} />
            {voucherBlocking ? <p className="order-field-error">{voucher.state.phase === "checking" ? "Đang kiểm tra mã giảm giá…" : "Bỏ mã giảm giá chưa hợp lệ hoặc chọn mã khác trước khi đặt hàng."}</p> : null}
            {placeButton}
          </> : <button type="submit" form="order-shipping-form" className="order-button">Kiểm tra đơn hàng</button>}
          {failure ? <div className="order-failure" role="alert">
            <p className="order-field-error">{failure.message}{failure.retryAfterSeconds ? ` (khoảng ${failure.retryAfterSeconds} giây)` : ""}</p>
            {(failure.kind === "network" || failure.kind === "unknown" || failure.kind === "rate-limited") && session.lastAttempt ? <button type="button" className="order-button order-button--secondary" disabled={pending} onClick={() => void retry()}>Thử lại</button> : null}
            {failure.kind === "disabled" ? <button type="button" className="order-button order-button--secondary" onClick={switchToQuote}>Gửi yêu cầu tư vấn</button> : null}
            {failure.kind === "fields" && Object.keys(failure.fieldErrors).some((field) => field.startsWith("items")) ? <button type="button" className="order-text-button" onClick={() => navigate("/cart", { animate: false })}>Kiểm tra giỏ hàng</button> : null}
            {hotline && hotlineHref ? <a className="order-text-button" href={hotlineHref} onClick={(event) => { event.preventDefault(); openDeviceDialer(hotline.tel, hotlineHref); }}><UiIcon name="phone" size={16} />Gọi hotline {hotline.display}</a> : null}
          </div> : null}
          {!failure ? <OrderHelpLine hotline={hotline} hotlineHref={hotlineHref} /> : null}
        </aside>
      </div>}
      {ready ? <div className={`order-sticky-bar${step === 2 ? " order-sticky-bar--single" : ""}`}>
        {step === 2 ? <button type="submit" form="order-shipping-form" className="order-button">Kiểm tra đơn hàng</button>
          : <><div><small>{estimate?.hasUnpricedItems ? "Tổng (chưa gồm món báo giá)" : "Tổng"}</small><strong>{estimate ? <AnimatedNumber value={estimate.total} format={formatOrderMoney} /> : null}</strong></div>{placeButton}</>}
      </div> : null}
    </section>
  </AppShell>;
};

const ReviewLines = ({ lines }: { lines: CartLine[] }) => <ul className="order-review-lines">{lines.map((line) => <li key={line.key}><PublicImage media={line.product.cover_media} alt={line.product.name} /><span><b>{getProductDisplayName(line.product)}</b><small>{lineLabel(line)}{line.variantName ? ` · ${line.variantName}` : ""}</small><small>{line.quantity} {line.unit.toLocaleLowerCase("vi")}{line.unitPrice !== null && line.quantity > 1 ? ` × ${formatOrderMoney(line.unitPrice)}` : ""}</small>{formatPackConversion(line.quantity, line.packSize, line.unit) ? <small className="order-pack-hint">Quy đổi: {formatPackConversion(line.quantity, line.packSize, line.unit)}</small> : null}</span><strong>{line.unitPrice === null ? "Báo giá" : formatOrderMoney(line.unitPrice * line.quantity)}</strong></li>)}</ul>;
