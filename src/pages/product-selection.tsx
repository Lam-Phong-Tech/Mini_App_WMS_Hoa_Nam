import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "zmp-ui";
import { INPUT_LIMITS, limitTyping, SEARCH_FIELD_PROPS, SEARCH_PLACEHOLDER } from "@/validation/text-input";
import { useBack, useNavigate } from "@/motion/nav";

import { InfiniteLoadTrigger, ResultSkeleton } from "@/components/catalogue/catalogue-feedback";
import { ProductPick } from "@/components/catalogue/product-pick";
import { PublicImage } from "@/components/catalogue/public-image";
import { AppShell } from "@/components/app-shell";
import { SystemStatePanel } from "@/components/system-state-panel";
import { UiIcon } from "@/components/ui-icon";
import { getPublicProducts, normalizeSearchText, SEARCH_DEBOUNCE_MS, visibleText } from "@/catalogue/catalogue-utils";
import { createProductSelectionSnapshot, getProductModelLabel } from "@/catalogue/product-identity";
import { getFoundationRoute } from "@/routes";
import { useAppContext } from "@/state/app-context";
import { useProductLibrary } from "@/state/product-library-context";
import { useQuoteWorkflow } from "@/state/quote-workflow-context";
import { getSystemStateForFailure } from "@/state/system-state";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useLibraryProducts } from "@/hooks/use-library-products";
import { useHeldResults, useProductResults } from "@/hooks/use-product-results";
import { ProductCardDto } from "@/types/public-api";

const route = getFoundationRoute("selection");
const PICK_PAGE = 50;

const ProductSelectionPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  // Mở từ form ("Chọn sản phẩm", "Sửa danh sách") thì xong là về lại đúng form đó.
  const fromForm = (location.state as { toForm?: boolean } | null)?.toForm === true;
  const goBack = useBack("/home");
  const { api, catalogueGeneration, home, phase: bootstrapPhase, systemState, refresh } = useAppContext();
  const { savedIds, reconcileMissing } = useProductLibrary();
  const { selectedItems, selectedProductSnapshots, setSelectedItems, removeSelectedItem, rememberSelectedProducts, maxItems } = useQuoteWorkflow();
  // Món đã chọn từ trước đứng đầu để khách thấy ngay; chốt một lần lúc mở màn, chạm chọn thêm thì danh sách không nhảy.
  const [chosenFirst] = useState(() => new Set(selectedItems.map((item) => item.product_id)));
  // Hỏi riêng các món đã chọn: món nằm ở trang sau vẫn hiện, món ngừng bán thì nói rõ để khách bỏ ra.
  const [chosenIds] = useState(() => selectedItems.map((item) => item.product_id));
  const keepChosen = useCallback(() => undefined, []);
  const chosen = useLibraryProducts(api, chosenIds, keepChosen, catalogueGeneration);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [onlySaved, setOnlySaved] = useState(false);
  const { value: term } = useDebouncedValue(query, SEARCH_DEBOUNCE_MS);
  // Đọc dần từng trang nên chọn được mọi sản phẩm, không chỉ 50 món đầu.
  const results = useProductResults(api, { q: visibleText(term) ?? undefined, limit: PICK_PAGE }, bootstrapPhase === "ready" && !systemState, PICK_PAGE, PICK_PAGE, "selection", catalogueGeneration);
  // Đang tìm chữ mới thì giữ danh sách cũ, làm mờ: không chớp khung chờ sau mỗi chữ gõ.
  const { shown, held: holding } = useHeldResults(results);
  const products = useMemo(() => getPublicProducts(shown.products), [shown.products]);
  const savedProducts = useLibraryProducts(api, onlySaved ? savedIds : [], reconcileMissing);
  const wasConnectionBlocked = useRef(Boolean(systemState));

  useEffect(() => {
    const shouldReloadSaved = wasConnectionBlocked.current && !systemState && bootstrapPhase === "ready" && onlySaved;
    wasConnectionBlocked.current = Boolean(systemState);
    if (shouldReloadSaved) savedProducts.reload();
  }, [bootstrapPhase, onlySaved, savedProducts.reload, systemState]);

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
  const searching = results.kind === "idle" || results.kind === "loading";
  const failure = results.products.length ? null : results.failure;
  const usesHomeFallback = !onlySaved && !searching && !failure && !products.length && !results.hasMore && Boolean(homeProducts.length);
  // An error/unfinished request is never an empty catalogue. Only a confirmed
  // successful empty response can use valid Home records as its fallback.
  const held = !onlySaved && holding;
  const selectionLoading = onlySaved ? savedProducts.phase === "loading" : searching;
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
        maxLength={INPUT_LIMITS.search} {...SEARCH_FIELD_PROPS} enterKeyHint="search" placeholder={SEARCH_PLACEHOLDER} />
      {query ? <button type="button" aria-label="Xóa chữ đã gõ" onPointerDown={(event) => event.preventDefault()} onClick={() => { setQuery(""); inputRef.current?.focus(); }}><UiIcon name="x" size={18} /></button> : null}
    </div>,
  };
  if (bootstrapPhase === "loading") return <AppShell {...stage}><ResultSkeleton rows={5} /></AppShell>;
  if (systemState) return <AppShell {...stage}><SystemStatePanel state={systemState} onRetry={refresh} /></AppShell>;

  const full = selectedItems.length >= maxItems;
  const plain = !onlySaved && !visibleText(query) && !selectionFailure && !selectionLoading;
  const extra = plain ? getPublicProducts(chosen.products).filter((product) => !visibleProducts.some((item) => item.product_id === product.product_id)) : [];
  const gone = plain && chosen.phase === "ready" && !chosen.failure
    ? selectedItems.filter((item) => chosenFirst.has(item.product_id) && !chosen.products.some((product) => product.product_id === item.product_id)) : [];
  const picks = [...extra, ...visibleProducts].sort((first, second) => Number(chosenFirst.has(second.product_id)) - Number(chosenFirst.has(first.product_id)));
  return (
    <AppShell {...stage}>
      <section className="pick-screen" aria-labelledby="selection-screen-title">
        <div className="chip-links chip-links--toggle">
          <button type="button" aria-pressed={!onlySaved} onClick={() => setOnlySaved(false)}><span>Tất cả</span></button>
          <button type="button" aria-pressed={onlySaved} onClick={() => setOnlySaved(true)}><UiIcon name="heart" size={16} /><span>Đã lưu</span></button>
        </div>
        {selectionLoading && !held ? <ResultSkeleton rows={5} /> : null}
        {selectionFailure ? <SystemStatePanel state={getSystemStateForFailure(selectionFailure)} onRetry={onlySaved ? savedProducts.reload : results.reload} /> : null}
        {usesHomeFallback && visibleProducts.length ? <p className="versus__note">Đang hiển thị các sản phẩm nổi bật của Hoa&nbsp;Nam.</p> : null}
        {!selectionFailure && !selectionLoading && !visibleProducts.length ? <section className="hn-empty" role="status">
          <span className="hn-empty__icon"><UiIcon name={onlySaved && !savedProducts.products.length ? "heart" : "searchX"} size={28} /></span>
          <h2>{onlySaved && !savedProducts.products.length ? "Bạn chưa lưu sản phẩm nào" : "Không tìm thấy sản phẩm phù hợp"}</h2>
          <button type="button" className="hn-empty__link" onClick={() => { setOnlySaved(false); setQuery(""); }}>Xem tất cả sản phẩm</button>
        </section> : null}
        {gone.length ? <ul className="quote-goods" aria-label="Sản phẩm đã ngừng bán">{gone.map((item) => {
          const name = selectedProductSnapshots.find((product) => product.product_id === item.product_id)?.name ?? "Sản phẩm đã chọn";
          return <li key={item.product_id}><PublicImage media={null} alt="" className="pick-row__image" />
            <span className="pick-row__copy"><strong>{name}</strong><span className="quote-goods__gone">Đã ngừng bán
              <button type="button" className="stage-link" onClick={() => removeSelectedItem(item.product_id)} aria-label={`Bỏ ${name} khỏi yêu cầu`}>Bỏ sản phẩm này</button></span></span></li>;
        })}</ul> : null}
        {picks.length ? <div className={`pick-list${held ? " is-held" : ""}`} role="group" aria-label="Danh sách chọn sản phẩm" aria-busy={held ? true : undefined}>
          {picks.map((product) => {
            const checked = selectedIds.has(product.product_id);
            return <ProductPick key={product.product_id} product={product} picked={checked} disabled={!checked && full} label={`Chọn ${getProductModelLabel(product)}`} onClick={() => toggle(product, !checked)} />;
          })}
        </div> : null}
        {!onlySaved && !searching && !failure ? <InfiniteLoadTrigger loading={results.kind === "loading-more"} failure={results.kind === "load-more-error" ? results.failure : null}
          hasMore={results.renderedCount < results.loadedCount || results.hasMore} shown={results.renderedCount} onLoadMore={results.loadMore} /> : null}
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
