import { ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@/motion/nav";

import { CatalogueSkeleton } from "@/components/catalogue/catalogue-feedback";
import { PublicImage } from "@/components/catalogue/public-image";
import { AppShell } from "@/components/app-shell";
import { SystemStatePanel } from "@/components/system-state-panel";
import { UiIcon } from "@/components/ui-icon";
import { getAvailabilityLabel, getProductDisplayName, getPublicProducts, isPreorderAvailability, visibleText } from "@/catalogue/catalogue-utils";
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
  const { api, home, phase: bootstrapPhase, systemState, refresh } = useAppContext();
  const { savedIds, reconcileMissing } = useProductLibrary();
  const { selectedItems, selectedProductSnapshots, setSelectedItems, rememberSelectedProducts, maxItems } = useQuoteWorkflow();
  const [query, setQuery] = useState("");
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
  const catalogueProducts = failure || phase !== "ready" ? [] : products.length ? products : usesHomeFallback ? homeProducts : [];
  const selectionLoading = onlySaved ? savedProducts.phase === "loading" : phase === "loading";
  const selectionFailure = onlySaved ? savedProducts.failure : failure;
  const visibleProducts = onlySaved
    ? (selectionLoading || selectionFailure ? [] : savedProducts.products).filter((product) => `${product.name} ${product.primary_code ?? ""} ${product.model ?? ""}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
    : catalogueProducts.filter((product) => `${product.name} ${product.primary_code ?? ""} ${product.model ?? ""}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const selectedProductSummaries = useMemo(() => {
    const candidates = onlySaved ? savedProducts.products : catalogueProducts;
    return selectedItems.map((item) => {
      const product = candidates.find((candidate) => candidate.product_id === item.product_id);
      const snapshot = selectedProductSnapshots.find((candidate) => candidate.product_id === item.product_id);
      return {
        productId: item.product_id,
        model: product ? getProductModelLabel(product) : snapshot?.model ?? snapshot?.name ?? "Sản phẩm đã chọn",
        name: product ? getProductDisplayName(product) : visibleText(snapshot?.name),
      };
    });
  }, [catalogueProducts, onlySaved, savedProducts.products, selectedItems, selectedProductSnapshots]);
  const toggle = (product: ProductCardDto, checked: boolean) => {
    if (checked) {
      setSelectedItems([...selectedItems, { product_id: product.product_id, variant_id: null, quantity: null }]);
      rememberSelectedProducts([createProductSelectionSnapshot(product)]);
    }
    else setSelectedItems(selectedItems.filter((item) => item.product_id !== product.product_id));
  };

  // Vào từ nút "Đặt trước": mọi sản phẩm đã chọn đều mang cờ đặt trước.
  const preorderFlow = selectedItems.length > 0 && selectedItems.every((item) =>
    selectedProductSnapshots.some((snapshot) => snapshot.product_id === item.product_id && snapshot.preorder));
  if (bootstrapPhase === "loading") return <AppShell route={route}><SystemStatePanel state={createLoadingState()} /></AppShell>;
  if (systemState) return <AppShell route={route}><SystemStatePanel state={systemState} onRetry={() => void refresh()} /></AppShell>;

  return (
    <AppShell route={route}>
      <section className="selection-screen" aria-labelledby="selection-screen-title">
        <header className="selection-screen__intro">
          {preorderFlow
            ? <button type="button" className="selection-screen__back" onClick={() => navigate(-1)}><UiIcon name="arrowLeft" size={21} />Quay lại</button>
            : <button type="button" className="selection-screen__back" onClick={() => navigate("/home", { animate: false })}><UiIcon name="arrowLeft" size={21} />Trang chủ</button>}
          <h1 id="selection-screen-title">{preorderFlow ? "Đăng ký đặt trước" : "Yêu cầu nhiều sản phẩm"}</h1>
          <p>{preorderFlow
            ? "Sản phẩm đã được chọn sẵn. Bấm “Tiếp tục” để để lại thông tin, Hoa Nam sẽ liên hệ khi có hàng."
            : "Chọn sản phẩm bạn quan tâm, sau đó để lại thông tin để được tư vấn cùng một lần."}</p>
        </header>
        <label className="selection-search">
          <UiIcon name="search" size={22} />
          <span className="sr-only">Tìm sản phẩm để thêm vào yêu cầu</span>
          <input value={query} type="search" onChange={(event: ChangeEvent<HTMLInputElement>) => setQuery(event.target.value)} placeholder="Tìm tên sản phẩm hoặc model" />
        </label>
        <section className="selection-screen__products" aria-labelledby="selection-products-title">
          <div className="selection-toolbar">
            <h2 id="selection-products-title">Chọn sản phẩm</h2>
            <button type="button" className={onlySaved ? "is-active" : ""} aria-pressed={onlySaved} onClick={() => setOnlySaved((current) => !current)}><UiIcon name="heart" size={21} /><span>Đã lưu</span></button>
          </div>
          {selectionLoading ? <CatalogueSkeleton cards={2} /> : null}
          {selectionFailure ? <SystemStatePanel state={getSystemStateForFailure(selectionFailure)} onRetry={onlySaved ? savedProducts.reload : () => setReloadToken((current) => current + 1)} /> : null}
          {usesHomeFallback && visibleProducts.length ? <p className="library-storage-note"><UiIcon name="info" size={16} />Đang hiển thị các sản phẩm nổi bật của Hoa Nam.</p> : null}
          {!selectionFailure && !selectionLoading && !visibleProducts.length ? <section className="selection-empty hn-empty" role="status">
            <span className="hn-empty__icon"><UiIcon name="searchX" size={24} /></span>
            <h2>{onlySaved && !savedProducts.products.length ? "Bạn chưa lưu sản phẩm nào" : "Không tìm thấy sản phẩm phù hợp"}</h2>
            <button type="button" onClick={() => { setOnlySaved(false); setQuery(""); }}>Xem tất cả sản phẩm</button>
          </section> : null}
          {visibleProducts.length > 0 ? <div className="selection-list" aria-label="Danh sách chọn sản phẩm">
            {(preorderFlow
              // Đặt trước: sản phẩm đã chọn lên đầu để khách thấy ngay.
              ? [...visibleProducts].sort((first, second) => Number(selectedItems.some((item) => item.product_id === second.product_id)) - Number(selectedItems.some((item) => item.product_id === first.product_id)))
              : visibleProducts).map((product) => {
              const checked = selectedIds.has(product.product_id);
              const preorder = isPreorderAvailability(product.availability);
              return <label key={product.product_id} className={`selection-product${checked ? " is-selected" : ""}`}>
                <PublicImage media={product.cover_media} alt={product.name} />
                <span>
                  <strong>{getProductModelLabel(product)}</strong>
                  <small>{getProductDisplayName(product)}</small>
                  <em className={preorder ? "is-preorder" : ""}><UiIcon name={preorder ? "clock" : "checkCircle"} size={15} />{getAvailabilityLabel(product.availability)}</em>
                </span>
                <input type="checkbox" checked={checked} disabled={!checked && selectedItems.length >= maxItems} onChange={(event) => toggle(product, event.target.checked)} aria-label={`Chọn ${getProductModelLabel(product)}`} />
              </label>;
            })}
          </div> : null}
          <section className={`selection-summary${selectedItems.length ? "" : " selection-summary--empty"}`} aria-live="polite" aria-labelledby="selection-summary-title">
            <div className="selection-summary__heading"><h2 id="selection-summary-title">Danh sách yêu cầu</h2><output>{selectedItems.length}</output></div>
            <p>Rà soát sản phẩm trước khi tiếp tục.</p>
            {selectedItems.length ? <ul>
              {selectedProductSummaries.map((product) => <li key={product.productId}><span><strong>{product.model}</strong>{product.name && product.name !== product.model ? <small>{product.name}</small> : null}</span><button type="button" aria-label={`Bỏ sản phẩm ${product.model}`} onClick={() => setSelectedItems(selectedItems.filter((item) => item.product_id !== product.productId))}><UiIcon name="x" size={22} /></button></li>)}
            </ul> : <p className="selection-summary__empty">Chọn ít nhất một sản phẩm từ danh sách.</p>}
            <button type="button" disabled={!selectedItems.length} onClick={() => navigate("/quote", { animate: false })}>{selectedItems.length ? <>Tiếp tục với {selectedItems.length} sản phẩm <UiIcon name="arrowRight" size={22} /></> : "Chọn sản phẩm để tiếp tục"}</button>
            <p className="selection-summary__hint">Bạn có thể chỉnh sửa trước khi gửi.</p>
          </section>
        </section>
      </section>
    </AppShell>
  );
};

export default ProductSelectionPage;
