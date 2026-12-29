import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { formatLocalPhone, INPUT_LIMITS, keepNames, limitTyping, PHONE_EXAMPLE, typeName, typePhone } from "@/validation/text-input";
import { FieldCount } from "@/components/field-count";
import { useBackLayer } from "@/motion/back-guard";
import { useBack, useNavigate } from "@/motion/nav";


import { getProductDisplayName, isPreorderAvailability, keepUnits } from "@/catalogue/catalogue-utils";
import { createProductSelectionSnapshot } from "@/catalogue/product-identity";
import { AppShell } from "@/components/app-shell";
import { BottomSheet, useLingering } from "@/components/bottom-sheet";
import { PrivacySheet } from "@/components/privacy-sheet";
import { ChipChoice } from "@/components/chip-choice";
import { PublicImage } from "@/components/catalogue/public-image";
import { ProductRail } from "@/components/catalogue/product-rail";
import { RailSkeleton, RowSkeleton } from "@/components/catalogue/catalogue-feedback";
import { useLibraryProducts } from "@/hooks/use-library-products";
import { useRelatedProducts } from "@/hooks/use-product-detail";
import { useProductResults } from "@/hooks/use-product-results";
import { useAppSnackbar } from "@/hooks/use-app-snackbar";
import { FreeShippingBar, OrderPackHint, OrderQuantity, OrderTierNudge, useCartActions } from "@/components/order-controls";
import { StoreMapCard } from "@/components/store-map-card";
import { OrderingUnavailable } from "@/components/ordering-unavailable";
import { UiIcon, UiIconName } from "@/components/ui-icon";
import { CartLine, cartLineKey, formatOrderMoney, formatUnitPrice, getLineBasePrice, getLineTierSaving, getMaxQuantity, isOverStock, MAX_CART_QUANTITY, toOrderLines } from "@/order/cart-model";
import { formatReceiveDate, formatRecentTime, formatTimeRange } from "@/order/order-history";
import { hashOrder, readOpenOrder, writeOpenOrder } from "@/order/open-order";
import { getContactTargets, getPublicHotline } from "@/services/contact-config";
import {
  classifyOrderFailure,
  DEFAULT_CONFIRM_PAYMENT_FROM,
  estimateOrderTotals,
  getLineErrors,
  getOrderFingerprint,
  getTimeSlots,
  isPickupOpenOn,
  needsPaymentCall,
  OrderDraft,
  OrderFailureAction,
  OrderFieldErrors,
  validateOrderDraft,
} from "@/services/order-service";
import { openDeviceDialer } from "@/services/phone-dialer";
import { loadProvinces, loadWards } from "@/services/address-kit";
import { LocationPicker, matchLocation } from "@/components/location-picker";
import { PublicApiAdapter } from "@/services/public-api";
import { getVietnamesePhoneValidationError } from "@/services/quote-service";
import { useVoucher, VoucherRow } from "@/components/voucher-sheet";
import { ZaloAutofill } from "@/components/zalo-autofill";
import { FoundationRoute } from "@/routes";
import { useAppContext } from "@/state/app-context";
import { CheckoutDraft, OrderReceipt, useOrderCart } from "@/state/order-context";
import { useProductLibrary } from "@/state/product-library-context";
import { useQuoteWorkflow } from "@/state/quote-workflow-context";
import { ApiEnvelope, FulfillmentOptionsDto, isApiSuccess, LocationDto, PublicOrderAcceptedDto, PublicOrderInput } from "@/types/public-api";
import { AnimatedNumber } from "@/motion/animated-number";

const route: FoundationRoute = { key: "orders", path: "/cart", title: "Đặt hàng", eyebrow: "ĐẶT HÀNG" };
const lineLabel = (line: CartLine) => line.product.primary_code ?? line.product.model ?? line.product.name;

const MAX_EMPTY_SUGGESTIONS = 8;

/** Giỏ trống: mời xem hàng, kèm vài sản phẩm vừa xem (chưa xem gì thì hàng bán chạy) để khỏi thành ngõ cụt. */
const OrderEmpty = () => {
  const navigate = useNavigate();
  const { api, catalogueGeneration } = useAppContext();
  const { recentIds, reconcileMissing } = useProductLibrary();
  const viewed = recentIds.length > 0;
  const recent = useLibraryProducts(api, recentIds.slice(0, MAX_EMPTY_SUGGESTIONS), reconcileMissing, catalogueGeneration);
  const best = useProductResults(api, { sort: "best_selling", limit: MAX_EMPTY_SUGGESTIONS }, !viewed, MAX_EMPTY_SUGGESTIONS, MAX_EMPTY_SUGGESTIONS, "cart-empty", catalogueGeneration);
  const products = viewed ? recent.products : best.products;
  const title = viewed ? "Sản phẩm đã xem" : "Sản phẩm bán chạy";
  const waiting = viewed ? recent.phase === "loading" : best.kind === "idle" || best.kind === "loading";
  return <>
    <section className="hn-empty" aria-labelledby="order-empty-title">
      <span className="hn-empty__icon"><UiIcon name="shoppingCart" size={34} /></span>
      <h2 id="order-empty-title">Giỏ hàng đang trống</h2>
      <p>Chọn sản phẩm và số lượng để đặt hàng.</p>
      <button type="button" className="order-button" onClick={() => navigate("/products", { animate: false })}>Khám phá sản phẩm</button>
      <button type="button" className="hn-empty__link" onClick={() => navigate("/orders", { animate: false })}>Đơn hàng của tôi</button>
    </section>
    {products.length || waiting ? <section className="cart-suggest" aria-labelledby="cart-empty-suggest">
      <h2 id="cart-empty-suggest">{title}</h2>
      {products.length ? <ProductRail products={products} returnPath="/cart" label={title} /> : <RailSkeleton />}
    </section> : null}
  </>;
};

interface EstimateRowsProps {
  subtotal: number;
  discount?: number;
  shippingFee: number;
  total: number;
  hasUnpricedItems: boolean;
  /** Mọi sản phẩm đều chờ báo giá: chưa có con số nào để cộng, không bày "0 ₫". */
  quoteOnly: boolean;
  delivery: boolean;
  /** Chưa biết phí giao hàng thì ghi câu này thay cho số tiền. */
  shippingNote: string | null;
  tierSaving?: number;
  voucherCode?: string | null;
  shippingDiscount?: number;
}

const EstimateRows = ({ subtotal, discount = 0, shippingFee, total, hasUnpricedItems, quoteOnly, delivery, shippingNote, tierSaving = 0, voucherCode = null, shippingDiscount = 0 }: EstimateRowsProps) => quoteOnly
  ? <div className="order-totals">
    <dl><div className="order-totals__total"><dt>Tổng tiền</dt><dd>Chờ báo giá</dd></div></dl>
    <p>Hoa&nbsp;Nam sẽ báo giá{delivery ? " và phí giao hàng" : ""} khi xác nhận đơn.</p>
  </div>
  : <div className="order-totals">
    <dl>
    <div><dt>Tiền hàng</dt><dd><AnimatedNumber value={subtotal} format={formatOrderMoney} /></dd></div>
    {tierSaving > 0 ? <div className="order-totals__saving"><dt>Đã gồm giá sỉ</dt><dd>tiết kiệm {formatOrderMoney(tierSaving)}</dd></div> : null}
    {discount > 0 ? <div className="order-totals__discount"><dt>Mã giảm giá{voucherCode ? ` (${voucherCode})` : ""}</dt><dd>−{formatOrderMoney(discount)}</dd></div> : null}
    {delivery ? <div><dt>Phí giao hàng{!shippingNote && shippingDiscount > 0 && voucherCode ? ` (${voucherCode})` : ""}</dt><dd>{shippingNote ?? (shippingFee ? formatOrderMoney(shippingFee) : "Miễn phí")}</dd></div> : null}
    <div className="order-totals__total"><dt>Tổng tiền</dt><dd><AnimatedNumber value={total} format={formatOrderMoney} />{hasUnpricedItems ? " + báo\u00a0giá" : ""}</dd></div>
    </dl>
    {hasUnpricedItems ? <p>Chưa gồm sản phẩm chờ báo giá. Hoa&nbsp;Nam sẽ báo giá khi xác nhận đơn.</p> : null}
  </div>;

