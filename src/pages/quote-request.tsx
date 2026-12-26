import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useParams } from "zmp-ui";
import { formatLocalPhone, INPUT_LIMITS, limitTyping, PHONE_ERROR, PHONE_EXAMPLE, typeName, typePhone } from "@/validation/text-input";
import { CopyCode } from "@/components/copy-code";
import { FieldCount } from "@/components/field-count";
import { useBack, useNavigate } from "@/motion/nav";

import { getProductDisplayName, getVisibleVariants, isEligiblePublicProduct, isPreorderAvailability, visibleText } from "@/catalogue/catalogue-utils";
import { PREORDER_PROMISE } from "@/catalogue/preorder-promise";
import { createProductSelectionSnapshot, getProductModelLabel } from "@/catalogue/product-identity";
import { CatalogueSkeleton, RowSkeleton } from "@/components/catalogue/catalogue-feedback";
import { PublicImage } from "@/components/catalogue/public-image";
import { AppShell } from "@/components/app-shell";
import { BottomSheet, useLingering } from "@/components/bottom-sheet";
import { SystemStatePanel } from "@/components/system-state-panel";
import { UiIcon } from "@/components/ui-icon";
import { OrderPrice, OrderQuantity } from "@/components/order-controls";
import { ZaloAutofill } from "@/components/zalo-autofill";
import { useProductDetail, useRelatedProducts } from "@/hooks/use-product-detail";
import { useLibraryProducts } from "@/hooks/use-library-products";
import { expectsOrdering } from "@/config/ordering";
import { getFoundationRoute } from "@/routes";
import { createQuoteSubmissionGuard, getShortRequestId, getVietnamesePhoneValidationError, QuoteDraftInput, validateQuoteDraft } from "@/services/quote-service";
import { useAppContext } from "@/state/app-context";
import { useOrderCart } from "@/state/order-context";
import { QuoteRamDraft, useQuoteWorkflow } from "@/state/quote-workflow-context";
import { getSystemStateForFailure } from "@/state/system-state";
import { createSafeFailure, formatRetryWait } from "@/services/api-client";
import { toTelHref } from "@/services/contact-config";
import { getSupportHotline } from "@/services/floating-support-config";
import { openDeviceDialer } from "@/services/phone-dialer";
import { formatUnitPrice } from "@/order/cart-model";
import { ApiFailure, ProductCardDto, QuoteRequestInput, VariantDto, isApiSuccess } from "@/types/public-api";

const route = getFoundationRoute("quote-request");

interface AcceptedQuote { visit: string; requestId: string; preorder: boolean; phone: string; title: string; goods: { id: string; name: string; detail: string; quantity: number | null }[] }
/**
 * Yêu cầu vừa gửi, theo đúng lượt mở trang (`location.key`). Rời màn thành công rồi bấm Back thì vẫn là
 * màn thành công, không hiện lại form đầy đủ dữ liệu khiến khách tưởng chưa gửi được và gửi lần nữa.
 */
let lastAccepted: AcceptedQuote | null = null;
/** Lượt mở form trống gần nhất. Chọn máy xong rồi bấm Back về đúng lượt đó thì phải còn các máy vừa chọn. */
let cleanVisit: string | null = null;

/** Gửi không được: nói rõ nội dung vẫn còn và phải làm gì tiếp, không dùng câu của lúc tải trang. */
const describeSendFailure = (failure: ApiFailure): string => {
  const seconds = Number(failure.meta.retry_after_seconds);
  switch (failure.error_code) {
    case "RATE_LIMITED":
    case "RATE_LIMIT_EXCEEDED":
      return `Bạn thao tác hơi nhanh. Vui lòng thử lại sau ${Number.isFinite(seconds) && seconds > 0 ? formatRetryWait(seconds) : "ít phút"}.`;
    case "VALIDATION_ERROR":
    case "VALIDATION_FAILED":
      return "Thông tin chưa hợp lệ. Vui lòng xem lại các ô báo đỏ.";
    default:
      return "Chưa gửi được yêu cầu. Nội dung bạn nhập vẫn còn, bấm “Gửi lại”.";
  }
};
const inputError = (errors: Record<string, string[]>, field: string): string | null => errors[field]?.[0] ?? null;
const quoteFieldError = (errors: Record<string, string[]>, field: string, value = ""): string | null => {
  if (!inputError(errors, field)) return null;
  if (field === "full_name") return "Vui lòng nhập họ và tên.";
  // Ô còn trống thì nhắc nhập, đã gõ mà sai mới giải thích định dạng.
  if (field === "phone") return value.trim() ? PHONE_ERROR : "Vui lòng nhập số điện thoại.";
  if (field === "items") return "Vui lòng chọn ít nhất một sản phẩm.";
  return inputError(errors, field);
};

