import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useParams } from "zmp-ui";
import { useNavigate } from "@/motion/nav";

import { getAvailabilityLabel, getProductDisplayName, getVisibleVariants, isEligiblePublicProduct, isPreorderAvailability, visibleText } from "@/catalogue/catalogue-utils";
import { createProductSelectionSnapshot, getProductModelLabel } from "@/catalogue/product-identity";
import { CatalogueSkeleton } from "@/components/catalogue/catalogue-feedback";
import { PublicImage } from "@/components/catalogue/public-image";
import { AppShell } from "@/components/app-shell";
import { SystemStatePanel } from "@/components/system-state-panel";
import { UiIcon } from "@/components/ui-icon";
import { useProductDetail } from "@/hooks/use-product-detail";
import { useLibraryProducts } from "@/hooks/use-library-products";
import { getFoundationRoute } from "@/routes";
import { createQuoteIdempotencyKeyTracker, createQuoteSubmissionGuard, getVietnamesePhoneValidationError, QuoteDraftInput, validateQuoteDraft } from "@/services/quote-service";
import { useAppContext } from "@/state/app-context";
import { useOrderCart } from "@/state/order-context";
import { QuoteRamDraft, useQuoteWorkflow } from "@/state/quote-workflow-context";
import { createLoadingState, getSystemStateForFailure } from "@/state/system-state";
import { ApiFailure, QuoteRequestInput, VariantDto, isApiSuccess } from "@/types/public-api";

const route = getFoundationRoute("quote-request");
const inputError = (errors: Record<string, string[]>, field: string): string | null => errors[field]?.[0] ?? null;
const quoteFieldError = (errors: Record<string, string[]>, field: string, value = ""): string | null => {
  if (!inputError(errors, field)) return null;
  if (field === "full_name") return "Vui lòng nhập họ và tên.";
  // Ô còn trống thì nhắc nhập, đã gõ mà sai mới giải thích định dạng.
  if (field === "phone") return value.trim() ? "Số điện thoại gồm 10 chữ số, ví dụ 0901 234 567." : "Vui lòng nhập số điện thoại.";
  if (field === "items") return "Vui lòng chọn sản phẩm cần tư vấn và không chọn trùng.";
  return inputError(errors, field);
};

