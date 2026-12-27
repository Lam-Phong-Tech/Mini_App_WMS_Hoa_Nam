import { CSSProperties, useEffect, useMemo, useState } from "react";
import { useBack, useNavigate } from "@/motion/nav";

import { getProductDisplayName, getVisibleCategories, visibleText } from "@/catalogue/catalogue-utils";
import { getProductTraits, splitHighlights } from "@/catalogue/product-highlights";
import { createProductSelectionSnapshot, getProductModelLabel } from "@/catalogue/product-identity";
import { AppShell } from "@/components/app-shell";
import { BottomSheet, useLingering } from "@/components/bottom-sheet";
import { CatalogueSkeleton, ResultSkeleton } from "@/components/catalogue/catalogue-feedback";
import { ModelPicker, ModelSearchField, PICK_SEARCH_FROM, useCategoryModels } from "@/components/catalogue/model-picker";
import { PublicImage } from "@/components/catalogue/public-image";
import { SearchResultRow } from "@/components/catalogue/search-result-list";
import { breakable, formatSpecText } from "@/components/catalogue/spec-value";
import { ChipChoice } from "@/components/chip-choice";
import { OrderAddButton, OrderPrice, OrderStock } from "@/components/order-controls";
import { SystemStatePanel } from "@/components/system-state-panel";
import { UiIcon } from "@/components/ui-icon";
import { useAppSnackbar } from "@/hooks/use-app-snackbar";
import { useBulkOrder } from "@/hooks/use-bulk-order";
import { useMediaQuery } from "@/hooks/use-media-query";
import { getFoundationRoute } from "@/routes";
import { useAppContext } from "@/state/app-context";
import { useCompare } from "@/state/compare-context";
import { useQuoteWorkflow } from "@/state/quote-workflow-context";
import { getSystemStateForFailure } from "@/state/system-state";
import { ApiFailure, CategoryDto, ProductDetailDto, isApiSuccess } from "@/types/public-api";

const route = getFoundationRoute("compare");

type CompareUsage = {
  productId: string;
  modelLabel: string;
  /** Câu "dùng để làm gì" của sản phẩm. */
  summary: string | null;
  /** Mô tả một câu; mô tả nhiều ý thì nằm trong `points`. */
  usage: string | null;
  points: string[];
};

type CompareSpecRow = {
  key: string;
  label: string;
  values: Map<string, string>;
};

type CompareSpecGroup = {
  key: string;
  label: string;
  rows: CompareSpecRow[];
};

const getComparisonUsages = (products: ProductDetailDto[]): CompareUsage[] =>
  products.map((product) => {
    // `usage` is dedicated public catalogue copy. The public description is
    // a safe fallback for catalogues which have not populated it yet.
    const text = visibleText(product.usage) ?? visibleText(product.description);
    const highlights = splitHighlights(text);
    const summary = visibleText(product.summary);
    const usage = highlights.length > 1 ? null : text;

    return {
      productId: product.product_id,
      modelLabel: getProductModelLabel(product),
      // Câu "dùng để làm gì" đứng đầu; trùng với mô tả thì không lặp lại.
      summary: summary !== text ? summary : null,
      usage,
      points: Array.from(new Set([...(highlights.length > 1 ? highlights : []), ...getProductTraits(product)])),
    };
  });

const getComparisonSpecGroups = (products: ProductDetailDto[]): CompareSpecGroup[] => {
  const groups = new Map<string, CompareSpecGroup>();

  products.forEach((product) => {
    (product.spec_groups ?? []).forEach((group, groupIndex) => {
      const groupLabel = visibleText(group.label) ?? "Thông số kỹ thuật";
      const groupKey = visibleText(group.code)?.toLocaleLowerCase() ?? `${groupLabel.toLocaleLowerCase()}-${groupIndex}`;
      let comparedGroup = groups.get(groupKey);
      if (!comparedGroup) {
        comparedGroup = { key: groupKey, label: groupLabel, rows: [] };
        groups.set(groupKey, comparedGroup);
      }

      (group.items ?? []).forEach((item, itemIndex) => {
        const label = visibleText(item.label);
        const value = visibleText(item.value);
        if (!label || !value) return;

        const unit = visibleText(item.unit);
        const rowKey = visibleText(item.code)?.toLocaleLowerCase() ?? `${label.toLocaleLowerCase()}-${itemIndex}`;
        let row = comparedGroup.rows.find((candidate) => candidate.key === rowKey);
        if (!row) {
          row = { key: rowKey, label, values: new Map<string, string>() };
          comparedGroup.rows.push(row);
        }
        row.values.set(product.product_id, formatSpecText(unit ? `${value} ${unit}` : value));
      });
    });
  });

  return Array.from(groups.values()).filter((group) => group.rows.length > 0);
};