const QuoteRequestPage = () => {
  const { slug } = useParams<{ slug: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  // Chưa bật đặt hàng thì khách chỉ xem và gửi yêu cầu, không "mua sắm" trong app.
  const cart = useOrderCart();
  const { api, config, phase, systemState, refresh, loadConfig, catalogueGeneration } = useAppContext();
  const ordering = cart !== null || (!config && expectsOrdering());
  const hotline = getSupportHotline(config);
  const detail = useProductDetail(api, slug);
  const {
    selectedItems,
    selectedProductSnapshots,
    setSelectedItems,
    removeSelectedItem,
    rememberSelectedProducts,
    draft: savedDraft,
    setDraft,
    addReceipt,
    maxItems,
    maxQuantity,
    idempotencyKeys,
  } = useQuoteWorkflow();
  const [form, setForm] = useState<QuoteRamDraft>(savedDraft);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [submitting, setSubmitting] = useState(false);
  const [responseFailure, setResponseFailure] = useState<ApiFailure | null>(null);
  // Khách bấm Gửi khi app còn đang hỏi lại các máy đã chọn: nhớ cú bấm, hỏi xong thì gửi luôn.
  const [sendWhenChecked, setSendWhenChecked] = useState(false);
  const failedBefore = useRef<ApiFailure | null>(null);
  const [accepted, setAccepted] = useState<AcceptedQuote | null>(() => (lastAccepted?.visit === location.key ? lastAccepted : null));
  const successRef = useRef<HTMLHeadingElement>(null);
  const [privacyInfoOpen, setPrivacyInfoOpen] = useState(false);
  const [privacyShown, privacyClosing] = useLingering(privacyInfoOpen || null);
  const guard = useRef(createQuoteSubmissionGuard());
  const retryAttempt = useRef<{ payload: QuoteRequestInput; idempotencyKey: string } | null>(null);
  const query = new URLSearchParams(location.search);
  const selectedVariantId = query.get("variant_id");
  const isDirectContactQuote = !slug && query.get("source") === "contact";
  // "Tư vấn thông số" ở trang chi tiết: chỉ hỏi, kể cả khi máy đang là hàng đặt trước.
  const adviceOnly = query.get("topic") === "advice";
  // "Nhận báo giá" ở tab Hỗ trợ: khách mua số lượng lớn, nên mỗi máy có ô số lượng.
  const bulkQuote = query.get("topic") === "bulk";
  // Contact and the header plane are the explicit direct-form exceptions.
  // They start clean rather than reviving an earlier product selection.
  const goBack = useBack(isDirectContactQuote ? "/contact" : "/selection");
  const isLegacyQuoteEntry = Boolean(slug);
  const startsClean = isDirectContactQuote && cleanVisit !== location.key;
  const quoteItems = startsClean ? [] : selectedItems;
  const variants = useMemo(() => getVisibleVariants(detail.product?.variants), [detail.product?.variants]);
  const selectedVariant: VariantDto | null = variants.find((variant) => variant.variant_id === selectedVariantId) ?? variants[0] ?? null;
  // Quote selection is RAM-only. A successful missing_ids result must not
  // mutate it silently; the customer explicitly removes an unavailable item.
  const ignoreMissingSelectionIds = useCallback(() => undefined, []);
  const selectedProducts = useLibraryProducts(api, quoteItems.map((item) => item.product_id), ignoreMissingSelectionIds, catalogueGeneration);

  // Máy chủ trả lời rồi mà thiếu máy nào thì máy đó đã ngừng bán. Chưa hỏi được thì chưa kết luận gì.
  const checked = selectedProducts.phase === "ready" && !selectedProducts.failure;
  const isGone = (productId: string) => checked && !selectedProducts.products.some((product) => product.product_id === productId);

  useEffect(() => setForm(savedDraft), [savedDraft]);

  useEffect(() => {
    if (!startsClean) return;
    cleanVisit = location.key;
    setSelectedItems([]);
  }, [location.key, setSelectedItems, startsClean]);

  // Màn thành công thay chỗ form ngay trên cùng một trang: phải về đầu trang, nếu không dấu tích nằm khuất phía trên.
  useEffect(() => {
    if (!accepted) return;
    const heading = successRef.current;
    const page = heading?.closest<HTMLElement>(".hn-page");
    if (page) page.scrollTop = 0;
    heading?.focus({ preventScroll: true });
  }, [accepted]);

  useEffect(() => {
    if (!slug || !detail.product || !isEligiblePublicProduct(detail.product)) return;
    // Preserve the product/variant on legacy Detail → Quote links, then send
    // the customer to the same review step used by product-originated CTAs.
    setSelectedItems([{ product_id: detail.product.product_id, variant_id: selectedVariant?.variant_id ?? null, quantity: null }]);
    rememberSelectedProducts([createProductSelectionSnapshot(detail.product)]);
    navigate("/selection", { animate: false, replace: true });
  }, [detail.product, navigate, rememberSelectedProducts, selectedVariant?.variant_id, setSelectedItems, slug]);

  const update = (field: keyof QuoteRamDraft, value: string | boolean) => {
    const next = { ...form, [field]: value } as QuoteRamDraft;
    setForm(next);
    setDraft(next);
    setFieldErrors((current) => ({ ...current, [field]: [] }));
    setResponseFailure(null);
    retryAttempt.current = null;
  };

  // Out-of-stock picks: live availability, or the "Đặt trước" entry point
  // (covers a PREORDER SKU of an otherwise IN_STOCK product).
  const preorderLabels = adviceOnly ? [] : quoteItems.flatMap((item) => {
    const product = selectedProducts.products.find((candidate) => candidate.product_id === item.product_id);
    const snapshot = selectedProductSnapshots.find((candidate) => candidate.product_id === item.product_id);
    const preorder = snapshot?.preorder === true || (product ? isPreorderAvailability(product.availability) : false);
    const label = product ? getProductModelLabel(product) : snapshot ? getProductModelLabel(snapshot) : null;
    // Nhân viên đọc ghi chú phải biết khách đặt phiên bản nào.
    return preorder && label ? [item.variant_id && snapshot?.variant_name ? `${label} - ${snapshot.variant_name}` : label] : [];
  });
  // Mọi sản phẩm đều là đặt trước (vào từ nút "Đặt trước"): đổi lời cho đúng việc khách đang làm.
  const preorderFlow = quoteItems.length > 0 && preorderLabels.length === quoteItems.length;
  // Đã bật đặt hàng thì đơn đi qua giỏ; form này chỉ còn để hỏi/tư vấn. Vào từ nút "Gửi yêu cầu tư vấn" cũng vậy.
  const consultFlow = !preorderFlow && (ordering || isDirectContactQuote || adviceOnly);
  const submitLabel = bulkQuote && !preorderFlow ? "Gửi yêu cầu báo giá" : consultFlow ? "Gửi yêu cầu tư vấn" : "Gửi yêu cầu đặt hàng";
  // Có bộ − số + thì gửi đúng con số đang hiện, kể cả khi khách để nguyên 1.
  const counted = bulkQuote || (preorderFlow && ordering);
  // Đang hết hàng thì gợi ý vài máy cùng loại đang có sẵn.
  const related = useRelatedProducts(api, preorderFlow ? selectedProducts.products[0]?.slug : undefined);
  const alternatives = related.products.filter((product) => product.availability === "IN_STOCK").slice(0, 3);
  const draft: QuoteDraftInput = {
    preorder_labels: preorderLabels,
    items: counted ? quoteItems.map((item) => ({ ...item, quantity: item.quantity ?? 1 })) : quoteItems,
    full_name: form.full_name,
    phone: form.phone,
    note: form.note,
    // The disclosure is shown directly above the submit action. Sending the
    // request is the affirmative action recorded by the existing API contract;
    // the reference form intentionally has no separate consent checkbox.
    consent: true,
    privacy_version: config?.privacy_version ?? "",
  };

  // Tên trước, mã sau, cùng thứ tự với thẻ sản phẩm và giỏ hàng.
  const quoteRows = quoteItems.map((item) => {
    const product = selectedProducts.products.find((candidate) => candidate.product_id === item.product_id);
    const snapshot = selectedProductSnapshots.find((candidate) => candidate.product_id === item.product_id);
    const known = product ?? snapshot;
    const variant = item.variant_id && snapshot?.variant_name ? snapshot : null;
    const code = known ? getProductModelLabel(known) : null;
    const name = (product ? getProductDisplayName(product) : visibleText(known?.name)) ?? code
      ?? (selectedProducts.phase === "loading" ? "Đang kiểm tra sản phẩm…" : "Sản phẩm đã chọn");
    return {
      id: item.product_id, product, name, quantity: item.quantity ?? 1, gone: isGone(item.product_id),
      detail: [code === name ? null : code, variant?.variant_name].filter(Boolean).join(", "),
      title: variant ? `${name}, ${variant.variant_name}` : name,
      price: variant ? variant.price : product?.price, unit: (variant ? variant.unit : product?.unit) ?? "chiếc",
    };
  });

  const submitAttempt = async (
    attempt: { payload: QuoteRequestInput; idempotencyKey: string },
    mode: "new" | "retry" = "new",
  ) => {
    setSubmitting(true);
    setResponseFailure(null);
    const response = mode === "retry"
      ? await guard.current.retry(api, attempt.payload, attempt.idempotencyKey)
      : await guard.current.submit(api, attempt.payload, attempt.idempotencyKey, { maxItems, maxQuantity });
    setSubmitting(false);
    if (isApiSuccess(response) && response.data.status === "RECEIVED" && response.data.request_id) {
      retryAttempt.current = null;
      // Đã nhận xong: khách chủ ý gửi thêm một yêu cầu giống vậy thì vẫn được.
      idempotencyKeys.forget(attempt.payload);
      addReceipt({
        request_id: response.data.request_id,
        status: response.data.status,
        sent_at: new Date().toISOString(),
        kind: preorderFlow ? "preorder" : bulkQuote ? "bulk" : consultFlow ? "advice" : "order",
        items: attempt.payload.items,
        products: attempt.payload.items.map((item) => {
          const product = selectedProducts.products.find((candidate) => candidate.product_id === item.product_id)
            ?? selectedProductSnapshots.find((candidate) => candidate.product_id === item.product_id);
          const variantName = item.variant_id ? selectedProductSnapshots.find((candidate) => candidate.product_id === item.product_id)?.variant_name : undefined;
          return product
            ? { ...createProductSelectionSnapshot(product), ...(variantName ? { variant_name: variantName } : {}) }
            : { product_id: item.product_id, name: "Sản phẩm đã chọn", model: null };
        }),
      });
      lastAccepted = {
        visit: location.key, requestId: response.data.request_id, preorder: preorderFlow, phone: attempt.payload.phone,
        title: preorderFlow ? "Đã đăng ký đặt trước" : bulkQuote ? "Đã nhận yêu cầu báo giá" : consultFlow ? "Đã tiếp nhận yêu cầu tư vấn" : "Đã nhận yêu cầu đặt hàng",
        goods: quoteRows.map((row) => ({ id: row.id, name: row.name, detail: row.detail, quantity: counted ? row.quantity : null })),
      };
      setAccepted(lastAccepted);
      // Yêu cầu này đã xong: lần sau mở form chỉ còn tên và số điện thoại, không gửi trùng món cũ.
      setSelectedItems([]);
      setDraft({ ...form, note: "" });
      return;
    }
    if (!isApiSuccess(response)) {
      if (response.errors) setFieldErrors(response.errors);
      if (response.error_code === "IDEMPOTENCY_CONFLICT") idempotencyKeys.forget(attempt.payload);
      setResponseFailure(response);
    }
  };

  const cannotSend = () => { setSubmitting(false); setResponseFailure(createSafeFailure("UPSTREAM_UNAVAILABLE", { transport_error: true })); };
  const send = async () => {
    if (submitting || accepted) return;
    // Chưa tải được cấu hình thì vẫn kiểm tra các ô ngay, phiên bản chính sách hỏi lại ở dưới.
    const validation = validateQuoteDraft({ ...draft, privacy_version: draft.privacy_version || "pending" }, { maxItems, maxQuantity });
    setFieldErrors(validation.errors);
    if (!validation.valid) {
      // Ô lỗi có thể nằm ngoài màn hình (nút gửi ở cuối form): đưa ô lỗi đầu tiên vào giữa màn và đặt con trỏ.
      window.requestAnimationFrame(() => {
        const invalid = document.querySelector<HTMLElement>('.lead-form [aria-invalid="true"]');
        invalid?.scrollIntoView({ block: "center", behavior: "smooth" });
        invalid?.focus({ preventScroll: true });
      });
    }
    if (validation.valid && goneRows.length) document.querySelector(".quote-goods__gone")?.scrollIntoView({ block: "center", behavior: "smooth" });
    if (!validation.valid || !validation.value || goneRows.length) return;
    if (!selectedProductsReady) {
      // Đang hỏi thì chờ; lần hỏi trước hỏng thì hỏi lại rồi mới gửi.
      setResponseFailure(null);
      setSendWhenChecked(true);
      failedBefore.current = selectedProducts.failure;
      if (selectedProducts.failure) selectedProducts.reload();
      return;
    }
    let privacyVersion = draft.privacy_version;
    if (!privacyVersion) {
      setSubmitting(true);
      setResponseFailure(null);
      privacyVersion = (await loadConfig())?.privacy_version ?? "";
      if (!privacyVersion) { cannotSend(); return; }
    }
    const payload = { ...validation.value, privacy_version: privacyVersion };
    // Cùng nội dung thì cùng khóa chống trùng, nên "Gửi lại" không tạo thêm yêu cầu.
    const attempt = { payload, idempotencyKey: idempotencyKeys.getKey(payload) };
    const again = retryAttempt.current?.idempotencyKey === attempt.idempotencyKey;
    retryAttempt.current = attempt;
    await submitAttempt(attempt, again ? "retry" : "new");
  };
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); if (!sendWhenChecked) void send(); };

  const snapshotsCoverSelection = quoteItems.every((item) => selectedProductSnapshots.some((product) => product.product_id === item.product_id));
  const goneRows = quoteRows.filter((row) => row.gone);
  // A successful ID lookup is authoritative: missing records must still be
  // removed by the customer. Snapshots only bridge transient transport errors
  // after Compare, never make an unavailable product appear valid.
  const selectedProductsReady = selectedProducts.phase === "ready" && !goneRows.length && (!selectedProducts.failure || snapshotsCoverSelection);
  const sendRef = useRef(send);
  sendRef.current = send;
  useEffect(() => {
    // Lỗi còn nguyên từ trước cú bấm nghĩa là lần hỏi lại chưa bắt đầu.
    if (!sendWhenChecked || selectedProducts.phase === "loading" || (selectedProducts.failure && selectedProducts.failure === failedBefore.current)) return;
    setSendWhenChecked(false);
    if (selectedProductsReady) void sendRef.current();
    // Có máy ngừng bán thì lời báo ngay trên nút đã nói; hỏi lại vẫn hỏng thì báo chưa gửi được.
    else if (selectedProducts.failure) setResponseFailure(selectedProducts.failure);
  }, [selectedProducts.failure, selectedProducts.phase, selectedProductsReady, sendWhenChecked]);

  const stage = { route, title: preorderFlow ? "Đặt trước" : bulkQuote ? "Nhận báo giá" : submitLabel, titleId: "quote-screen-title", onBack: goBack };
  if (phase === "loading") return <AppShell {...stage}><RowSkeleton rows={4} /></AppShell>;
  if (systemState) return <AppShell {...stage}><SystemStatePanel state={systemState} onRetry={refresh} /></AppShell>;
  if (slug && detail.phase === "loading") return <AppShell {...stage}><CatalogueSkeleton cards={1} /></AppShell>;
  if (slug && (!detail.product || detail.failure || !isEligiblePublicProduct(detail.product))) {
    return <AppShell {...stage}><SystemStatePanel state={detail.failure ? getSystemStateForFailure(detail.failure) : { kind: "unavailable", title: "Sản phẩm này đã ngừng bán", message: "Bạn có thể xem sản phẩm khác hoặc gọi Hoa\u00a0Nam để được tư vấn." }} onRetry={detail.reload} /></AppShell>;
  }
  if (isLegacyQuoteEntry) return <AppShell {...stage}><CatalogueSkeleton cards={1} /></AppShell>;

  if (accepted) {
    return <AppShell route={route} head={<header className="stage-head stage-head--success" role="status">
      <span className="order-success__check"><UiIcon name="check" size={34} strokeWidth={2.6} /></span>
      <h1 ref={successRef} tabIndex={-1}>{accepted.title}</h1>
      <p>{accepted.preorder ? `${PREORDER_PROMISE}.` : "Hoa\u00a0Nam sẽ gọi lại cho bạn theo số điện thoại dưới đây."}</p>
    </header>}>
      <section className="lead-success" aria-live="polite">
        <dl className="lead-success__facts">
          <div><dt>Số điện thoại</dt><dd>{formatLocalPhone(accepted.phone)}</dd></div>
        </dl>
        {accepted.goods.length ? <ul className="quote-goods quote-goods--sent" aria-label={accepted.preorder ? "Sản phẩm đặt trước" : "Sản phẩm trong yêu cầu"}>{accepted.goods.map((item) => <li key={item.id}>
          <span className="pick-row__copy"><strong>{item.name}</strong>{item.detail ? <small>{item.detail}</small> : null}</span>
          {item.quantity ? <b>× {item.quantity.toLocaleString("vi-VN")}</b> : null}
        </li>)}</ul> : null}
        <CopyCode label="Mã yêu cầu" code={accepted.requestId} short={getShortRequestId(accepted.requestId)} />
        <p className="versus__note">Hãy lưu mã này. Đóng app thì danh sách “Yêu cầu đã gửi” sẽ trống.</p>
        <button type="button" className="order-button" onClick={() => navigate("/products", { animate: false })}>{ordering ? "Tiếp tục mua sắm" : "Xem thêm sản phẩm"}</button>
        <button type="button" className="order-button order-button--secondary" onClick={() => navigate("/requests", { animate: false })}>Xem yêu cầu đã gửi</button>
      </section>
    </AppShell>;
  }

  const quantityOf = (row: { id: string; name: string; quantity: number }) => <OrderQuantity quantity={row.quantity} label={row.name}
    onChange={(quantity) => setSelectedItems(quoteItems.map((entry) => entry.product_id === row.id ? { ...entry, quantity: Math.min(quantity, maxQuantity ?? quantity) } : entry))} />;
  // Chỗ của ảnh có sẵn từ đầu nên tên không nhảy khi ảnh tới.
  const photoOf = (row: { id: string; product?: ProductCardDto }) => row.product ? <PublicImage media={row.product.cover_media} alt="" className="pick-row__image" />
    : selectedProducts.phase === "loading" ? <span className="public-image is-loading pick-row__image" aria-hidden="true" /> : <PublicImage media={null} alt="" className="pick-row__image" />;
  const stoppedOf = (row: { id: string; name: string }) => <span className="quote-goods__gone">Đã ngừng bán
    <button type="button" className="stage-link" onClick={() => removeSelectedItem(row.id)} aria-label={`Bỏ ${row.name} khỏi yêu cầu`}>Bỏ sản phẩm này</button></span>;
  return <AppShell {...stage} subtitle={preorderFlow ? `Chưa cần thanh toán. ${PREORDER_PROMISE}.`
    : bulkQuote ? "Chọn máy và số lượng, nhân viên sẽ gọi báo giá cho bạn." : "Để lại thông tin, nhân viên tư vấn sẽ gọi lại cho bạn."} showNavigation={false}>
    <section className="lead-screen" aria-labelledby="quote-screen-title">
      {preorderFlow && quoteItems.length ? <ul className="quote-goods" aria-label="Sản phẩm đặt trước">
        {quoteRows.map((row) => <li key={row.id}>
          {photoOf(row)}
          <span className="pick-row__copy"><strong>{row.name}</strong>{row.detail ? <small>{row.detail}</small> : null}
            {row.gone ? stoppedOf(row) : <>
              {ordering && (row.product || row.price !== undefined) ? <small>{typeof row.price === "number" ? <>Giá dự kiến {formatUnitPrice(row.price, row.unit)}</> : "Liên hệ báo giá"}</small> : null}
              {counted ? quantityOf(row) : null}
            </>}</span>
          {quoteItems.length > 1 && !row.gone ? <button type="button" disabled={submitting} onClick={() => removeSelectedItem(row.id)} aria-label={`Bỏ ${row.name}`}><UiIcon name="x" size={18} /></button> : null}
        </li>)}
      </ul> : null}
    {selectedProducts.failure && !snapshotsCoverSelection ? <SystemStatePanel state={getSystemStateForFailure(selectedProducts.failure)} onRetry={selectedProducts.reload} /> : null}
    {selectedProducts.failure && snapshotsCoverSelection ? <div className="lead-note" role="status"><UiIcon name="info" size={16} /><span>Chưa thể kiểm tra lại sản phẩm vừa chọn. Thông tin hiện có vẫn được giữ để bạn tiếp tục gửi yêu cầu.</span><button type="button" className="stage-link" onClick={() => void selectedProducts.reload()}>Thử lại</button></div> : null}
    <form className="lead-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
      <div className="lead-form__head"><h2>Thông tin liên hệ</h2><p>Các ô có dấu <span aria-hidden="true">*</span> là bắt buộc.</p></div>
      <ZaloAutofill needsFill={!form.full_name.trim() || !form.phone.trim()} current={{ full_name: form.full_name, phone: form.phone }} onFill={(values, onlyEmpty) => {
        const next = {
          ...form,
          ...(values.full_name && (!onlyEmpty || !form.full_name.trim()) ? { full_name: values.full_name } : {}),
          ...(values.phone && (!onlyEmpty || !form.phone.trim()) ? { phone: values.phone } : {}),
        };
        setForm(next);
        setDraft(next);
        setFieldErrors((current) => ({ ...current, ...(values.full_name ? { full_name: [] } : {}), ...(values.phone ? { phone: [] } : {}) }));
        retryAttempt.current = null;
      }} />
      <div className="st-field"><label htmlFor="quote-full_name">Họ và tên <span aria-hidden="true">*</span></label><input id="quote-full_name" value={form.full_name} onChange={(event) => update("full_name", typeName(event.target.value))} maxLength={INPUT_LIMITS.fullName} autoCapitalize="words" autoComplete="name" required disabled={submitting} aria-required="true" aria-invalid={Boolean(quoteFieldError(fieldErrors, "full_name"))} placeholder="Tên người liên hệ" /></div>
      {quoteFieldError(fieldErrors, "full_name") ? <p className="order-field-error" role="alert">{quoteFieldError(fieldErrors, "full_name")}</p> : null}
      <div className="st-field"><label htmlFor="quote-phone">Số điện thoại <span aria-hidden="true">*</span></label><input id="quote-phone" type="tel" value={form.phone} onChange={(event) => update("phone", typePhone(event.target.value))} onBlur={(event) => { const error = event.target.value.trim() ? getVietnamesePhoneValidationError(event.target.value) : null; setFieldErrors((current) => ({ ...current, phone: error ? [error] : [] })); }} inputMode="tel" autoComplete="tel" maxLength={INPUT_LIMITS.phone} required disabled={submitting} aria-required="true" aria-invalid={Boolean(quoteFieldError(fieldErrors, "phone"))} placeholder={PHONE_EXAMPLE} /></div>
      {quoteFieldError(fieldErrors, "phone") ? <p className="order-field-error" role="alert">{quoteFieldError(fieldErrors, "phone", form.phone)}</p> : null}
      {preorderFlow ? null : <section className={`quote-pick${quoteFieldError(fieldErrors, "items") ? " has-error" : ""}`} aria-labelledby="quote-product-picker-title">
        <h3 id="quote-product-picker-title">Sản phẩm quan tâm <span aria-hidden="true">*</span></h3>
        {quoteItems.length ? <ul className="quote-goods" aria-label="Sản phẩm quan tâm đã chọn">
          {quoteRows.map((row) => <li key={row.id}>
            {photoOf(row)}
            <span className="pick-row__copy"><strong>{row.name}</strong>{row.detail ? <small>{row.detail}</small> : null}{row.gone ? stoppedOf(row) : counted ? quantityOf(row) : null}</span>
          </li>)}
        </ul> : <p className="versus__note">Chọn sản phẩm để gửi cùng yêu cầu của bạn.</p>}
        <button type="button" className="order-button order-button--secondary" disabled={submitting} aria-label={quoteItems.length ? "Chỉnh sửa danh sách sản phẩm" : undefined} onClick={() => navigate("/selection", { animate: false, state: { toForm: true } })}>{quoteItems.length ? "Sửa danh sách" : "Chọn sản phẩm"}</button>
        {quoteFieldError(fieldErrors, "items") ? <p className="order-field-error" role="alert">{quoteFieldError(fieldErrors, "items")}</p> : null}
      </section>}
      {preorderLabels.length && !preorderFlow ? <p className="versus__note" role="note">Yêu cầu được ghi nhận là <strong>đặt trước</strong> cho {preorderLabels.join(", ")}. {PREORDER_PROMISE}.</p> : null}
      <div className="st-field"><label htmlFor="quote-note">Ghi chú (không bắt buộc)</label><textarea id="quote-note" value={form.note} onChange={(event) => update("note", limitTyping(event.target.value, INPUT_LIMITS.note))} maxLength={INPUT_LIMITS.note} rows={3} disabled={submitting} placeholder="Nhu cầu sử dụng hoặc nội dung bạn muốn được tư vấn" /><FieldCount value={form.note} max={INPUT_LIMITS.note} /></div>{inputError(fieldErrors, "note") ? <p className="order-field-error" role="alert">{inputError(fieldErrors, "note")}</p> : null}
      <p className="versus__note">Hoa&nbsp;Nam chỉ dùng thông tin này để tiếp nhận yêu cầu và liên hệ tư vấn. <button className="quote-privacy" type="button" onClick={() => setPrivacyInfoOpen(true)}>Xem cách sử dụng thông tin</button></p>
      <div className="action-bar">
        {goneRows.length ? <p className="order-stop" role="alert">{goneRows.length === 1 ? `${goneRows[0].detail || goneRows[0].name} đã ngừng bán` : `${goneRows.length} sản phẩm đã ngừng bán`}. Bỏ khỏi danh sách để gửi yêu cầu.</p>
          : responseFailure ? <p className="order-stop" role="alert">{describeSendFailure(responseFailure)} <a className="stage-link" href={toTelHref(hotline.tel)} onClick={(event) => { event.preventDefault(); openDeviceDialer(hotline.tel, toTelHref(hotline.tel)); }}>Gọi hotline</a></p> : null}
        <button className="order-button" type="submit" disabled={submitting} aria-busy={submitting || sendWhenChecked}>{submitting ? "Đang gửi yêu cầu…" : sendWhenChecked ? "Đang kiểm tra sản phẩm…" : responseFailure ? "Gửi lại" : <><UiIcon name="send" size={21} />{preorderFlow ? "Gửi đăng ký" : submitLabel}</>}</button>
      </div>
    </form>
    {preorderFlow && alternatives.length ? <section className="lead-alternatives" aria-labelledby="quote-alternatives-title">
      <h2 id="quote-alternatives-title">Hoặc xem máy có sẵn</h2>
      <ul className="stage-rows">{alternatives.map((product) => <li key={product.product_id}>
        <button type="button" onClick={() => navigate(`/products/${encodeURIComponent(product.slug)}`, { animate: false })}>
          <PublicImage media={product.cover_media} alt="" className="pick-row__image" />
          <span className="stage-rows__copy"><b>{getProductDisplayName(product)}</b><OrderPrice product={product} /></span>
          <UiIcon name="chevronRight" size={20} />
        </button></li>)}</ul>
    </section> : null}
    </section>
    {privacyShown ? <BottomSheet title="Sử dụng thông tin liên hệ" closing={privacyClosing} onClose={() => setPrivacyInfoOpen(false)}
      foot={<button className="order-button" type="button" onClick={() => setPrivacyInfoOpen(false)}>Đã hiểu</button>}>
      <div className="sheet-text">
        <p>Họ tên và số điện thoại giúp nhân viên tư vấn liên hệ với bạn. Sản phẩm và ghi chú giúp Hoa&nbsp;Nam hiểu nhu cầu và tư vấn phù hợp.</p>
        <p>Vui lòng chỉ cung cấp thông tin cần thiết cho việc tư vấn sản phẩm.</p>
      </div>
    </BottomSheet> : null}
  </AppShell>;
};

export default QuoteRequestPage;
