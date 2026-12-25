import { CSSProperties, useEffect, useMemo, useState } from "react";
import { useBack, useNavigate } from "@/motion/nav";

import { getProductDisplayName, getPublicProducts, getVisibleCategories, visibleText } from "@/catalogue/catalogue-utils";
import { createProductSelectionSnapshot, getProductModelLabel } from "@/catalogue/product-identity";
import { AppShell } from "@/components/app-shell";
import { BottomSheet, useLingering } from "@/components/bottom-sheet";
import { CatalogueSkeleton, ResultSkeleton } from "@/components/catalogue/catalogue-feedback";
import { ProductPick } from "@/components/catalogue/product-pick";
import { PublicImage } from "@/components/catalogue/public-image";
import { formatSpecText } from "@/components/catalogue/spec-value";
import { ChipChoice } from "@/components/chip-choice";
import { OrderAddButton, OrderPrice } from "@/components/order-controls";
import { SystemStatePanel } from "@/components/system-state-panel";
import { UiIcon } from "@/components/ui-icon";
import { useAppSnackbar } from "@/hooks/use-app-snackbar";
import { useBulkOrder } from "@/hooks/use-bulk-order";
import { getFoundationRoute } from "@/routes";
import { useAppContext } from "@/state/app-context";
import { useCompare } from "@/state/compare-context";
import { useQuoteWorkflow } from "@/state/quote-workflow-context";
import { getSystemStateForFailure } from "@/state/system-state";
import { ApiFailure, CategoryDto, ProductCardDto, ProductDetailDto, isApiSuccess } from "@/types/public-api";

const route = getFoundationRoute("compare");