const QuoteRequestPage = () => {
  const { slug } = useParams<{ slug: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  // Chưa bật đặt hàng thì khách chỉ xem và gửi yêu cầu, không "mua sắm" trong app.
  const ordering = useOrderCart() !== null;
  const { api, config, phase, systemState, refresh, catalogueGeneration } = useAppContext();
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
  } = useQuoteWorkflow();
  const [form, setForm] = useState<QuoteRamDraft>(savedDraft);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [submitting, setSubmitting] = useState(false);
  const [responseFailure, setResponseFailure] = useState<ApiFailure | null>(null);
  const [acceptedRequestId, setAcceptedRequestId] = useState<string | null>(null);
  const [acceptedPreorder, setAcceptedPreorder] = useState(false);
  const [idCopied, setIdCopied] = useState(false);
  const [privacyInfoOpen, setPrivacyInfoOpen] = useState(false);
  const idempotencyKeys = useRef(createQuoteIdempotencyKeyTracker());
  const guard = useRef(createQuoteSubmissionGuard());
  const retryAttempt = useRef<{ payload: QuoteRequestInput; idempotencyKey: string } | null>(null);
  const selectedVariantId = new URLSearchParams(location.search).get("variant_id");
  const isDirectContactQuote = !slug && new URLSearchParams(location.search).get("source") === "contact";
  // Contact and the header plane are the explicit direct-form exceptions.
  // They start clean rather than reviving an earlier product selection.
  const returnPath = isDirectContactQuote ? "/contact" : "/selection";
  const isLegacyQuoteEntry = Boolean(slug);
  const quoteItems = isDirectContactQuote ? [] : selectedItems;
  const variants = useMemo(() => getVisibleVariants(detail.product?.variants), [detail.product?.variants]);
  const selectedVariant: VariantDto | null = variants.find((variant) => variant.variant_id === selectedVariantId) ?? variants[0] ?? null;
  // Quote selection is RAM-only. A successful missing_ids result must not
  // mutate it silently; the customer explicitly removes an unavailable item.
  const ignoreMissingSelectionIds = useCallback(() => undefined, []);
  const selectedProducts = useLibraryProducts(api, quoteItems.map((item) => item.product_id), ignoreMissingSelectionIds, catalogueGeneration);

  useEffect(() => setForm(savedDraft), [savedDraft]);

  useEffect(() => {
    if (isDirectContactQuote) setSelectedItems([]);
  }, [isDirectContactQuote, setSelectedItems]);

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
  const preorderLabels = quoteItems.flatMap((item) => {
    const product = selectedProducts.products.find((candidate) => candidate.product_id === item.product_id);
    const snapshot = selectedProductSnapshots.find((candidate) => candidate.product_id === item.product_id);
    const preorder = snapshot?.preorder === true || (product ? isPreorderAvailability(product.availability) : false);
    const label = product ? getProductModelLabel(product) : snapshot ? getProductModelLabel(snapshot) : null;
    return preorder && label ? [label] : [];
  });
  // Mọi sản phẩm đều là đặt trước (vào từ nút "Đặt trước"): đổi lời cho đúng việc khách đang làm.
  const preorderFlow = quoteItems.length > 0 && preorderLabels.length === quoteItems.length;
  // Đã bật đặt hàng thì đơn đi qua giỏ; form này chỉ còn để hỏi/tư vấn. Vào từ nút "Gửi yêu cầu tư vấn" cũng vậy.
  const consultFlow = !preorderFlow && (ordering || isDirectContactQuote);
  const submitLabel = consultFlow ? "Gửi yêu cầu tư vấn" : "Gửi yêu cầu đặt hàng";
  const draft: QuoteDraftInput = {
    preorder_labels: preorderLabels,
    items: quoteItems,
    full_name: form.full_name,
    phone: form.phone,
    note: form.note,
    // The disclosure is shown directly above the submit action. Sending the
    // request is the affirmative action recorded by the existing API contract;
    // the reference form intentionally has no separate consent checkbox.
    consent: true,
    privacy_version: config?.privacy_version ?? "",
  };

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
      addReceipt({
        request_id: response.data.request_id,
        status: response.data.status,
        items: attempt.payload.items,
        products: attempt.payload.items.map((item) => {
          const product = selectedProducts.products.find((candidate) => candidate.product_id === item.product_id)
            ?? selectedProductSnapshots.find((candidate) => candidate.product_id === item.product_id);
          return product
            ? createProductSelectionSnapshot(product)
            : { product_id: item.product_id, name: "Sản phẩm đã chọn", model: null };
        }),
      });
      setAcceptedPreorder(preorderFlow);
      setAcceptedRequestId(response.data.request_id);
      return;
    }
    if (!isApiSuccess(response)) {
      if (response.errors) setFieldErrors(response.errors);
      setResponseFailure(response);
    }
  };

  const retryLastAttempt = () => {
    const attempt = retryAttempt.current;
    if (!attempt || submitting) return;
    void submitAttempt(attempt, "retry");
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting || acceptedRequestId) return;
    const validation = validateQuoteDraft(draft, { maxItems, maxQuantity });
    setFieldErrors(validation.errors);
    if (!validation.valid) {
      // Ô lỗi có thể nằm ngoài màn hình (nút gửi ở cuối form): đưa ô lỗi đầu tiên vào giữa màn và đặt con trỏ.
      window.requestAnimationFrame(() => {
        const invalid = document.querySelector<HTMLElement>('.quote-form [aria-invalid="true"]');
        invalid?.scrollIntoView({ block: "center", behavior: "smooth" });
        invalid?.focus({ preventScroll: true });
      });
    }
    if (!validation.valid || !validation.value || !config?.privacy_policy_url || !selectedProductsReady) return;
    const attempt = { payload: validation.value, idempotencyKey: idempotencyKeys.current.getKey(validation.value) };
    retryAttempt.current = attempt;
    await submitAttempt(attempt);
  };

  if (phase === "loading") return <AppShell route={route}><SystemStatePanel state={createLoadingState()} /></AppShell>;
  if (systemState) return <AppShell route={route}><SystemStatePanel state={systemState} onRetry={() => void refresh()} /></AppShell>;
  if (slug && detail.phase === "loading") return <AppShell route={route}><CatalogueSkeleton cards={1} /></AppShell>;
  if (slug && (!detail.product || detail.failure || !isEligiblePublicProduct(detail.product))) {
    return <AppShell route={route}><SystemStatePanel state={detail.failure ? getSystemStateForFailure(detail.failure) : { kind: "unavailable", title: "Sản phẩm hiện không khả dụng", message: "Không thể tạo yêu cầu cho sản phẩm này." }} onRetry={() => void detail.reload()} /></AppShell>;
  }
  if (isLegacyQuoteEntry) return <AppShell route={route}><CatalogueSkeleton cards={1} /></AppShell>;

  if (acceptedRequestId) {
    return <AppShell route={route}>
      <section className="quote-success" aria-live="polite">
        <span className="quote-success__icon"><UiIcon name="check" size={27} strokeWidth={2.5} /></span>
        <h2>{acceptedPreorder ? "Đã đăng ký đặt trước" : "Đã tiếp nhận yêu cầu tư vấn"}</h2>
        <p>{acceptedPreorder ? "Hoa Nam sẽ liên hệ khi có hàng để xác nhận giá và thời gian giao." : "Hoa Nam sẽ liên hệ lại qua số điện thoại bạn vừa để lại."}</p>
        <div className="quote-success__code"><span>Mã yêu cầu</span><strong>{acceptedRequestId}</strong>
          <button type="button" onClick={() => { void navigator.clipboard?.writeText(acceptedRequestId).then(() => setIdCopied(true), () => setIdCopied(false)); }}><UiIcon name={idCopied ? "check" : "copy"} size={15} />{idCopied ? "Đã chép" : "Sao chép"}</button></div>
        <p className="quote-success__note">Hoa Nam đã nhận yêu cầu. Mục “Yêu cầu đã gửi” hiển thị cho tới khi bạn đóng app.</p>
        <button type="button" className="quote-submit" onClick={() => navigate("/requests", { animate: false })}>Xem yêu cầu đã gửi</button>
        <button type="button" className="quote-success__more" onClick={() => navigate("/products", { animate: false })}>{ordering ? "Tiếp tục mua sắm" : "Xem thêm sản phẩm"}</button>
      </section>
    </AppShell>;
  }

  // Removing the last product is a valid form state. The customer can return
  // to selection without losing the contact details already entered.
  const responseState = responseFailure ? getSystemStateForFailure(responseFailure) : null;
  const snapshotsCoverSelection = quoteItems.every((item) => selectedProductSnapshots.some((product) => product.product_id === item.product_id));
  const selectedProductsUnavailable = selectedProducts.phase === "ready"
    && !selectedProducts.failure
    && selectedProducts.products.length !== quoteItems.length;
  // A successful ID lookup is authoritative: missing records must still be
  // removed by the customer. Snapshots only bridge transient transport errors
  // after Compare, never make an unavailable product appear valid.
  const selectedProductsReady = selectedProducts.phase === "ready"
    && !selectedProductsUnavailable
    && (selectedProducts.products.length === quoteItems.length || Boolean(selectedProducts.failure && snapshotsCoverSelection));
  const isEmptyQuote = quoteItems.length === 0;
  return <AppShell route={route}>
    <section className={`quote-screen${isEmptyQuote ? " quote-screen--empty" : ""}`} aria-labelledby="quote-screen-title">
      <button type="button" className="quote-screen__back" onClick={() => (preorderFlow ? navigate(-1) : navigate(returnPath, { animate: false }))}><UiIcon name="arrowLeft" size={19} />Quay lại</button>
      <header className="quote-screen__heading">
        <span>TRAO ĐỔI NHU CẦU CỦA BẠN</span>
        <h1 id="quote-screen-title">{preorderFlow ? "Đăng ký đặt trước" : submitLabel}</h1>
        <p>{preorderFlow ? "Sản phẩm đang tạm hết hàng. Để lại họ tên và số điện thoại, Hoa Nam sẽ liên hệ khi có hàng." : "Chọn sản phẩm và để lại thông tin để nhân viên tư vấn hỗ trợ bạn."}</p>
      </header>
      <div className="quote-screen__layout">
      {/* Empty selection: the form's own "Sản phẩm quan tâm" picker already says what to do. */}
      {quoteItems.length ? <aside className="quote-context" aria-labelledby="quote-context-title">
      <h2 id="quote-context-title">Sản phẩm đã chọn</h2>
      {quoteItems.length ? <>
        <p className="quote-context__count">{quoteItems.length} sản phẩm đã chọn</p>
        <ul className="quote-selected-items">
          {quoteItems.map((item) => {
            const product = selectedProducts.products.find((candidate) => candidate.product_id === item.product_id);
            const snapshot = selectedProductSnapshots.find((candidate) => candidate.product_id === item.product_id);
            const label = product
              ? getProductModelLabel(product)
              : snapshot
                ? getProductModelLabel(snapshot)
                : selectedProducts.phase === "loading"
                  ? "Đang kiểm tra sản phẩm…"
                  : "Sản phẩm không còn khả dụng";
            const name = product ? getProductDisplayName(product) : visibleText(snapshot?.name);
            return <li key={item.product_id}>
              {product ? <PublicImage media={product.cover_media} alt={product.name} className="quote-selected-item__image" /> : null}
              <span className="quote-selected-item__copy">{product ? <em className={isPreorderAvailability(product.availability) ? "is-preorder" : ""}><UiIcon name={isPreorderAvailability(product.availability) ? "clock" : "checkCircle"} size={15} />{getAvailabilityLabel(product.availability)}</em> : null}<strong>{label}</strong>{name && name !== label ? <small>{name}</small> : null}</span>
              <button type="button" disabled={submitting} onClick={() => removeSelectedItem(item.product_id)} aria-label={`Bỏ sản phẩm ${label}`}><UiIcon name="x" size={18} /></button>
            </li>;
          })}
        </ul>
        <button type="button" className="quote-edit-selection" disabled={submitting} onClick={() => navigate("/selection", { animate: false })}>Sửa danh sách sản phẩm</button>
      </> : null}
      </aside> : null}
    {responseState ? <SystemStatePanel state={responseState} onRetry={retryLastAttempt} /> : null}
    {selectedProducts.failure && !snapshotsCoverSelection ? <SystemStatePanel state={getSystemStateForFailure(selectedProducts.failure)} onRetry={selectedProducts.reload} /> : null}
    {selectedProducts.failure && snapshotsCoverSelection ? <div className="quote-selection-note" role="status"><UiIcon name="info" size={16} /><span>Chưa thể kiểm tra lại sản phẩm vừa chọn. Thông tin hiện có vẫn được giữ để bạn tiếp tục gửi yêu cầu.</span><button type="button" onClick={() => void selectedProducts.reload()}>Thử lại</button></div> : null}
    <form className="quote-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
      <div className="quote-form__heading"><h2>Thông tin liên hệ</h2><p>Các ô có dấu <span className="required-mark" aria-hidden="true">*</span> là bắt buộc.</p></div>
      <label><span className="field-label">Họ và tên <span className="required-mark" aria-hidden="true">*</span></span><input value={form.full_name} onChange={(event) => update("full_name", event.target.value)} maxLength={100} autoComplete="name" required disabled={submitting} aria-required="true" aria-invalid={Boolean(quoteFieldError(fieldErrors, "full_name"))} placeholder="Nhập họ và tên của bạn" />{quoteFieldError(fieldErrors, "full_name") ? <span className="field-error">{quoteFieldError(fieldErrors, "full_name")}</span> : null}</label>
      <label><span className="field-label">Số điện thoại <span className="required-mark" aria-hidden="true">*</span></span><input type="tel" value={form.phone} onChange={(event) => update("phone", event.target.value.slice(0, 30))} onBlur={(event) => { const error = getVietnamesePhoneValidationError(event.target.value); setFieldErrors((current) => ({ ...current, phone: error ? [error] : [] })); }} inputMode="tel" autoComplete="tel" maxLength={30} required disabled={submitting} aria-required="true" aria-invalid={Boolean(quoteFieldError(fieldErrors, "phone"))} placeholder="Nhập số điện thoại liên hệ" />{quoteFieldError(fieldErrors, "phone") ? <span className="field-error">{quoteFieldError(fieldErrors, "phone", form.phone)}</span> : null}</label>
      <section className="quote-form__product-picker" aria-labelledby="quote-product-picker-title">
        <div>
          <div className="quote-form__product-picker-copy">
            <h3 id="quote-product-picker-title">{quoteItems.length ? "Sản phẩm đã chọn" : "Sản phẩm quan tâm"} <span className="required-mark" aria-hidden="true">*</span></h3>
          </div>
          <output aria-live="polite">{quoteItems.length} sản phẩm</output>
        </div>
        {quoteItems.length ? <ul className="quote-form__selected-summary" aria-label="Sản phẩm quan tâm đã chọn">
          {quoteItems.map((item) => {
            const product = selectedProducts.products.find((candidate) => candidate.product_id === item.product_id);
            const snapshot = selectedProductSnapshots.find((candidate) => candidate.product_id === item.product_id);
            const label = product ? getProductModelLabel(product) : snapshot?.model ?? snapshot?.name ?? "Sản phẩm đã chọn";
            const name = product ? getProductDisplayName(product) : visibleText(snapshot?.name);
            return <li key={item.product_id}><strong>{label}</strong>{name && name !== label ? <span> · {name}</span> : null}</li>;
          })}
        </ul> : <p className="quote-form__picker-empty">Chọn sản phẩm để gửi cùng yêu cầu của bạn.</p>}
        <button type="button" disabled={submitting} onClick={() => navigate("/selection", { animate: false })}>{quoteItems.length ? "Chỉnh sửa danh sách sản phẩm" : "Chọn sản phẩm"}</button>
        {quoteFieldError(fieldErrors, "items") ? <span className="field-error">{quoteFieldError(fieldErrors, "items")}</span> : null}
      </section>
      {preorderLabels.length ? <p className="quote-selection-note quote-preorder-note" role="note"><UiIcon name="clock" size={16} /><span>Yêu cầu được ghi nhận là <strong>đặt trước</strong> cho {preorderLabels.join(", ")}. Hoa Nam sẽ liên hệ khi có hàng.</span></p> : null}
      <label>Ghi chú <span className="quote-form__optional">(không bắt buộc)</span><textarea value={form.note} onChange={(event) => update("note", event.target.value)} maxLength={1000} rows={4} disabled={submitting} placeholder="Nhu cầu sử dụng hoặc nội dung bạn muốn được tư vấn" /><span className="field-hint">{form.note.length}/1.000 ký tự</span>{inputError(fieldErrors, "note") ? <span className="field-error">{inputError(fieldErrors, "note")}</span> : null}</label>
      <section className="quote-privacy-notice" aria-label="Cách Hoa Nam sử dụng thông tin">
        <UiIcon name="info" size={22} />
        <div>
          <p>Hoa Nam sử dụng thông tin bạn cung cấp để tiếp nhận yêu cầu và liên hệ tư vấn sản phẩm.</p>
          <button className="privacy-link" type="button" onClick={() => setPrivacyInfoOpen(true)}>Xem cách sử dụng thông tin</button>
        </div>
      </section>
      {selectedProducts.phase === "loading" ? <p className="field-hint">Đang kiểm tra sản phẩm đã chọn…</p> : null}
      {selectedProductsUnavailable ? <p className="field-error" role="alert">Một hoặc nhiều sản phẩm đã chọn không còn khả dụng. Hãy sửa danh sách trước khi gửi yêu cầu.</p> : null}
      <button className="quote-submit" type="submit" disabled={submitting} aria-busy={submitting}>{submitting ? "Đang gửi yêu cầu…" : preorderFlow ? <><UiIcon name="clock" size={21} />Gửi đăng ký đặt trước</> : <><UiIcon name="send" size={21} />{submitLabel}</>}</button>
    </form>
      </div>
    </section>
    {privacyInfoOpen ? <div className="quote-privacy-modal" role="presentation">
      <button className="quote-privacy-modal__backdrop" type="button" aria-label="Đóng thông tin sử dụng dữ liệu" onClick={() => setPrivacyInfoOpen(false)} />
      <section className="quote-privacy-modal__card" role="dialog" aria-modal="true" aria-labelledby="quote-privacy-modal-title">
        <header>
          <div>
            <h2 id="quote-privacy-modal-title">Sử dụng thông tin liên hệ</h2>
            <p>Thông tin được dùng để hỗ trợ yêu cầu của bạn.</p>
          </div>
          <button type="button" aria-label="Đóng" onClick={() => setPrivacyInfoOpen(false)}><UiIcon name="x" size={22} /></button>
        </header>
        <div className="quote-privacy-modal__body">
          <p>Họ tên và số điện thoại giúp nhân viên tư vấn liên hệ với bạn. Sản phẩm và ghi chú giúp Hoa Nam hiểu nhu cầu và tư vấn phù hợp.</p>
          <p>Vui lòng chỉ cung cấp thông tin cần thiết cho việc tư vấn sản phẩm.</p>
        </div>
        <button className="quote-privacy-modal__confirm" type="button" onClick={() => setPrivacyInfoOpen(false)}>Đã hiểu</button>
      </section>
    </div> : null}
  </AppShell>;
};

export default QuoteRequestPage;