/* Giỏ hàng: chọn hàng, nhận hàng và đặt hàng trong một màn ---------------- */

/** Dòng hỗ trợ thay nút hỗ trợ nổi ở giỏ và thanh toán (nút nổi che giá và nút xóa). */
const OrderHelpLine = ({ hotline, hotlineHref }: { hotline: ReturnType<typeof getPublicHotline>; hotlineHref: ReturnType<typeof getContactTargets>["hotlineHref"] }) => {
  const navigate = useNavigate();
  return <p className="order-help-line"><UiIcon name="headset" size={16} />Cần hỗ trợ khi đặt hàng? {hotline && hotlineHref
    ? <a href={hotlineHref} onClick={(event) => { event.preventDefault(); openDeviceDialer(hotline.tel, hotlineHref); }}>Gọi {hotline.display}</a>
    : <button type="button" onClick={() => navigate("/contact", { animate: false })}>Liên hệ Hoa Nam</button>}</p>;
};

/**
 * Gợi ý thêm cho đơn: sản phẩm liên quan tới món đầu giỏ, chưa có trong giỏ lúc mở trang.
 * Danh sách chốt một lần: bấm "+" thì thẻ đổi thành bộ đếm tại chỗ, không biến mất ngay dưới ngón tay.
 */
const CartSuggestions = ({ lines, locked }: { lines: CartLine[]; locked: boolean }) => {
  const { api } = useAppContext();
  const [anchor] = useState(() => lines.find((line) => !line.unavailable)?.product.slug);
  const [inCart] = useState(() => new Set(lines.map((line) => line.product.product_id)));
  const related = useRelatedProducts(api, anchor);
  const loading = related.phase === "loading";
  const products = related.products.filter((product) => !inCart.has(product.product_id) && product.availability === "IN_STOCK").slice(0, 8);
  if (!loading && !products.length) return null;
  return <section className={`cart-suggest${locked ? " is-locked" : ""}`} aria-labelledby="cart-suggest-title">
    <h2 id="cart-suggest-title">Gợi ý thêm cho đơn này</h2>
    {loading ? <RailSkeleton /> : <ProductRail products={products} returnPath="/cart" label="Gợi ý thêm cho đơn này" />}
  </section>;
};

/** Lỗi thuộc tấm nào thì mở đúng tấm đó. */
const RECIPIENT_FIELDS = ["full_name", "phone", "fulfillment_method", "pickup_point_id", "address", "province_code", "province_name", "ward_name"];
const TIME_FIELDS = ["requested_date", "time_slot", "note"];
/** Ba nơi khách hay đặt nhất, đưa lên đầu tấm chọn tỉnh. Mã theo danh mục hành chính. */
const POPULAR_PROVINCES = ["Hồ Chí Minh", "Hà Nội", "Đà Nẵng"];
const WEEKDAYS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const MAX_DATE_OPTIONS = 31;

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

/** Ngày và khung giờ chính khách đã chọn, khác với ngày app phải dời vì cửa hàng nghỉ. */
export interface WantedTime { date: string; slot: string }

/**
 * Keeps the draft consistent with freshly loaded options. Ngày khách chọn không còn nhận được (cửa hàng nghỉ) thì lấy
 * ngày mở cửa gần nhất sau đó; đổi lại cách nhận hàng thì trả về đúng ngày khách đã chọn.
 */
export const reconcileDraft = (draft: CheckoutDraft, options: FulfillmentOptionsDto, wanted: WantedTime = { date: draft.requested_date, slot: draft.time_slot }): CheckoutDraft => {
  const enabled = options.methods.filter((method) => method.enabled).map((method) => method.code);
  const fulfillment_method = enabled.includes(draft.fulfillment_method) ? draft.fulfillment_method : enabled[0] ?? draft.fulfillment_method;
  const pickup_point_id = options.pickup_points.some((point) => point.id === draft.pickup_point_id)
    ? draft.pickup_point_id : options.pickup_points.length === 1 ? options.pickup_points[0].id : "";
  const dates = getDateOptions(options, { fulfillment_method, pickup_point_id });
  const requested_date = dates.includes(wanted.date) ? wanted.date : dates.find((date) => date >= wanted.date) ?? dates[dates.length - 1] ?? "";
  const slots = getTimeSlots(options, fulfillment_method, pickup_point_id);
  const time_slot = [wanted.slot, draft.time_slot].find((code) => slots.some((slot) => slot.code === code)) ?? slots[0]?.code ?? "";
  return { ...draft, fulfillment_method, pickup_point_id, requested_date, time_slot };
};

type OptionsState = { phase: "loading" } | { phase: "error" } | { phase: "ready"; options: FulfillmentOptionsDto };
/** Cách nhận hàng ít đổi trong một lần mở app: quay lại giỏ thì hiện ngay bản vừa tải, bản mới về sau thì thay lặng lẽ. */
const loadedOptions = new WeakMap<PublicApiAdapter, FulfillmentOptionsDto>();

const FieldError = ({ id, errors }: { id: string; errors: OrderFieldErrors }) =>
  errors[id]?.length ? <p id={`order-${id}-error`} className="order-field-error" role="alert">{keepUnits(errors[id][0])}</p> : null;

const getLimits = (options: FulfillmentOptionsDto) =>
  options.limits ? { maxItems: options.limits.max_items, maxQuantity: options.limits.max_quantity } : undefined;

const shortDate = (iso: string) => { const date = new Date(`${iso}T00:00:00Z`); return `${WEEKDAYS[date.getUTCDay()]}, ${iso.slice(8, 10)}/${iso.slice(5, 7)}`; };

type OrderSheetKey = "recipient" | "time";

/**
 * Một dòng trong giỏ. Thùng rác luôn ở góc phải, tiền và đơn giá giữ sẵn chỗ ở cột trái, nên đổi số lượng không làm
 * dòng cao thấp hay nút chạy chỗ. `priceBefore`: giá cũ khi cửa hàng vừa đổi giá (null là trước đó chờ báo giá).
 */
const CartRow = ({ line, error, priceBefore, max, onOpen, onQuantity, onRemove }: {
  line: CartLine; error?: string; priceBefore?: number | null; max: number; onOpen: () => void; onQuantity: (quantity: number) => void; onRemove: () => void;
}) => {
  const name = getProductDisplayName(line.product) ?? line.product.name;
  const label = lineLabel(line);
  const priced = line.unitPrice !== null;
  const piece = line.unit.toLocaleLowerCase("vi");
  const limit = getMaxQuantity(line.stock, max);
  // Kho vừa bớt hàng: báo ngay tại dòng, khách tự chọn lấy số còn lại hay bỏ, app không tự đổi số.
  const over = isOverStock(line);
  return <li className={`cart-line${line.unavailable ? " is-unavailable" : error || over ? " has-error" : ""}`}>
    <button type="button" className="cart-line__photo" aria-label={`Xem ${name}`} onClick={onOpen}><PublicImage media={line.product.cover_media} alt="" className="cart-line__image" /></button>
    <div className="cart-line__copy">
      <h3><button type="button" onClick={onOpen}>{name}</button></h3>
      <small>{[label, line.variantName].filter(Boolean).join(", ")}</small>
      {line.unavailable
        ? <p className="cart-line__stop" role="alert">{isPreorderAvailability(line.product.availability)
          ? <>Sản phẩm vừa hết hàng. <button type="button" className="stage-link" onClick={onOpen}>Đặt trước</button></> : "Sản phẩm này đã ngừng bán."}</p>
        : <>
          <div className="cart-line__buy">
            <span className="cart-line__sum"><strong>{priced ? formatOrderMoney(line.unitPrice! * line.quantity) : "Chờ báo giá"}</strong>
              {priced && line.quantity > 1 ? <small>{formatUnitPrice(line.unitPrice, line.unit)}</small> : null}</span>
            <OrderQuantity quantity={line.quantity} label={label} max={limit} unit={limit < max ? line.unit : undefined} onChange={onQuantity} />
          </div>
          {over ? <p className="cart-line__stop" role="alert">{`Kho chỉ còn ${line.stock!.toLocaleString("vi-VN")}\u00a0${piece}. `}<button type="button" className="stage-link" onClick={() => onQuantity(line.stock!)}>Lấy {line.stock!.toLocaleString("vi-VN")} {piece}</button></p> : error ? <p className="cart-line__stop" role="alert">{keepUnits(error)}</p> : <div className="cart-line__hints">
            {priced && priceBefore !== undefined ? <p className="cart-line__was">{priceBefore === null ? "Vừa có giá" : `Giá vừa đổi, trước là ${formatOrderMoney(priceBefore)}`}</p> : null}
            {limit < max && line.quantity === limit ? <p className="cart-line__was">Đã lấy hết {limit.toLocaleString("vi-VN")}{"\u00a0"}{piece} còn trong kho</p> : null}
            <OrderPackHint quantity={line.quantity} packSize={line.packSize} unit={line.unit} tiers={line.priceTiers} basePrice={getLineBasePrice(line)} max={limit} onChange={onQuantity} />
            <OrderTierNudge basePrice={getLineBasePrice(line)} unitPrice={line.unitPrice} tiers={line.priceTiers} unit={line.unit} quantity={line.quantity} max={limit} onChange={onQuantity} />
          </div>}
        </>}
    </div>
    <button type="button" className="cart-line__remove" aria-label={`Bỏ ${label} khỏi giỏ`} onClick={onRemove}><UiIcon name="trash" size={20} /></button>
  </li>;
};