type CompareUsage = {
  productId: string;
  modelLabel: string;
  usage: string | null;
  features: string[];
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
    const featureLabels = (product.features ?? [])
      .map((feature) => visibleText(feature.label))
      .filter((label): label is string => Boolean(label));

    return {
      productId: product.product_id,
      modelLabel: getProductModelLabel(product),
      // `usage` is dedicated public catalogue copy. The public description is
      // a safe fallback for catalogues which have not populated it yet.
      usage: visibleText(product.usage) ?? visibleText(product.description),
      features: Array.from(new Set(featureLabels)),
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
  const [pickerCandidates, setPickerCandidates] = useState<ProductCardDto[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [pickerFailure, setPickerFailure] = useState<ApiFailure | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addShown, addClosing] = useLingering(addModalOpen || null);
  const [addCandidates, setAddCandidates] = useState<ProductCardDto[]>([]);
  const [addLoading, setAddLoading] = useState(false);
  const [addFailure, setAddFailure] = useState<ApiFailure | null>(null);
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
      setProducts(responses.reduce<ProductDetailDto[]>(
        (all, response) => isApiSuccess(response) ? all.concat(response.data) : all,
        [],
      ));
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
  }, [api, items.length]);

  const pickerCategory = useMemo(
    () => pickerCategories.find((category) => category.code === pickerCategoryCode) ?? null,
    [pickerCategories, pickerCategoryCode],
  );

  useEffect(() => {
    let active = true;
    if (items.length || !pickerCategory) {
      setPickerCandidates([]);
      return () => { active = false; };
    }

    setPickerLoading(true);
    setPickerFailure(null);
    void api.getProducts({ domain: pickerCategory.domain, category: pickerCategory.code, limit: 50 }).then((response) => {
      if (!active) return;
      if (!isApiSuccess(response)) {
        setPickerCandidates([]);
        setPickerFailure(response);
        setPickerLoading(false);
        return;
      }
      setPickerCandidates(getPublicProducts(response.data));
      setPickerLoading(false);
    });
    return () => { active = false; };
  }, [api, items.length, pickerCategory]);

  // The approved second/third-model flow stays on Compare: keep the customer
  // in context and surface only models from the selected product's category.
  // Đọc sẵn danh sách này: danh mục đã hết máy khác thì không mời "Thêm model" nữa.
  useEffect(() => {
    let active = true;
    if (!selectedDomain || !selectedCategoryCode || items.length > 2) {
      setAddCandidates([]);
      return () => { active = false; };
    }

    setAddLoading(true);
    setAddFailure(null);
    void api.getProducts({ domain: selectedDomain, category: selectedCategoryCode, limit: 50 }).then((response) => {
      if (!active) return;
      if (!isApiSuccess(response)) {
        setAddCandidates([]);
        setAddFailure(response);
        setAddLoading(false);
        return;
      }
      const selectedIds = new Set(items.map((item) => item.product_id));
      setAddCandidates(getPublicProducts(response.data).filter((product) => !selectedIds.has(product.product_id)));
      setAddLoading(false);
    });
    return () => { active = false; };
  }, [api, items, reloadToken, selectedCategoryCode, selectedDomain]);

  const categoryName = useMemo(
    () => visibleText(products[0]?.category.display_name) ?? "Danh mục sản phẩm",
    [products],
  );
  const comparisonUsages = useMemo(() => getComparisonUsages(products), [products]);
  const comparisonSpecGroups = useMemo(() => getComparisonSpecGroups(products), [products]);
  const hasComparisonUsage = comparisonUsages.some((item) => item.usage || item.features.length);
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
  const canAddMore = !waiting && items.length < 3 && (addLoading || addFailure !== null || addCandidates.length > 0);
  const addLabel = items.length === 1 ? "Thêm model thứ\u00a0hai" : "Thêm model thứ\u00a0ba";

  return (
    <AppShell route={route} title="So sánh sản phẩm" titleId="compare-heading" subtitle={items.length ? undefined : "Chọn 2–3 model cùng danh mục."} onBack={goBack}>
      {failure ? <SystemStatePanel state={getSystemStateForFailure(failure)} onRetry={() => setReloadToken((current) => current + 1)} /> : null}

      {!items.length ? <section className="versus-start" aria-labelledby="compare-picker-heading">
        {pickerCategories.length ? <ChipChoice name="compare-category" legend="Danh mục so sánh" value={pickerCategoryCode} onChange={setPickerCategoryCode}
          options={pickerCategories.map((category) => ({ value: category.code, label: visibleText(category.display_name) ?? category.code }))} /> : null}
        <h2 id="compare-picker-heading">Chọn model đầu tiên</h2>
        {pickerLoading ? <ResultSkeleton rows={4} />
          : pickerFailure ? <SystemStatePanel state={getSystemStateForFailure(pickerFailure)} onRetry={() => setReloadToken((current) => current + 1)} />
            : pickerCandidates.length ? <div className="pick-list" role="group" aria-label="Danh sách model có thể so sánh">
              {pickerCandidates.map((product) => <ProductPick key={product.product_id} product={product} label={`Thêm ${getProductModelLabel(product)} vào so sánh`} onClick={() => toggle(product)} />)}
            </div> : <p className="versus__note">Chưa có model để so sánh trong danh mục này.</p>}
      </section> : null}

      {items.length ? <section className="versus" aria-labelledby="compare-heading" style={{ "--cols": Math.max(2, items.length) } as CSSProperties}>
        <div className="library-head">
          <output aria-live="polite">Đã chọn {items.length}/3 model</output>
          <button type="button" className="stage-link" onClick={removeAll}>Xóa lựa chọn</button>
        </div>
        <div className="versus__cards" role="group" aria-label="Sản phẩm đang so sánh">
          {products.map((product) => {
            const modelLabel = getProductModelLabel(product);
            return <article className="product-card" key={product.product_id}>
              <button type="button" className="product-card__link" onClick={() => navigate(`/products/${encodeURIComponent(product.slug)}`, { animate: false })} aria-label={`Xem chi tiết ${modelLabel}`}>
                <div className="product-card__media"><PublicImage media={product.cover_media} alt={product.name} className="product-card__image" /></div>
                <span className="product-card__title">
                  <strong className="product-card__name">{getProductDisplayName(product) ?? product.name}</strong>
                  <span className="product-card__identity">{modelLabel}</span>
                </span>
                <OrderPrice product={product} />
              </button>
              <footer className="product-card__actions">
                <button type="button" className="product-card__save" aria-label={`Bỏ ${modelLabel} khỏi so sánh`} onClick={() => toggle(product)}><UiIcon name="x" size={18} strokeWidth={2.2} /></button>
              </footer>
              <div className="product-card__corner"><OrderAddButton product={product} /></div>
            </article>;
          })}
          {waiting ? <CatalogueSkeleton cards={waiting} /> : null}
          {canAddMore ? <button className={`versus__add${items.length === 1 ? " versus__add--tile" : ""}`} type="button" onClick={() => setAddModalOpen(true)}><UiIcon name="listPlus" size={22} />{addLabel}</button> : null}
        </div>
        {items.length === 1 && phase === "ready" ? <p className="versus__note">{canAddMore ? "Chọn thêm một model cùng danh mục để đối chiếu." : `Danh mục ${categoryName} chưa có model khác để so sánh.`}</p> : null}

        {products.length >= 2 ? (
          <div className="versus__facts">
            <section aria-labelledby="compare-spec-heading">
              <h2 id="compare-spec-heading">Thông số kỹ thuật</h2>
              {/* Dính dưới đầu trang: cuộn xa vẫn biết cột nào là máy nào. */}
              <div className="versus__names" aria-hidden="true">{products.map((product) => <b key={product.product_id}>{getProductModelLabel(product)}</b>)}</div>
              {comparisonSpecGroups.length ? comparisonSpecGroups.map((group) => <div className="versus__group" key={group.key} role="group" aria-label={group.label}>
                {comparisonSpecGroups.length > 1 ? <h3>{group.label}</h3> : null}
                {group.rows.map((row) => <dl className="versus__row" key={row.key}>
                  <dt>{row.label}</dt>
                  {products.map((product) => <dd key={product.product_id}><span className="sr-only">{getProductModelLabel(product)}: </span>{row.values.get(product.product_id) ?? "Chưa có"}</dd>)}
                </dl>)}
              </div>) : <p className="versus__note">Chưa có thông số để đối chiếu giữa các model. Gửi yêu cầu để được tư vấn chi tiết.</p>}
            </section>
            {hasComparisonUsage ? <section aria-labelledby="compare-use-heading">
              <h2 id="compare-use-heading">Công dụng và đặc điểm</h2>
              {comparisonUsages.filter((item) => item.usage || item.features.length).map((item) => <article className="versus__usage" key={item.productId}>
                <h3>{item.modelLabel}</h3>
                {item.usage ? <p>{item.usage}</p> : null}
                {item.features.length ? <ul>{item.features.map((feature) => <li key={feature}>{feature}</li>)}</ul> : null}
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

      {addShown ? <BottomSheet title="Thêm sản phẩm so sánh" hint={`Cùng danh mục: ${categoryName}`} closing={addClosing} onClose={() => setAddModalOpen(false)}>
        {addLoading ? <ResultSkeleton rows={3} />
          : addFailure ? <SystemStatePanel state={getSystemStateForFailure(addFailure)} onRetry={() => setReloadToken((current) => current + 1)} />
            : addCandidates.length ? <div className="pick-list" role="group" aria-label="Model có thể thêm vào so sánh">
              {addCandidates.map((product) => <ProductPick key={product.product_id} product={product} label={`Thêm ${getProductModelLabel(product)} vào so sánh`} onClick={() => { toggle(product); setAddModalOpen(false); }} />)}
            </div> : <p className="versus__note">Không còn model phù hợp trong danh mục này.</p>}
      </BottomSheet> : null}
    </AppShell>
  );
};

export default ComparePage;