const ComparePage = () => {
  const navigate = useNavigate();
  const goBack = useBack("/home");
  const { api } = useAppContext();
  const { items, clear, restore, toggle } = useCompare();
  const { openSnackbar } = useAppSnackbar();
  const { setSelectedItems, rememberSelectedProducts } = useQuoteWorkflow();
  const [phase, setPhase] = useState<"loading" | "ready">("ready");
  const [loadedProducts, setProducts] = useState<ProductDetailDto[]>([]);
  // A removed model disappears in the same render as the selection counter;
  // do not leave its old facts/cards on screen while remaining details reload.
  const products = useMemo(() => loadedProducts.filter((product) =>
    items.some((item) => item.product_id === product.product_id)), [items, loadedProducts]);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [pickerCategories, setPickerCategories] = useState<CategoryDto[]>([]);
  const [pickerCategoryCode, setPickerCategoryCode] = useState("");
  const [pickerSearch, setPickerSearch] = useState("");
  const [pickerLoading, setPickerLoading] = useState(false);
  const [pickerFailure, setPickerFailure] = useState<ApiFailure | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addShown, addClosing] = useLingering(addModalOpen || null);
  const [addSearch, setAddSearch] = useState("");
  const selectedDomain = items[0]?.domain ?? null;
  const selectedCategoryCode = items[0]?.category_code ?? null;

  useEffect(() => {
    let active = true;
    if (!items.length) {
      setProducts([]);
      setFailure(null);
      setPhase("ready");
      return () => { active = false; };
    }

    setPhase("loading");
    setFailure(null);
    void Promise.all(items.map((item) => api.getProduct(item.slug))).then((responses) => {
      if (!active) return;
      // Món vừa thêm chưa tải được thì chỉ thiếu món đó, các món đang xem vẫn còn.
      setProducts((shown) => items.flatMap((item, index) => {
        const response = responses[index];
        return isApiSuccess(response) ? response.data : shown.find((product) => product.product_id === item.product_id) ?? [];
      }));
      setFailure(responses.find((response): response is ApiFailure => !isApiSuccess(response)) ?? null);
      setPhase("ready");
    });
    return () => { active = false; };
  }, [api, items, reloadToken]);

  // The approved empty comparison screen is a useful starting point rather
  // than a dead end: choose a category, then choose the first model directly.
  useEffect(() => {
    let active = true;
    if (items.length) return () => { active = false; };

    setPickerLoading(true);
    setPickerFailure(null);
    void api.getCategories().then((response) => {
      if (!active) return;
      if (!isApiSuccess(response)) {
        setPickerCategories([]);
        setPickerCategoryCode("");
        setPickerFailure(response);
        setPickerLoading(false);
        return;
      }
      // Danh mục chỉ có một máy thì không có gì để so sánh.
      const categories = getVisibleCategories(response.data).filter((category) => (category.product_count ?? 2) > 1);
      setPickerCategories(categories);
      setPickerCategoryCode((current) => categories.some((category) => category.code === current) ? current : (categories[0]?.code ?? ""));
      setPickerLoading(false);
    });
    return () => { active = false; };
  }, [api, items.length, reloadToken]);

  const pickerCategory = useMemo(
    () => pickerCategories.find((category) => category.code === pickerCategoryCode) ?? null,
    [pickerCategories, pickerCategoryCode],
  );

  // The approved second/third-model flow stays on Compare: keep the customer
  // in context and surface only models from the selected product's category.
  // Đọc sẵn trang đầu của danh mục: đã hết máy khác thì không mời "Thêm model" nữa.
  const sameCategory = useCategoryModels(selectedDomain ?? undefined, items.length < 3 ? selectedCategoryCode ?? undefined : undefined);
  const selectedIds = items.map((item) => item.product_id);

  const categoryName = useMemo(
    () => visibleText(products[0]?.category.display_name) ?? "Danh mục sản phẩm",
    [products],
  );
  const comparisonUsages = useMemo(() => getComparisonUsages(products), [products]);
  const comparisonSpecGroups = useMemo(() => getComparisonSpecGroups(products), [products]);
  const hasComparisonUsage = comparisonUsages.some((item) => item.summary || item.usage || item.points.length);
  const bulkOrder = useBulkOrder(products);
  const requestConsultation = (chosenProducts: ProductDetailDto[]) => {
    setSelectedItems(chosenProducts.map((product) => ({ product_id: product.product_id, variant_id: null, quantity: null })));
    rememberSelectedProducts(chosenProducts.map(createProductSelectionSnapshot));
    // Comparison is a recommendation step. Let the customer review and
    // adjust the chosen models on the multi-product request screen before
    // they reach the contact form.
    navigate("/selection", { animate: false });
  };

  const removeAll = () => {
    const previous = items;
    clear();
    openSnackbar({ text: "Đã xóa danh sách so sánh", type: "default", icon: false, duration: 5000, action: { text: "Hoàn tác", close: true, onClick: () => restore(previous) } });
  };
  const waiting = phase === "loading" ? items.length - products.length : 0;
  const canAddMore = !waiting && items.length < 3
    && (sameCategory.kind === "loading" || sameCategory.kind === "idle" || sameCategory.failure !== null || sameCategory.hasMore
      || sameCategory.loadedProducts.some((product) => !selectedIds.includes(product.product_id)));
  // Ba cột trên điện thoại thì mỗi cột chỉ hơn 100px: tên, mã và giá không đủ chỗ. Xếp thành từng dòng, bảng thông số bên dưới vẫn ba cột.
  const phone = !useMediaQuery("(min-width: 701px)");
  const stacked = phone && (items.length === 3 || document.documentElement.hasAttribute("data-tight-text"));
  const addLabel = items.length === 1 ? "Thêm model thứ\u00a0hai" : "Thêm model thứ\u00a0ba";

  return (
    <AppShell route={route} title="So sánh sản phẩm" titleId="compare-heading" subtitle={items.length ? undefined : "Chọn 2–3 model cùng danh mục."} onBack={goBack}>
      {failure ? <SystemStatePanel state={getSystemStateForFailure(failure)} onRetry={() => setReloadToken((current) => current + 1)} /> : null}

      {!items.length ? <section className="versus-start" aria-labelledby="compare-picker-heading">
        {pickerCategories.length ? <ChipChoice name="compare-category" legend="Danh mục so sánh" value={pickerCategoryCode} onChange={(code) => { setPickerCategoryCode(code); setPickerSearch(""); }}
          options={pickerCategories.map((category) => ({ value: category.code, label: visibleText(category.display_name) ?? category.code }))} />
          : pickerLoading ? <div className="chip-choice chip-choice--loading" aria-hidden="true"><b>Danh mục so sánh</b><div><i /><i /><i /></div></div> : null}
        <h2 id="compare-picker-heading">Chọn model đầu tiên</h2>
        {pickerLoading && !pickerCategories.length ? <ResultSkeleton rows={4} />
          : pickerFailure ? <SystemStatePanel state={getSystemStateForFailure(pickerFailure)} onRetry={() => setReloadToken((current) => current + 1)} />
            : pickerCategory ? <>
              {(pickerCategory.product_count ?? PICK_SEARCH_FROM) >= PICK_SEARCH_FROM ? <ModelSearchField value={pickerSearch} onChange={setPickerSearch} /> : null}
              <ModelPicker aria-label="Danh sách model có thể so sánh" key={pickerCategory.code} domain={pickerCategory.domain} category={pickerCategory.code} search={pickerSearch} exclude={selectedIds} onPick={toggle} />
            </> : <p className="versus__note">Chưa có model để so sánh trong danh mục này.</p>}
      </section> : null}

      {items.length ? <section className={`versus${items.length === 3 ? " versus--three" : ""}`} aria-labelledby="compare-heading" style={{ "--cols": Math.max(2, items.length) } as CSSProperties}>
        <div className="library-head">
          <output aria-live="polite">Đã chọn {items.length}/3 model</output>
          <button type="button" className="stage-link" onClick={removeAll}>Xóa lựa chọn</button>
        </div>
        <div className={stacked ? "result-list" : "versus__cards"} role="group" aria-label="Sản phẩm đang so sánh">
          {products.map((product) => {
            const modelLabel = getProductModelLabel(product);
            if (stacked) return <SearchResultRow key={product.product_id} product={product} returnPath="/compare"
              trailing={<button type="button" className="result-row__remove" aria-label={`Bỏ ${modelLabel} khỏi so sánh`} onClick={() => toggle(product)}><UiIcon name="x" size={18} strokeWidth={2.2} /></button>} />;
            return <article className="product-card" key={product.product_id}>
              <button type="button" className="product-card__link" onClick={() => navigate(`/products/${encodeURIComponent(product.slug)}`, { animate: false })} aria-label={`Xem chi tiết ${modelLabel}`}>
                <div className="product-card__media"><PublicImage media={product.cover_media} alt={product.name} className="product-card__image" /></div>
                <span className="product-card__title">
                  <strong className="product-card__name">{getProductDisplayName(product) ?? product.name}</strong>
                  <span className="product-card__identity">{modelLabel}</span>
                </span>
                <span className="product-card__sale"><OrderPrice product={product} /><OrderStock product={product} /></span>
              </button>
              <footer className="product-card__actions">
                <button type="button" className="product-card__save" aria-label={`Bỏ ${modelLabel} khỏi so sánh`} onClick={() => toggle(product)}><UiIcon name="x" size={18} strokeWidth={2.2} /></button>
              </footer>
              <div className="product-card__corner"><OrderAddButton product={product} /></div>
            </article>;
          })}
          {waiting ? stacked ? <ResultSkeleton rows={waiting} /> : <CatalogueSkeleton cards={waiting} /> : null}
          {canAddMore ? <button className={`versus__add${items.length === 1 ? " versus__add--tile" : ""}`} type="button" onClick={() => { setAddSearch(""); setAddModalOpen(true); }}><UiIcon name="listPlus" size={22} />{addLabel}</button> : null}
        </div>
        {items.length === 1 && phase === "ready" ? <p className="versus__note">{canAddMore ? "Chọn thêm một model cùng danh mục để đối chiếu." : `Danh mục ${categoryName} chưa có model khác để so sánh.`}</p> : null}

        {products.length >= 2 ? (
          <div className="versus__facts">
            <section aria-labelledby="compare-spec-heading">
              <h2 id="compare-spec-heading">Thông số kỹ thuật</h2>
              {/* Dính dưới đầu trang: cuộn xa vẫn biết cột nào là máy nào. */}
              {comparisonSpecGroups.length ? <div className="versus__names" aria-hidden="true">{products.map((product) => <b key={product.product_id}>{breakable(getProductModelLabel(product))}</b>)}</div> : null}
              {comparisonSpecGroups.length ? comparisonSpecGroups.map((group) => <div className="versus__group" key={group.key} role="group" aria-label={group.label}>
                {comparisonSpecGroups.length > 1 ? <h3>{group.label}</h3> : null}
                {group.rows.map((row) => <dl className="versus__row" key={row.key}>
                  <dt>{row.label}</dt>
                  {products.map((product) => <dd key={product.product_id}><span className="sr-only">{getProductModelLabel(product)}: </span>{row.values.has(product.product_id) ? breakable(row.values.get(product.product_id)!) : <i>Chưa có số liệu</i>}</dd>)}
                </dl>)}
              </div>) : <>
                <p className="versus__note">Chưa có thông số để so sánh các model này.</p>
                <button type="button" className="stage-link" onClick={() => requestConsultation(products)}>Nhờ Hoa&nbsp;Nam tư vấn<UiIcon name="chevronRight" size={16} /></button>
              </>}
            </section>
            {hasComparisonUsage ? <section aria-labelledby="compare-use-heading">
              <h2 id="compare-use-heading">Công dụng và đặc điểm</h2>
              {comparisonUsages.filter((item) => item.summary || item.usage || item.points.length).map((item) => <article className="versus__usage" key={item.productId}>
                <h3>{item.modelLabel}</h3>
                {item.summary ? <p>{item.summary}</p> : null}
                {item.usage ? <p>{item.usage}</p> : null}
                {item.points.length ? <ul>{item.points.map((point) => <li key={point}>{point}</li>)}</ul> : null}
              </article>)}
            </section> : null}
          </div>
        ) : null}

        {products.length >= 2 ? (
          <div className="action-bar">
            <button type="button" className="order-button" onClick={bulkOrder?.run ?? (() => requestConsultation(products))}>{bulkOrder?.label ?? <>Tư vấn {products.length} sản phẩm</>}</button>
          </div>
        ) : null}
      </section> : null}

      {addShown && selectedDomain && selectedCategoryCode ? <BottomSheet title="Thêm sản phẩm so sánh" hint={`Cùng danh mục: ${categoryName}`} closing={addClosing} onClose={() => setAddModalOpen(false)}
        tall={sameCategory.loadedCount >= PICK_SEARCH_FROM} head={sameCategory.loadedCount >= PICK_SEARCH_FROM ? <ModelSearchField value={addSearch} onChange={setAddSearch} /> : undefined}>
        <ModelPicker aria-label="Model có thể thêm vào so sánh" domain={selectedDomain} category={selectedCategoryCode} search={addSearch} exclude={selectedIds} onPick={(product) => { toggle(product); setAddModalOpen(false); }} />
      </BottomSheet> : null}
    </AppShell>
  );
};

export default ComparePage;