/** Tên ngắn không bẻ đôi giữa dòng; tên dài thì để xuống dòng như thường. */
const keepShortName = (name: string) => name.length <= 24 ? name.replace(/ /g, "\u00a0") : name;

const BROKEN_LINE = ":is(.cart-line.is-unavailable, .cart-line.has-error)";
/** Đưa chỗ khách cần xử lý vào giữa màn hình và cho nó lắc nhẹ một cái. */
const showProblem = (selector: string) => {
  const target = document.querySelector<HTMLElement>(selector);
  if (!target) return;
  target.scrollIntoView({ block: "center", behavior: "smooth" });
  target.dataset.nudge = "";
  window.setTimeout(() => { delete target.dataset.nudge; }, 1200);
};

/** Một dòng của đơn: biểu tượng, hai dòng chữ, chữ "Đổi" bên phải; bấm cả dòng để sửa. `problem`: máy chủ chưa nhận thông tin này, lời báo ở lại tới khi khách sửa. */
const OrderRow = ({ id, icon, title, detail, extra, action, missing, problem, disabled, onClick }: {
  id: string; icon: UiIconName; title: string; detail: string; extra?: string; action: string; missing?: boolean; problem?: string; disabled?: boolean; onClick: () => void;
}) => <button type="button" className={`order-row order-row--${id}${missing ? " is-missing" : ""}${problem ? " is-wrong" : ""}`} aria-haspopup="dialog" disabled={disabled} onClick={onClick}>
  <UiIcon name={icon} size={22} />
  <span className="order-row__copy"><b>{title}</b>{problem ? <small className="order-row__problem">{keepUnits(problem)}</small> : <small>{detail}</small>}{extra ? <small>{extra}</small> : null}</span>
  <span className="order-row__action">{action}</span>
</button>;

