import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "zmp-ui";
import { INPUT_LIMITS, limitTyping, SEARCH_PLACEHOLDER } from "@/validation/text-input";
import { useBack, useNavigate } from "@/motion/nav";

import { ResultSkeleton } from "@/components/catalogue/catalogue-feedback";
import { ProductPick } from "@/components/catalogue/product-pick";
import { AppShell } from "@/components/app-shell";
import { SystemStatePanel } from "@/components/system-state-panel";
import { UiIcon } from "@/components/ui-icon";
import { getPublicProducts, normalizeSearchText } from "@/catalogue/catalogue-utils";
import { createProductSelectionSnapshot, getProductModelLabel } from "@/catalogue/product-identity";
import { getFoundationRoute } from "@/routes";
import { useAppContext } from "@/state/app-context";
import { useProductLibrary } from "@/state/product-library-context";
import { useQuoteWorkflow } from "@/state/quote-workflow-context";
import { createLoadingState, getSystemStateForFailure } from "@/state/system-state";
import { useLibraryProducts } from "@/hooks/use-library-products";
import { createSafeFailure } from "@/services/api-client";
import { ApiFailure, ProductCardDto, isApiSuccess } from "@/types/public-api";

const route = getFoundationRoute("selection");

const ProductSelectionPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  // Mở từ form ("Chọn sản phẩm", "Sửa danh sách") thì xong là về lại đúng form đó.
  const fromForm = (location.state as { toForm?: boolean } | null)?.toForm === true;
  const goBack = useBack("/home");
  const { api, home, phase: bootstrapPhase, systemState, refresh } = useAppContext();
  const { savedIds, reconcileMissing } = useProductLibrary();
  const { selectedItems, setSelectedItems, rememberSelectedProducts, maxItems } = useQuoteWorkflow();
  // Món đã chọn từ trước đứng đầu để khách thấy ngay; chốt một lần lúc mở màn, chạm chọn thêm thì danh sách không nhảy.
  const [chosenFirst] = useState(() => new Set(selectedItems.map((item) => item.product_id)));
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [onlySaved, setOnlySaved] = useState(false);
  const [phase, setPhase] = useState<"loading" | "ready">("loading");
  const [products, setProducts] = useState<ProductCardDto[]>([]);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const savedProducts = useLibraryProducts(api, onlySaved ? savedIds : [], reconcileMissing);
  const wasConnectionBlocked = useRef(Boolean(systemState));

  useEffect(() => {
    const shouldReloadSaved = wasConnectionBlocked.current && !systemState && bootstrapPhase === "ready" && onlySaved;
    wasConnectionBlocked.current = Boolean(systemState);
    if (shouldReloadSaved) savedProducts.reload();
  }, [bootstrapPhase, onlySaved, savedProducts.reload, systemState]);

  useEffect(() => {
    let active = true;
    if (onlySaved || bootstrapPhase !== "ready" || systemState) {
      setProducts([]);
      setFailure(null);
      setPhase("ready");
      return () => { active = false; };
    }
    setPhase("loading");
    setFailure(null);
    const timer = window.setTimeout(() => {
      void api.getProducts({ q: query.trim() || undefined, limit: 50 }).then((response) => {
        if (!active) return;
        setProducts(isApiSuccess(response) ? response.data : []);
        setFailure(isApiSuccess(response) ? null : response);
        setPhase("ready");
      }).catch(() => {
        if (!active) return;
        setProducts([]);
        setFailure(createSafeFailure("UPSTREAM_UNAVAILABLE", { transport_error: true }));
        setPhase("ready");
      });
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [api, bootstrapPhase, onlySaved, query, reloadToken, systemState]);

  const selectedIds = useMemo(() => new Set(selectedItems.map((item) => item.product_id)), [selectedItems]);
  const homeProducts = useMemo(() => {
    const seen = new Set<string>();
    return (home?.sections ?? []).reduce<ProductCardDto[]>((all, section) => {
      const sectionProducts = getPublicProducts(section.items.filter((item): item is ProductCardDto => "product_id" in item));
      sectionProducts.forEach((product) => {
        if (seen.has(product.product_id)) return;
        seen.add(product.product_id);
        all.push(product);
      });
      return all;
    }, []);
  }, [home]);
  // A list row without the required public domain is deliberately rejected by
  // the adapter. Keep selection usable with the current, valid Home records;
  // never infer a domain from a category code or use fixture data.
  const usesHomeFallback = !onlySaved && phase === "ready" && !failure && !products.length && Boolean(homeProducts.length);
  // An error/unfinished request is never an empty catalogue. Only a confirmed
  // successful empty response can use valid Home records as its fallback.
  // Đang tìm chữ mới thì giữ danh sách cũ, làm mờ: không chớp khung chờ sau mỗi chữ gõ.
  const held = !onlySaved && phase === "loading" && products.length > 0;
  const selectionLoading = onlySaved ? savedProducts.phase === "loading" : phase === "loading";
  const selectionFailure = onlySaved ? savedProducts.failure : failure;
  const matches = (product: ProductCardDto) => normalizeSearchText(`${product.name} ${product.primary_code ?? ""} ${product.model ?? ""}`).includes(normalizeSearchText(query));
  // Kết quả từ máy chủ đã khớp từ khóa (gõ không dấu, gõ nhóm hàng cũng ra), lọc lại ở đây chỉ làm mất bớt.
  const visibleProducts = selectionFailure ? []
    : onlySaved ? (selectionLoading ? [] : savedProducts.products.filter(matches))
      : products.length ? products : usesHomeFallback ? homeProducts.filter(matches) : [];
  const toggle = (product: ProductCardDto, checked: boolean) => {
    if (checked) {
      setSelectedItems([...selectedItems, { product_id: product.product_id, variant_id: null, quantity: null }]);
      rememberSelectedProducts([createProductSelectionSnapshot(product)]);
    }
    else setSelectedItems(selectedItems.filter((item) => item.product_id !== product.product_id));
  };

  const stage = {
    route,
    title: "Yêu cầu nhiều sản phẩm",
    titleId: "selection-screen-title",
    subtitle: "Chọn sản phẩm bạn quan tâm rồi để lại thông tin.",
    onBack: goBack,
    headExtra: <div className="stage-search stage-search--input" role="search">
      <UiIcon name="search" size={20} />
      <input ref={inputRef} type="search" aria-label="Tìm sản phẩm để thêm vào yêu cầu" value={query} onChange={(event) => setQuery(limitTyping(event.target.value, INPUT_LIMITS.search))}
        onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) event.currentTarget.blur(); }}
        maxLength={INPUT_LIMITS.search} autoComplete="off" enterKeyHint="search" placeholder={SEARCH_PLACEHOLDER} />
      {query ? <button type="button" aria-label="Xóa chữ đã gõ" onPointerDown={(event) => event.preventDefault()} onClick={() => { setQuery(""); inputRef.current?.focus(); }}><UiIcon name="x" size={18} /></button> : null}
    </div>,
  };
  if (bootstrapPhase === "loading") return <AppShell {...stage}><SystemStatePanel state={createLoadingState()} /></AppShell>;
  if (systemState) return <AppShell {...stage}><SystemStatePanel state={systemState} onRetry={() => void refresh()} /></AppShell>;

  const full = selectedItems.length >= maxItems;
  const picks = [...visibleProducts].sort((first, second) => Number(chosenFirst.has(second.product_id)) - Number(chosenFirst.has(first.product_id)));
  return (
    <AppShell {...stage}>
      <section className="pick-screen" aria-labelledby="selection-screen-title">
        <div className="chip-links chip-links--toggle">
          <button type="button" aria-pressed={!onlySaved} onClick={() => setOnlySaved(false)}><span>Tất cả</span></button>
          <button type="button" aria-pressed={onlySaved} onClick={() => setOnlySaved(true)}><UiIcon name="heart" size={16} /><span>Đã lưu</span></button>
        </div>
        {selectionLoading && !held ? <ResultSkeleton rows={5} /> : null}
        {selectionFailure ? <SystemStatePanel state={getSystemStateForFailure(selectionFailure)} onRetry={onlySaved ? savedProducts.reload : () => setReloadToken((current) => current + 1)} /> : null}
        {usesHomeFallback && visibleProducts.length ? <p className="versus__note">Đang hiển thị các sản phẩm nổi bật của Hoa&nbsp;Nam.</p> : null}
        {!selectionFailure && !selectionLoading && !visibleProducts.length ? <section className="hn-empty" role="status">
          <span className="hn-empty__icon"><UiIcon name={onlySaved && !savedProducts.products.length ? "heart" : "searchX"} size={28} /></span>
          <h2>{onlySaved && !savedProducts.products.length ? "Bạn chưa lưu sản phẩm nào" : "Không tìm thấy sản phẩm phù hợp"}</h2>
          <button type="button" className="hn-empty__link" onClick={() => { setOnlySaved(false); setQuery(""); }}>Xem tất cả sản phẩm</button>
        </section> : null}
        {picks.length ? <div className={`pick-list${held ? " is-held" : ""}`} role="group" aria-label="Danh sách chọn sản phẩm" aria-busy={held ? true : undefined}>
          {picks.map((product) => {
            const checked = selectedIds.has(product.product_id);
            return <ProductPick key={product.product_id} product={product} picked={checked} disabled={!checked && full} label={`Chọn ${getProductModelLabel(product)}`} onClick={() => toggle(product, !checked)} />;
          })}
        </div> : null}
        <div className="action-bar">
          {full ? <p role="status">Mỗi yêu cầu gồm tối đa {maxItems} sản phẩm.</p> : null}
          <button type="button" className="order-button" disabled={!selectedItems.length} aria-live="polite" onClick={() => { if (fromForm) goBack(); else navigate("/quote", { animate: false }); }}>
            {selectedItems.length ? <>Tiếp tục với {selectedItems.length} sản phẩm</> : "Chọn ít nhất một sản phẩm"}</button>
        </div>
      </section>
    </AppShell>
  );
};

export default ProductSelectionPage;