export const OrderCartPage = () => {
  const cart = useOrderCart();
  const actions = useCartActions();
  const { api, config, systemState } = useAppContext();
  const { setSelectedItems, rememberSelectedProducts, draft: quoteDraft, setDraft: setQuoteDraft, maxItems: quoteMax } = useQuoteWorkflow();
  const navigate = useNavigate();
  const goBack = useBack("/products");
  const { openSnackbar } = useAppSnackbar();
  const [optionsState, setOptionsState] = useState<OptionsState>(() => {
    const known = loadedOptions.get(api);
    return known ? { phase: "ready", options: known } : { phase: "loading" };
  });
  const [sheet, setSheet] = useState<OrderSheetKey | null>(null);
  const [shownSheet, sheetClosing] = useLingering(sheet);
  const [errors, setErrors] = useState<OrderFieldErrors>({});
  const [failure, setFailure] = useState<OrderFailureAction | null>(null);
  const [pending, setPending] = useState(false);
  const [policyOpen, setPolicyOpen] = useState(false);
  /** Thông tin máy chủ vừa từ chối: dòng của nó đỏ và nút chính mở lại đúng tấm đó, tới khi khách sửa. */
  const [rejected, setRejected] = useState<{ sheet: OrderSheetKey; errors: OrderFieldErrors } | null>(null);
  /** Khách đã bấm "Điền thông tin nhận hàng" khi cách nhận còn đang tải: tải xong thì mở tấm luôn. */
  const [opening, setOpening] = useState(false);
  const [editRecipient, setEditRecipient] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const wanted = useRef<WantedTime>({ date: cart?.draft.requested_date ?? "", slot: cart?.draft.time_slot ?? "" });
  /** Thông tin lúc mở tấm. */
  const beforeSheet = useRef<{ draft: CheckoutDraft; wanted: WantedTime; complete: boolean } | null>(null);
  // P6/P7 (proposed): when the province list is unavailable the form falls
  // back to one free-text address line, so ordering never depends on it.
  const [provinces, setProvinces] = useState<LocationDto[] | "loading" | "failed">("loading");
  const [wards, setWards] = useState<LocationDto[]>([]);
  const [wardsLoading, setWardsLoading] = useState(false);
  const hasLines = Boolean(cart?.lines.length);
  const setDraft = cart?.setDraft;
  useEffect(() => {
    if (!hasLines) return undefined;
    let active = true;
    void loadProvinces(() => api.getProvinces()).then((response) => {
      if (!active) return;
      setErrors((current) => { const next = { ...current }; delete next.province_code; return next; });
      if (!isApiSuccess(response) || !response.data.length) { setProvinces("failed"); return; }
      setProvinces(response.data);
      // Tỉnh, phường lưu từ lần trước không còn trong danh mục (sáp nhập, đổi tên) thì để khách chọn lại, không gửi tên cũ.
      setDraft?.((current) => {
        if (!current.province_code || response.data.some((item) => item.code === current.province_code)) return current;
        const same = matchLocation(response.data, current.province_name);
        return { ...current, province_code: same?.code ?? "", province_name: same?.name ?? "", ward_name: same ? current.ward_name : "" };
      });
    });
    return () => { active = false; };
  }, [api, hasLines, setDraft]);
  const provinceCode = cart?.draft.province_code ?? "";
  useEffect(() => {
    let active = true;
    setWards([]);
    setWardsLoading(Boolean(provinceCode));
    if (provinceCode) void loadWards(provinceCode, () => api.getWards(provinceCode)).then((response) => {
      if (!active) return;
      setWardsLoading(false);
      if (!isApiSuccess(response) || !response.data.length) return;
      setWards(response.data);
      setDraft?.((current) => {
        if (!current.ward_name || current.province_code !== provinceCode) return current;
        const name = matchLocation(response.data, current.ward_name)?.name ?? "";
        return name === current.ward_name ? current : { ...current, ward_name: name };
      });
    });
    return () => { active = false; };
  }, [api, provinceCode, setDraft]);

  const loadOptions = useCallback(async () => {
    setOptionsState((current) => current.phase === "ready" ? current : { phase: "loading" });
    const response = await api.getFulfillmentOptions();
    const fresh = isApiSuccess(response) ? response.data : null;
    if (fresh) loadedOptions.set(api, fresh);
    setOptionsState((current) => isApiSuccess(response) ? { phase: "ready", options: response.data } : current.phase === "ready" ? current : { phase: "error" });
    return fresh;
  }, [api]);
  useEffect(() => { if (hasLines) void loadOptions(); }, [hasLines, loadOptions]);

  const options = optionsState.phase === "ready" ? optionsState.options : null;
  const currentDraft = cart?.draft;
  useEffect(() => {
    if (options && currentDraft && setDraft) {
      const next = reconcileDraft(currentDraft, options, wanted.current);
      if (JSON.stringify(next) === JSON.stringify(currentDraft)) return;
      setDraft(next);
      // Giỏ để qua ngày: ngày đã chọn không còn nhận được nữa thì nói ra, không đổi lặng lẽ.
      if (currentDraft.requested_date && next.requested_date && currentDraft.requested_date < options.date_from) {
        openSnackbar({ text: `Ngày nhận cũ đã qua, đổi sang ${formatReceiveDate(next.requested_date)}`, type: "default", icon: false, duration: 5000 });
      }
    }
  }, [options, currentDraft, openSnackbar, setDraft]);
  useEffect(() => {
    if (!opening || optionsState.phase === "loading") return;
    setOpening(false);
    if (optionsState.phase === "error" || !currentDraft) return;
    beforeSheet.current = { draft: currentDraft, wanted: wanted.current, complete: false };
    setSheet("recipient");
  }, [currentDraft, opening, optionsState.phase]);

  const dateOptions = useMemo(() => options && currentDraft ? getDateOptions(options, currentDraft) : [], [options, currentDraft]);
  // Prices and stock can change while a cart waits on the device.
  const [priceBefore, setPriceBefore] = useState<Record<string, number | null>>({});
  /** Lỗi máy chủ báo cho từng dòng của đơn vừa gửi, theo khóa dòng. */
  const [lineErrors, setLineErrors] = useState<Record<string, string>>({});
  const refreshCart = cart?.refresh;
  const recheckCart = useCallback(async () => {
    const before = await refreshCart?.();
    if (before && Object.keys(before).length) setPriceBefore((current) => ({ ...before, ...current }));
  }, [refreshCart]);
  useEffect(() => { void recheckCart(); }, [recheckCart]);
  // Mở lại app sau một lúc: ngày nhận được và giá trong giỏ có thể đã khác.
  const sending = useRef(false);
  sending.current = pending;
  useEffect(() => {
    if (!hasLines) return undefined;
    const onVisible = () => { if (document.visibilityState === "visible" && !sending.current) { void loadOptions(); void recheckCart(); } };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [hasLines, loadOptions, recheckCart]);
  const voucherItems = useMemo(() => (cart?.lines ?? []).filter((line) => !line.unavailable).map((line) => ({ product_id: line.skuId, quantity: line.quantity })), [cart?.lines]);
  const voucher = useVoucher(currentDraft?.voucher_code ?? "", voucherItems, currentDraft?.fulfillment_method ?? "DELIVERY");

  // Đang gửi đơn: nút Back của máy cũng chưa cho rời màn, để khách luôn thấy kết quả của đơn vừa gửi.
  useBackLayer(pending, () => false);

  // Đang bảo trì thì báo như mọi màn khác; hàng trong giỏ vẫn nằm trên máy của khách.
  if (!cart || systemState?.kind === "maintenance") return <OrderingUnavailable route={route} title="Giỏ hàng" icon="shoppingCart" />;
  if (!cart.lines.length) return <AppShell route={route} title="Giỏ hàng" titleId="order-cart-title" onBack={goBack}><OrderEmpty /></AppShell>;

  // Lives in the cart context, not this screen: leaving checkout after a
  // timeout must not give the same order a new Idempotency-Key.
  const { submission, keys } = cart.getCheckoutSession();
  const draft = cart.draft;
  const update = <K extends keyof CheckoutDraft>(field: K, value: CheckoutDraft[K]) => {
    if (field === "requested_date") wanted.current = { ...wanted.current, date: String(value) };
    if (field === "time_slot") wanted.current = { ...wanted.current, slot: String(value) };
    cart.setDraft({ ...draft, [field]: value });
    setErrors((current) => { const next = { ...current }; delete next[field]; return next; });
    setFailure(null);
    setRejected(null);
  };
  /** Chỉ khi không tải được danh sách tỉnh mới lùi về một ô địa chỉ tự gõ; đang tải thì vẫn là ba ô, để tấm không đổi bố cục giữa chừng. */
  const structured = provinces !== "failed";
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
  /** Lỗi của riêng một nhóm ô, tính trên thông tin đang có (chưa hiện cho khách). */
  const findErrors = (fields: string[]): OrderFieldErrors => {
    if (!options) return {};
    const found = validateOrderDraft({ ...toOrderDraft(), consent: true }, options, getLimits(options)).errors;
    return Object.fromEntries(Object.entries(found).filter(([field]) => fields.includes(field)));
  };
  const focusFirstError = () => window.setTimeout(() => {
    const field = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    field?.focus({ preventScroll: true });
    field?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, 60);
  const openSheet = (key: OrderSheetKey, shown: OrderFieldErrors = {}) => {
    beforeSheet.current = { draft, wanted: wanted.current, complete: !Object.keys(findErrors(key === "time" ? TIME_FIELDS : RECIPIENT_FIELDS)).length };
    setErrors(shown);
    setEditRecipient(Boolean(shown.full_name || shown.phone));
    setSheet(key);
    if (Object.keys(shown).length) focusFirstError();
  };
  /**
   * Đóng tấm mà không bấm "Xong". Thông tin trước đó đã đủ thì giữ nguyên bản cũ (lỡ tay xóa ô rồi đóng cũng
   * không mất); đang điền dở lần đầu thì giữ phần đã gõ để lần sau điền tiếp.
   */
  const cancelSheet = () => {
    const before = beforeSheet.current;
    const edited = draft;
    const editedTime = wanted.current;
    const fields = sheet === "time" ? TIME_FIELDS : RECIPIENT_FIELDS;
    setSheet(null);
    setErrors({});
    if (!before?.complete || JSON.stringify(before.draft) === JSON.stringify(edited)) return;
    const usable = !Object.keys(findErrors(fields)).length;
    wanted.current = before.wanted;
    cart.setDraft(before.draft);
    if (usable) openSnackbar({
      text: "Bạn chưa bấm Xong nên thông tin vẫn như cũ", type: "default", icon: false, duration: 5000, verticalAction: true,
      action: { text: "Dùng bản vừa sửa", close: true, onClick: () => { wanted.current = editedTime; cart.setDraft(edited); } },
    });
  };
  const submitSheet = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found = findErrors(sheet === "time" ? TIME_FIELDS : RECIPIENT_FIELDS);
    // Ô tỉnh còn khóa vì đang tải: đừng bảo khách chọn thứ chưa chọn được.
    if (found.province_code && provinces === "loading") found.province_code = ["Danh sách tỉnh, thành phố đang tải, bạn đợi giây lát."];
    setErrors(found);
    if (Object.keys(found).length) {
      if (found.full_name || found.phone) setEditRecipient(true);
      focusFirstError();
      return;
    }
    setEditRecipient(false);
    setSheet(null);
    setRejected(null);
    setFailure((current) => current?.kind === "fields" ? null : current);
    announceNewTime();
  };
  /** Cửa hàng nghỉ đúng ngày khách đã chọn nên app phải dời ngày, giờ: nói ra, không đổi lặng lẽ. */
  const announceNewTime = () => {
    const before = beforeSheet.current?.draft;
    if (!before?.requested_date || !pickupPoint || draft.fulfillment_method !== "PICKUP") return;
    const text = !isPickupOpenOn(pickupPoint, before.requested_date)
      ? `Cửa hàng nghỉ ${formatReceiveDate(before.requested_date).replace(/\u00a0[\d/]+$/, "")}, ngày nhận đổi sang ${formatReceiveDate(draft.requested_date)}`
      : !timeSlots.some((slot) => slot.code === before.time_slot) ? `Cửa hàng không mở vào giờ đã chọn, giờ nhận đổi sang ${slotLabel}` : null;
    if (text) openSnackbar({ text, type: "default", icon: false, duration: 5000 });
  };

  const handleResult = async (result: ApiEnvelope<PublicOrderAcceptedDto>, payload: PublicOrderInput, wasOpen: boolean) => {
    if (result.success) {
      const place = payload.fulfillment_method === "PICKUP"
        ? options?.pickup_points.find((point) => point.id === payload.pickup_point_id)?.name ?? "Nhận tại cửa hàng"
        : payload.address ?? "";
      const receipt: OrderReceipt = {
        order: { ...result.data, payment_to_confirm: result.data.payment_to_confirm ?? needsPaymentCall(result.data, options?.confirm_payment_from) },
        lines: cart.lines,
        recipient: { full_name: payload.full_name, phone: payload.phone, place, slotLabel: options?.time_slots.find((slot) => slot.code === payload.time_slot)?.label ?? null },
      };
      cart.complete(receipt);
      navigate(`/orders/${encodeURIComponent(result.data.code)}?placed=1`, { animate: false, replace: true });
      return;
    }
    const action = classifyOrderFailure(result);
    setFailure(action);
    // Máy chủ trả lời rõ là chưa nhận thì hết treo. Bị chặn từ ngoài (gửi nhanh, tạm dừng) thì chưa nói gì về lần gửi trước.
    if (!["network", "unknown"].includes(action.kind) && !(wasOpen && ["rate-limited", "disabled"].includes(action.kind))) writeOpenOrder(null);
    // A voucher that stopped applying is re-checked so the box explains why.
    if (action.fieldErrors.voucher_code) voucher.recheck();
    if (action.kind === "fields") {
      const fields = Object.keys(action.fieldErrors);
      if (fields.length && fields.every((field) => field === "requested_date" || field === "time_slot")) {
        // Giỏ mở qua 0 giờ: ngày trên màn đã cũ. Lấy lịch mới, tự dời và nói ra, khách chỉ cần bấm lại.
        const fresh = await loadOptions();
        const next = fresh ? reconcileDraft(draft, fresh, wanted.current) : draft;
        if (next.requested_date !== draft.requested_date || next.time_slot !== draft.time_slot) {
          cart.setDraft(next);
          setFailure({ ...action, message: `Thời gian nhận đã đổi sang ${formatReceiveDate(next.requested_date)}. Vui lòng xem lại rồi đặt hàng.` });
          return;
        }
      }
      const target = fields.some((field) => RECIPIENT_FIELDS.includes(field)) ? "recipient" as const : fields.some((field) => TIME_FIELDS.includes(field)) ? "time" as const : null;
      if (target) { setRejected({ sheet: target, errors: action.fieldErrors }); openSheet(target, action.fieldErrors); }
      else setErrors(action.fieldErrors);
      const aboutLines = result.error_code.startsWith("PRODUCT") || fields.some((field) => field.startsWith("items."));
      if (aboutLines) {
        setLineErrors(getLineErrors(action.fieldErrors, payload.items.map((item) => cartLineKey(item.product_id))));
        await recheckCart();
        // Nút đặt hàng ở cuối trang, dòng hỏng ở trên: đưa khách tới đúng dòng đó.
        window.setTimeout(() => showProblem(document.querySelector(BROKEN_LINE) ? BROKEN_LINE : ".cart-lines"), 60);
      } else if (action.fieldErrors.consent) window.setTimeout(() => showProblem(".order-acknowledge"), 60);
      // Lỗi không thuộc ô nào trên màn: ghi thẳng lời của máy chủ, không bảo khách tìm ô báo đỏ không có thật.
      else if (!target && !action.fieldErrors.voucher_code) setFailure({ ...action, message: Object.values(action.fieldErrors)[0]?.[0] ?? "Không gửi được đơn hàng lúc này. Vui lòng thử lại hoặc gọi hotline." });
    } else if (action.kind === "consent") {
      cart.setDraft({ ...draft, consent: false });
      await loadOptions();
      window.setTimeout(() => showProblem(".order-acknowledge"), 60);
    } else if (action.kind === "conflict") {
      keys.forget(payload);
    }
    // network / unknown / rate-limited: sending the same order again reuses the same key.
  };

  const placeOrder = async () => {
    if (!options || pending) return;
    const result = validateOrderDraft(toOrderDraft(), options, getLimits(options));
    if (!result.valid || !result.value) {
      const fields = Object.keys(result.errors);
      const wrongLines = getLineErrors(result.errors, cart.lines.map((line) => line.key));
      if (Object.keys(wrongLines).length) { setLineErrors(wrongLines); window.setTimeout(() => showProblem(BROKEN_LINE), 60); }
      else if (result.errors.items) setFailure({ kind: "fields", message: result.errors.items[0], fieldErrors: {}, retryAfterSeconds: null });
      else if (fields.some((field) => TIME_FIELDS.includes(field))) openSheet("time", result.errors);
      else if (fields.some((field) => RECIPIENT_FIELDS.includes(field))) openSheet("recipient", result.errors);
      else setErrors(result.errors);
      return;
    }
    const attempt = keys.getAttempt(result.value);
    const open = readOpenOrder();
    // Đơn trước chưa rõ kết quả mà đơn này đã khác: gửi luôn có thể thành hai đơn, nên hỏi khách một lần.
    if (open && open.key !== attempt.key && failure?.kind !== "unsure") {
      setFailure({ kind: "unsure", fieldErrors: {}, retryAfterSeconds: null, message: `Đơn gửi lúc ${formatRecentTime(new Date(open.sent_at).toISOString())} có thể đã tới Hoa\u00a0Nam. Gọi hotline để kiểm tra, hoặc bấm “Vẫn đặt đơn này” để gửi thêm đơn mới.` });
      return;
    }
    // Ghi trước khi gửi: app bị tắt giữa chừng thì lần mở sau vẫn biết có một đơn đang treo.
    writeOpenOrder({ key: attempt.key, hash: hashOrder(getOrderFingerprint(attempt.payload)), items: attempt.payload.items.map((item) => item.product_id), sent_at: open?.key === attempt.key ? open.sent_at : Date.now() });
    setPending(true); setFailure(null); setRejected(null);
    try { await handleResult(await submission.retry(api, attempt.payload, attempt.key), attempt.payload, open?.key === attempt.key); }
    finally { setPending(false); }
  };

  const switchToQuote = () => {
    setSelectedItems(cart.lines.map((line) => ({ product_id: line.product.product_id, variant_id: line.variantId, quantity: line.quantity })));
    rememberSelectedProducts(cart.lines.map((line) => ({
      ...createProductSelectionSnapshot(line.product), ...(line.variantName ? { variant_name: line.variantName, price: line.unitPrice, unit: line.unit } : {}),
    })));
    // Khách đã điền ở giỏ thì không bắt gõ lại ở form tư vấn.
    setQuoteDraft({ ...quoteDraft, full_name: quoteDraft.full_name.trim() || draft.full_name, phone: quoteDraft.phone.trim() || draft.phone, note: quoteDraft.note.trim() || draft.note });
    // Yêu cầu tư vấn nhận ít loại hơn giỏ: nói ra phần chưa gửi, không bỏ bớt lặng lẽ.
    const left = new Set(cart.lines.map((line) => line.product.product_id)).size - quoteMax;
    if (left > 0) openSnackbar({ text: `Mỗi yêu cầu gồm tối đa ${quoteMax} sản phẩm, ${left} sản phẩm còn lại vẫn ở trong giỏ`, type: "default", icon: false, duration: 5000 });
    navigate("/quote", { animate: false });
  };

  const forgetSaved = () => {
    const undo = cart.forgetRecipient();
    // Khách chủ ý xóa: đóng tấm không được đưa thông tin cũ trở lại.
    beforeSheet.current = null;
    setErrors({});
    openSnackbar({ text: "Đã xóa thông tin nhận hàng đã lưu", type: "default", icon: false, duration: 5000, action: { text: "Hoàn tác", close: true, onClick: undo } });
  };

  const hotline = getPublicHotline(config);
  const { hotlineHref } = getContactTargets(config);
  // Mở đúng phiên bản của dòng này: giá và dải "Đang có … trong giỏ" khớp với giỏ.
  const openProduct = (line: CartLine) => navigate(`/products/${encodeURIComponent(line.product.slug)}${line.variantId ? `?variant_id=${encodeURIComponent(line.variantId)}` : ""}`, { animate: false });
  const sellableLines = cart.lines.filter((line) => !line.unavailable);
  const blocked = sellableLines.length < cart.lines.length;
  const appliedQuote = voucher.state.phase === "applied" ? voucher.state.quote : null;
  const fees = options ?? { shipping_fee: 0, free_shipping_from: null };
  const estimate = estimateOrderTotals(toOrderLines(sellableLines), options ? draft.fulfillment_method : "PICKUP", fees, appliedQuote);
  /** Phí nếu giao tận nơi, đã trừ mã đang dùng: để ghi đúng trên nút chọn cách nhận. */
  const deliveryFee = estimateOrderTotals(toOrderLines(sellableLines), "DELIVERY", fees, appliedQuote).shippingFee;
  /** Đơn lớn vẫn đặt được, nhưng không hứa trả khi nhận: Hoa Nam gọi chốt thanh toán. */
  const callPayment = needsPaymentCall(estimate, options?.confirm_payment_from);
  const quoteOnly = sellableLines.length > 0 && sellableLines.every((line) => line.unitPrice === null);
  const tierSaving = sellableLines.reduce((sum, line) => sum + getLineTierSaving(line), 0);
  const voucherChecking = Boolean(draft.voucher_code) && voucher.state.phase === "checking";
  const voucherProblem = draft.voucher_code && voucher.state.phase === "error" ? voucher.state : null;
  const voucherNeedless = voucherProblem?.shipping && options && !estimate.shippingFee
    ? `${draft.fulfillment_method === "PICKUP" ? "Nhận tại cửa hàng không mất phí giao\u00a0hàng" : "Đơn đã được miễn\u00a0phí giao\u00a0hàng"} nên chưa cần mã\u00a0${draft.voucher_code}.` : null;
  const voucherUnchecked = Boolean(voucherProblem?.failed);
  const voucherFailed = Boolean(voucherProblem) && !voucherUnchecked && !voucherNeedless;
  const pickupPoint = options?.pickup_points.find((point) => point.id === draft.pickup_point_id) ?? null;
  const invalid = (field: string) => Boolean(errors[field]?.length);
  const describedBy = (field: string) => invalid(field) ? `order-${field}-error` : undefined;

  const delivery = draft.fulfillment_method === "DELIVERY";
  // Đã có tên và số hợp lệ thì gọn thành một thẻ, bấm "Sửa" mới mở hai ô nhập.
  const contactReady = draft.full_name.trim().length >= 2 && !getVietnamesePhoneValidationError(draft.phone);
  const recipientReady = !editRecipient && !invalid("full_name") && !invalid("phone") && contactReady;
  const savedRecipient = cart.savedRecipient && draft.full_name === cart.savedRecipient.full_name && draft.phone === cart.savedRecipient.phone;
  // Danh sách tỉnh, phường còn đang tải thì chưa biết địa chỉ đủ hay thiếu: chờ, không báo thiếu nhầm.
  const placesLoading = delivery && provinces === "loading";
  const missing = !placesLoading && Object.keys(findErrors(RECIPIENT_FIELDS)).length > 0;
  const place = keepNames(delivery
    ? provinces === "failed" ? draft.address.trim() : [draft.address, draft.ward_name, draft.province_name].map((part) => part.trim()).filter(Boolean).join(", ")
    : [pickupPoint?.name, pickupPoint?.address].filter(Boolean).join(", "));
  const slotLabel = formatTimeRange(options?.time_slots.find((slot) => slot.code === draft.time_slot)?.label);
  const timeSlots = options ? getTimeSlots(options, draft.fulfillment_method, draft.pickup_point_id) : [];
  const optionsFailed = optionsState.phase === "error";
  // Chưa có tên và số thì biết ngay việc cần làm, không phải chờ tải xong mới mở nút.
  const asksRecipient = !contactReady || missing;
  const waiting = !asksRecipient && (optionsState.phase === "loading" || placesLoading || voucherChecking);
  const stopped = blocked || (voucherFailed && !asksRecipient);
  const paused = failure?.kind === "disabled";
  // Gửi lại đúng đơn cũ hay đơn vừa sửa đều qua một nút: cùng nội dung thì cùng khóa chống trùng.
  const canRetry = failure !== null && ["network", "unknown", "rate-limited"].includes(failure.kind);
  /** Nút không bao giờ im lặng: còn vướng chỗ nào thì đưa khách tới đúng chỗ đó. */
  const pressPlaceOrder = () => {
    if (pending || opening) return;
    if (paused) { switchToQuote(); return; }
    if (blocked) { showProblem(BROKEN_LINE); return; }
    if (optionsFailed) { void loadOptions(); return; }
    if (rejected) { openSheet(rejected.sheet, rejected.errors); return; }
    if (asksRecipient) { if (options) openSheet("recipient"); else setOpening(true); return; }
    if (waiting) return;
    if (voucherUnchecked) { voucher.recheck(); return; }
    if (voucherFailed) { showProblem(".voucher-row-wrap"); return; }
    if (!draft.consent) {
      setErrors({ consent: ["Tích ô đồng ý để đặt hàng."] });
      showProblem(".order-acknowledge");
      document.querySelector<HTMLElement>(".order-acknowledge input")?.focus({ preventScroll: true });
      return;
    }
    void placeOrder();
  };
  const placeLabel = pending ? "Đang gửi đơn…" : paused ? "Gửi yêu cầu tư vấn"
    : blocked ? "Đặt hàng"
      : optionsFailed ? "Thử lại"
        : rejected ? rejected.sheet === "time" ? "Sửa thời gian nhận" : "Sửa thông tin nhận hàng"
          : asksRecipient ? opening ? "Đang mở…" : "Điền thông tin nhận hàng"
            : canRetry || voucherUnchecked ? "Thử lại" : failure?.kind === "unsure" ? "Vẫn đặt đơn này" : "Đặt hàng";
  const placeButton = <button type="button" className="order-button order-place" aria-disabled={pending || opening || waiting || (stopped && !paused)} aria-busy={pending || opening} onClick={pressPlaceOrder}>
    <span>{placeLabel}</span>
    {placeLabel === "Đặt hàng" && !quoteOnly && sellableLines.length ? <b><AnimatedNumber value={estimate.total} format={formatOrderMoney} /></b> : null}
  </button>;
  /** Một câu ngay trên nút: vì sao chưa đặt được, hoặc đơn vừa gửi hỏng ở đâu. */
  const soldOut = cart.lines.filter((line) => line.unavailable && isPreorderAvailability(line.product.availability)).length;
  const blockedAs = !soldOut ? "ngừng bán" : soldOut === cart.lines.length - sellableLines.length ? "hết hàng" : "hết hàng và ngừng bán";
  const stopReason = failure ? failure.message
    : blocked ? `Bỏ sản phẩm ${blockedAs} khỏi giỏ để đặt hàng.`
      : optionsFailed ? "Chưa tải được cách nhận hàng. Vui lòng thử lại."
        : asksRecipient ? null
          : voucherUnchecked ? `Chưa kiểm tra được mã ${draft.voucher_code}.`
            : voucherFailed ? `Mã ${draft.voucher_code} chưa dùng được cho đơn này.` : null;
  const dropVoucher = !failure && !blocked && !optionsFailed && (voucherUnchecked || voucherFailed);
  const stopNote = stopReason ? <p className="order-stop" role="alert">{keepUnits(stopReason)}{dropVoucher ? <> <button type="button" className="stage-link" onClick={() => cart.setDraft((current) => ({ ...current, voucher_code: "" }))}>Bỏ mã</button></> : null}</p>
    : Object.keys(priceBefore).some((key) => sellableLines.some((line) => line.key === key)) ? <p className="order-stop order-stop--info" role="status">Giá vừa được cập nhật, vui lòng xem lại.</p> : null;
  const maxQuantity = options?.limits?.max_quantity ?? MAX_CART_QUANTITY;
  const editLine = (change: () => void) => { setFailure(null); setLineErrors({}); change(); };

  return <AppShell route={route} title="Giỏ hàng" titleId="order-cart-title" onBack={() => { if (!pending) goBack(); }} navigationLocked={pending}>
    <section className="order-screen order-screen--cart" aria-labelledby="order-cart-title">
      <div className="order-layout">
        <div className="order-main">
          {/* Đang gửi đơn thì cả danh sách khóa lại: số trên màn phải là số vừa gửi đi. */}
          <fieldset className="order-lock" disabled={pending}><ul className="cart-lines" aria-label="Sản phẩm trong giỏ">{cart.lines.map((line) => <CartRow key={line.key} line={line} error={lineErrors[line.key]} priceBefore={priceBefore[line.key]} max={maxQuantity} onOpen={() => openProduct(line)}
            onQuantity={(quantity) => editLine(() => cart.updateQuantity(line.key, quantity))} onRemove={() => editLine(() => actions?.remove(line))} />)}</ul></fieldset>

          {optionsState.phase === "loading" ? <RowSkeleton rows={4} label="Đang tải cách nhận hàng" />
            : !options ? <section className="order-rows-error" role="alert"><h2>Chưa tải được cách nhận hàng</h2><p>Vui lòng kiểm tra kết nối và thử lại.</p><button type="button" className="order-button order-button--secondary" onClick={() => void loadOptions()}>Thử lại</button></section>
            : <section className="order-rows" aria-label="Nhận hàng và thanh toán">
              <OrderRow id="recipient" icon={delivery ? "mapPin" : "store"} disabled={pending} missing={asksRecipient} problem={rejected?.sheet === "recipient" ? Object.values(rejected.errors)[0]?.[0] : undefined} action={contactReady ? "Đổi" : "Thêm"} onClick={() => openSheet("recipient", rejected?.sheet === "recipient" ? rejected.errors : {})}
                title={contactReady ? `${keepShortName(draft.full_name.trim())}, ${formatLocalPhone(draft.phone.trim())}` : "Người nhận và địa chỉ"}
                detail={contactReady ? missing ? delivery ? "Chưa đủ địa chỉ giao hàng" : "Chưa chọn điểm nhận hàng" : place : "Để Hoa\u00a0Nam giao hàng và gọi xác nhận"} />
              <OrderRow id="time" icon="clock" disabled={pending} action="Đổi" missing={!dateOptions.length} problem={rejected?.sheet === "time" ? Object.values(rejected.errors)[0]?.[0] : undefined} onClick={() => openSheet("time", rejected?.sheet === "time" ? rejected.errors : {})}
                title={draft.requested_date ? `${formatReceiveDate(draft.requested_date)}${slotLabel ? `, ${slotLabel}` : ""}` : "Chọn ngày nhận"}
                detail={!delivery ? "Nhận tại cửa hàng" : quoteOnly ? "Giao tận nơi" : `Giao tận nơi, ${estimate.shippingFee ? `phí ${formatOrderMoney(estimate.shippingFee)}` : "miễn phí"}`}
                extra={draft.note.trim() ? `Ghi chú: ${draft.note.trim()}` : undefined} />
              <VoucherRow state={voucher.state} code={draft.voucher_code ?? ""} items={voucherItems} method={draft.fulfillment_method} disabled={pending} needless={voucherNeedless} onRetry={voucher.recheck} onChange={(code) => { cart.setDraft((current) => ({ ...current, voucher_code: code })); setFailure(null); }} />
              <div className="order-row order-row--payment"><UiIcon name="banknote" size={22} />
                <span className="order-row__copy" aria-live="polite"><b>{callPayment ? "Hoa\u00a0Nam gọi chốt thanh toán" : delivery ? "Thanh toán khi nhận hàng" : "Thanh toán tại cửa hàng"}</b>
                  <small>{callPayment ? `Áp dụng cho đơn từ ${formatOrderMoney(options.confirm_payment_from ?? DEFAULT_CONFIRM_PAYMENT_FROM)}` : "Chưa cần trả trước"}</small></span></div>
            </section>}
        </div>

        <aside className="order-card order-summary" aria-label="Tóm tắt đơn hàng">
          {options && delivery && estimate.shippingFee && estimate.subtotal ? <FreeShippingBar subtotal={estimate.subtotal} freeShippingFrom={options.free_shipping_from} /> : null}
          {sellableLines.length ? <EstimateRows {...estimate} quoteOnly={quoteOnly} delivery={delivery} tierSaving={tierSaving} voucherCode={appliedQuote?.code ?? null} shippingDiscount={appliedQuote?.shipping_discount ?? 0}
            shippingNote={options ? null : optionsState.phase === "error" ? "Chưa tính được" : "Đang tính…"} /> : null}
          {options?.checkout_note ? <p className="order-muted-note">{options.checkout_note}</p> : null}
          <label className="order-acknowledge"><input type="checkbox" checked={draft.consent} disabled={pending} aria-invalid={invalid("consent")} aria-describedby={describedBy("consent")} onChange={(event) => update("consent", event.target.checked)} /><span>{delivery ? "Tôi đồng ý để Hoa\u00a0Nam dùng họ tên, số điện thoại và địa chỉ để xử lý và giao đơn hàng này." : "Tôi đồng ý để Hoa\u00a0Nam dùng họ tên và số điện thoại để xử lý đơn hàng này."}</span></label>
          <FieldError id="consent" errors={errors} />
          {/* Đứng ngoài ô đồng ý: chạm lệch vào chữ không tự tích đồng ý. */}
          <button type="button" className="stage-link order-policy" onClick={() => setPolicyOpen(true)}>Xem chính sách dữ liệu</button>
          {stopNote}
          {placeButton}
          <OrderHelpLine hotline={hotline} hotlineHref={hotlineHref} />
        </aside>
      </div>
      {/* Ngoài khung hai cột: máy bảng cũng có trọn một hàng, khung tóm tắt dính không đè lên. */}
      <CartSuggestions lines={cart.lines} locked={pending} />
      {/* Điện thoại dùng thanh này, máy tính bảng dùng nút trong Tóm tắt: CSS chỉ hiện một nút. */}
      <div className="order-sticky-bar order-sticky-bar--single">
        {stopNote ?? (placeLabel === "Đặt hàng" && (estimate.hasUnpricedItems || callPayment) ? <p className="order-stop order-stop--info">{callPayment ? `Hoa\u00a0Nam sẽ gọi để ${estimate.hasUnpricedItems ? "báo giá và " : ""}chốt thanh toán.` : quoteOnly ? "Hoa\u00a0Nam sẽ báo giá khi xác nhận đơn." : "Chưa gồm sản phẩm chờ báo giá."}</p> : null)}
        {placeButton}
      </div>
    </section>

    <PrivacySheet open={policyOpen} policyUrl={config?.privacy_policy_url} onClose={() => setPolicyOpen(false)} />
    {shownSheet === "recipient" && options ? <BottomSheet className="order-form-sheet" title="Thông tin nhận hàng" closing={sheetClosing} formRef={formRef} onSubmit={submitSheet} onClose={cancelSheet}
      foot={<button type="submit" className="order-button">Xong</button>}>
          <fieldset className="method-switch" aria-invalid={invalid("fulfillment_method")}><legend className="sr-only">Cách nhận hàng</legend>
            {options.methods.filter((method) => method.enabled).map((method) => <label key={method.code}>
              <input type="radio" name="fulfillment_method" value={method.code} checked={draft.fulfillment_method === method.code} onChange={() => update("fulfillment_method", method.code)} />
              <span>{method.code === "DELIVERY"
                ? <><b>Giao tận nơi</b><small>{deliveryFee ? `Phí ${formatOrderMoney(deliveryFee)}` : "Miễn phí đơn này"}</small></>
                : <><b>Nhận tại cửa hàng</b><small>Miễn phí</small></>}</span>
            </label>)}
          </fieldset>
          <FieldError id="fulfillment_method" errors={errors} />

          <section className="form-block" aria-label="Người nhận">
            {recipientReady ? <div className="recipient-card">
              <span className="recipient-card__icon"><UiIcon name="user" size={24} /></span>
              <span className="recipient-card__copy"><b>{draft.full_name}</b><small>{formatLocalPhone(draft.phone)}</small></span>
              <button type="button" className="stage-link" aria-label="Sửa người nhận" onClick={() => {
                // iPhone chỉ bật bàn phím khi ô được chọn ngay trong cú chạm: dựng ô xong là chọn luôn.
                flushSync(() => setEditRecipient(true));
                document.getElementById("order-full_name")?.focus();
              }}>Sửa</button>
            </div> : <h3>Người nhận</h3>}
            {savedRecipient ? null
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
                <input id="order-full_name" name="full_name" autoComplete="name" placeholder="Tên người nhận" maxLength={INPUT_LIMITS.fullName} autoCapitalize="words" value={draft.full_name} required aria-invalid={invalid("full_name")} aria-describedby={describedBy("full_name")} onFocus={() => setEditRecipient(true)} onChange={(event) => update("full_name", typeName(event.target.value))} /><FieldCount value={draft.full_name} max={INPUT_LIMITS.fullName} /></div>
              <FieldError id="full_name" errors={errors} />
              <div className="st-field"><label htmlFor="order-phone">Số điện thoại <span aria-hidden="true">*</span></label>
                <input id="order-phone" name="phone" type="tel" autoComplete="tel" inputMode="tel" placeholder={PHONE_EXAMPLE} maxLength={INPUT_LIMITS.phone} value={draft.phone} required aria-invalid={invalid("phone")} aria-describedby={describedBy("phone")} onFocus={() => setEditRecipient(true)} onChange={(event) => update("phone", typePhone(event.target.value))} /></div>
              <FieldError id="phone" errors={errors} />
            </>}
          </section>

          {draft.fulfillment_method === "DELIVERY" ? <section className="form-block" aria-labelledby="order-address-title">
            <h3 id="order-address-title">Địa chỉ giao hàng</h3>
            {structured ? <>
              <div className={`st-field${provinces === "loading" ? " is-disabled" : ""}`}><label htmlFor="order-province_code">Tỉnh, thành phố <span aria-hidden="true">*</span></label>
                {provinces === "loading" ? <input id="order-province_code" value={draft.province_name} placeholder="Đang tải tỉnh, thành phố…" disabled readOnly aria-busy="true" />
                  : <LocationPicker id="order-province_code" label="Chọn tỉnh, thành phố" placeholder="Chọn tỉnh, thành phố" items={provinces} value={draft.province_name} popular={POPULAR_PROVINCES} total="tỉnh, thành phố"
                  invalid={invalid("province_code")} describedBy={describedBy("province_code")} onSelect={(province) => {
                    cart.setDraft({ ...draft, province_code: province.code, province_name: province.name, ward_name: draft.province_code === province.code ? draft.ward_name : "" });
                    setErrors((current) => { const next = { ...current }; delete next.province_code; delete next.ward_name; return next; });
                    setFailure(null);
                  }} />}</div>
              <FieldError id="province_code" errors={errors} />
              <div className={`st-field${draft.province_code && !wardsLoading ? "" : " is-disabled"}`}><label htmlFor="order-ward_name">Phường, xã <span aria-hidden="true">*</span></label>
                {wards.length
                  ? <LocationPicker id="order-ward_name" label="Chọn phường, xã" placeholder="Chọn phường, xã" items={wards} value={draft.ward_name} total="phường, xã"
                    context={{ name: draft.province_name, onChange: () => document.getElementById("order-province_code")?.click() }}
                    note="Từ 01/07/2025 địa chỉ mới không còn quận, huyện. Chỉ cần chọn phường hoặc xã."
                    invalid={invalid("ward_name")} describedBy={describedBy("ward_name")} onSelect={(ward) => update("ward_name", ward.name)} />
                  : <input id="order-ward_name" name="ward_name" autoComplete="address-level2" maxLength={INPUT_LIMITS.ward} disabled={!draft.province_code || wardsLoading} placeholder={!draft.province_code ? "Chọn tỉnh, thành phố trước" : wardsLoading ? "Đang tải phường, xã…" : "Nhập tên phường, xã"} value={draft.ward_name} aria-invalid={invalid("ward_name")} aria-describedby={describedBy("ward_name")} onChange={(event) => update("ward_name", limitTyping(event.target.value, INPUT_LIMITS.ward))} />}</div>
              <FieldError id="ward_name" errors={errors} />
              <div className="st-field"><label htmlFor="order-address">Số nhà, tên đường <span aria-hidden="true">*</span></label>
                <input id="order-address" name="address" autoComplete="address-line1" placeholder="Ví dụ 12 Lê Lợi" maxLength={INPUT_LIMITS.street} value={draft.address} aria-invalid={invalid("address")} aria-describedby={describedBy("address")} onChange={(event) => update("address", limitTyping(event.target.value, INPUT_LIMITS.street))} /><FieldCount value={draft.address} max={INPUT_LIMITS.street} /></div>
              <FieldError id="address" errors={errors} />
            </> : provinces === "failed" ? <>
              <div className="st-field"><label htmlFor="order-address">Địa chỉ nhận hàng <span aria-hidden="true">*</span></label>
                <textarea id="order-address" name="address" autoComplete="street-address" rows={3} placeholder="Số nhà, đường, phường xã, tỉnh thành" maxLength={INPUT_LIMITS.freeAddress} value={draft.address} required aria-invalid={invalid("address")} aria-describedby={describedBy("address")} onChange={(event) => update("address", limitTyping(event.target.value, INPUT_LIMITS.freeAddress))} /><FieldCount value={draft.address} max={INPUT_LIMITS.freeAddress} /></div>
              <FieldError id="address" errors={errors} />
            </> : null}
          </section> : <section className="form-block"><fieldset className="order-delivery" aria-invalid={invalid("pickup_point_id")}><legend>Điểm nhận hàng</legend>
            {options.pickup_points.map((point) => <label key={point.id}>
              <input type="radio" name="pickup_point_id" value={point.id} checked={draft.pickup_point_id === point.id} onChange={() => update("pickup_point_id", point.id)} />
              <span><b>{keepNames(point.name)}</b><small>{keepNames(point.address)}{point.open_time && point.close_time ? <><br />Mở cửa {point.open_time}–{point.close_time}</> : null}</small></span>
            </label>)}
          </fieldset>{pickupPoint ? <StoreMapCard key={pickupPoint.id} name={pickupPoint.name} address={pickupPoint.address} mapsUrl={pickupPoint.maps_url} /> : null}<FieldError id="pickup_point_id" errors={errors} /></section>}
          <label className="order-remember"><input type="checkbox" checked={cart.rememberRecipient} onChange={(event) => cart.setRememberRecipient(event.target.checked)} /><span><b>Lưu thông tin cho lần đặt sau</b><small>Chỉ lưu trên điện thoại này.</small></span></label>
          {cart.savedRecipient ? <button type="button" className="stage-link order-forget" onClick={forgetSaved}>Xóa thông tin đã lưu</button> : null}
    </BottomSheet> : null}

    {shownSheet === "time" && options ? <BottomSheet className="order-form-sheet" title="Thời gian nhận" closing={sheetClosing} formRef={formRef} onSubmit={submitSheet} onClose={cancelSheet}
      foot={<button type="submit" className="order-button">Xong</button>}>
      {dateOptions.length ? <ChipChoice id="order-requested_date" name="requested_date" legend="Ngày nhận" value={draft.requested_date} options={dateOptions.map((date) => ({ value: date, label: shortDate(date) }))} invalid={invalid("requested_date")} describedBy={describedBy("requested_date")} onChange={(value) => update("requested_date", value)} />
        : <p className="order-field-error">Không có ngày nhận phù hợp. Hãy chọn cách nhận khác.</p>}
      <FieldError id="requested_date" errors={errors} />
      {timeSlots.length ? <>
        <ChipChoice wrap id="order-time_slot" name="time_slot" legend="Khung giờ" value={draft.time_slot} options={timeSlots.map((slot) => ({ value: slot.code, label: formatTimeRange(slot.label) }))} invalid={invalid("time_slot")} describedBy={describedBy("time_slot")} onChange={(value) => update("time_slot", value)} />
        <FieldError id="time_slot" errors={errors} />
      </> : null}
      <section className="form-block" aria-label="Ghi chú">
        <div className="st-field"><label htmlFor="order-note">Ghi chú (không bắt buộc)</label>
          <textarea id="order-note" name="note" rows={2} maxLength={INPUT_LIMITS.note} placeholder="Lưu ý cho đơn hàng" value={draft.note} aria-invalid={invalid("note")} onChange={(event) => update("note", limitTyping(event.target.value, INPUT_LIMITS.note))} /><FieldCount value={draft.note} max={INPUT_LIMITS.note} /></div>
        <FieldError id="note" errors={errors} />
      </section>
    </BottomSheet> : null}
  </AppShell>;
};
