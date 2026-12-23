import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "@/motion/nav";

import { getAvailabilityLabel, getProductDisplayName, getPublicProducts, getVisibleCategories, isPreorderAvailability, visibleText } from "@/catalogue/catalogue-utils";
import { createProductSelectionSnapshot, getProductModelLabel } from "@/catalogue/product-identity";
import { AppShell } from "@/components/app-shell";
import { CatalogueSkeleton } from "@/components/catalogue/catalogue-feedback";
import { PublicImage } from "@/components/catalogue/public-image";
import { SystemStatePanel } from "@/components/system-state-panel";
import { UiIcon } from "@/components/ui-icon";
import { getFoundationRoute } from "@/routes";
import { useAppContext } from "@/state/app-context";
import { useCompare } from "@/state/compare-context";
import { useQuoteWorkflow } from "@/state/quote-workflow-context";
import { useOrderCart } from "@/state/order-context";
import { OrderPrice } from "@/components/order-controls";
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
        row.values.set(product.product_id, unit ? `${value} ${unit}` : value);
      });
    });
  });

  return Array.from(groups.values()).filter((group) => group.rows.length > 0);
};

const ComparePage = () => {
  const navigate = useNavigate();
  const orderCart = useOrderCart();
  const { api } = useAppContext();
  const { items, clear, toggle } = useCompare();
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
      const categories = getVisibleCategories(response.data);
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
  useEffect(() => {
    let active = true;
    if (!addModalOpen || !selectedDomain || !selectedCategoryCode) {
      if (!addModalOpen) setAddCandidates([]);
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
  }, [addModalOpen, api, items, selectedCategoryCode, selectedDomain]);

  const categoryName = useMemo(
    () => visibleText(products[0]?.category.display_name) ?? "Danh mục sản phẩm",
    [products],
  );
  const comparisonUsages = useMemo(() => getComparisonUsages(products), [products]);
  const comparisonSpecGroups = useMemo(() => getComparisonSpecGroups(products), [products]);
  const hasComparisonUsage = comparisonUsages.some((item) => item.usage || item.features.length);
  const requestConsultation = (chosenProducts: ProductDetailDto[]) => {
    if (orderCart) { chosenProducts.forEach((product) => orderCart.add(product)); navigate("/cart", { animate: false }); return; }
    setSelectedItems(chosenProducts.map((product) => ({ product_id: product.product_id, variant_id: null, quantity: null })));
    rememberSelectedProducts(chosenProducts.map(createProductSelectionSnapshot));
    // Comparison is a recommendation step. Let the customer review and
    // adjust the chosen models on the multi-product request screen before
    // they reach the contact form.
    navigate("/selection", { animate: false });
  };

  return (
    <AppShell route={route}>
      <section className="compare-screen" aria-labelledby="compare-heading">
        <button className="compare-back" type="button" onClick={() => navigate("/home", { animate: false })}>
          <UiIcon name="arrowLeft" size={19} /> Trang chủ
        </button>

        <header className="compare-heading">
          <h1 id="compare-heading">So sánh sản phẩm</h1>
          <p>Chọn 2–3 model cùng danh mục. Xem từng tiêu chí để tìm sản phẩm phù hợp.</p>
        </header>

        <div className="compare-toolbar">
          <output aria-live="polite">{items.length}/3 sản phẩm đã chọn</output>
          {items.length ? (
            <button type="button" onClick={clear}>
              <UiIcon name="trash" size={20} /> Xóa lựa chọn
            </button>
          ) : null}
        </div>

        {phase === "loading" && !products.length ? <CatalogueSkeleton cards={2} /> : null}
        {failure ? <SystemStatePanel state={getSystemStateForFailure(failure)} onRetry={() => setReloadToken((current) => current + 1)} /> : null}

        {!items.length ? (
          <section className="compare-picker" aria-labelledby="compare-picker-heading">
            <label htmlFor="compare-picker-category">Danh mục so sánh</label>
            <select
              id="compare-picker-category"
              value={pickerCategoryCode}
              disabled={pickerLoading || !pickerCategories.length}
              onChange={(event) => setPickerCategoryCode(event.target.value)}
            >
              {pickerCategories.map((category) => <option key={category.code} value={category.code}>{category.display_name}</option>)}
            </select>
            <h2 id="compare-picker-heading">Chọn model đầu tiên</h2>
            {pickerLoading ? <CatalogueSkeleton cards={2} /> : null}
            {pickerFailure ? <SystemStatePanel state={getSystemStateForFailure(pickerFailure)} onRetry={() => setReloadToken((current) => current + 1)} /> : null}
            {!pickerLoading && !pickerFailure && !pickerCandidates.length ? <p className="compare-picker__empty">Chưa có model để so sánh trong danh mục này.</p> : null}
            {!pickerLoading && !pickerFailure ? (
              <div className="compare-picker__list" aria-label="Danh sách model có thể so sánh">
                {pickerCandidates.map((product) => (
                  <button key={product.product_id} type="button" onClick={() => toggle(product)} aria-label={`Thêm ${getProductModelLabel(product)} vào so sánh`}>
                    <PublicImage media={product.cover_media} alt={product.name} />
                    <span>
                      <strong>{getProductModelLabel(product)}</strong>
                      <small>{getProductDisplayName(product) ?? product.name}</small>
                    </span>
                    <UiIcon name="listPlus" size={22} />
                  </button>
                ))}
              </div>
            ) : null}
          </section>
        ) : null}

        {products.length ? (
          <>
            <p className="compare-category-name">{categoryName}</p>
            <div className="compare-roster" aria-label="Sản phẩm đang so sánh">
              {products.map((product) => {
                const preorder = isPreorderAvailability(product.availability);
                const modelLabel = getProductModelLabel(product);
                return (
                  <article className="compare-card" key={product.product_id}>
                    <button
                      className="compare-open"
                      type="button"
                      onClick={() => navigate(`/products/${encodeURIComponent(product.slug)}`, { animate: false })}
                      aria-label={`Xem chi tiết ${modelLabel}`}
                    >
                      <PublicImage media={product.cover_media} alt={product.name} />
                      <span className="compare-card-copy">
                        <strong>{modelLabel}</strong>
                        <span>{getProductDisplayName(product) ?? product.name}</span>
                        <OrderPrice product={product} />
                        <span className={`compare-stock${preorder ? " is-preorder" : ""}`}>
                          <UiIcon name={preorder ? "clock" : "checkCircle"} size={14} />
                          {getAvailabilityLabel(product.availability)}
                        </span>
                      </span>
                    </button>
                    <button className="compare-remove" type="button" onClick={() => toggle(product)} aria-label={`Bỏ ${modelLabel} khỏi so sánh`}>
                      <UiIcon name="x" size={22} />
                    </button>
                    <button className="compare-one-request" type="button" onClick={() => requestConsultation([product])}>
                      {orderCart ? "Đặt model này" : "Tư vấn model này"} <UiIcon name="arrowRight" size={18} />
                    </button>
                  </article>
                );
              })}
            </div>

            {items.length < 3 ? (
              <button className="compare-add" type="button" onClick={() => setAddModalOpen(true)}>
                <UiIcon name="listPlus" size={20} /> {items.length === 1 ? "Thêm model thứ hai" : "Thêm model thứ ba"}
              </button>
            ) : null}

            {items.length === 1 && phase === "ready" ? (
              <p className="compare-selection-note">Chọn thêm một model cùng danh mục để đối chiếu.</p>
            ) : null}

            {products.length >= 2 ? (
              <div className="compare-features">
                <section className="compare-feature" aria-labelledby="compare-use-heading">
                  <h2 id="compare-use-heading">Công dụng &amp; đặc điểm</h2>
                  {hasComparisonUsage ? (
                    <div className="compare-model-facts" aria-label="Công dụng và đặc điểm theo từng model">
                      {comparisonUsages.map((item) => (
                        <article className="compare-model-fact" key={item.productId}>
                          <h3>{item.modelLabel}</h3>
                          {item.usage ? <p>{item.usage}</p> : <p className="compare-empty-value">—</p>}
                          {item.features.length ? (
                            <ul className="compare-feature-list">
                              {item.features.map((feature) => <li key={feature}>{feature}</li>)}
                            </ul>
                          ) : null}
                        </article>
                      ))}
                    </div>
                  ) : <p>Chưa có thông tin công dụng để đối chiếu. Hoa Nam sẽ tư vấn theo nhu cầu của bạn.</p>}
                </section>
                <section className="compare-feature" aria-labelledby="compare-spec-heading">
                  <h2 id="compare-spec-heading">Thông số kỹ thuật</h2>
                  {comparisonSpecGroups.length ? (
                    <div className="compare-spec-groups" aria-label="Thông số kỹ thuật theo từng model">
                      {comparisonSpecGroups.map((group) => (
                        <section className="compare-spec-group" key={group.key} aria-label={group.label}>
                          {comparisonSpecGroups.length > 1 ? <h3>{group.label}</h3> : null}
                          {group.rows.map((row) => (
                            <div className="compare-spec-row" key={row.key}>
                              <strong>{row.label}</strong>
                              <div className="compare-spec-values">
                                {products.map((product) => (
                                  <div key={product.product_id}>
                                    <span>{getProductModelLabel(product)}</span>
                                    <b>{row.values.get(product.product_id) ?? "—"}</b>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </section>
                      ))}
                    </div>
                  ) : <p>Chưa có thông số để đối chiếu giữa các model. Gửi yêu cầu để được tư vấn chi tiết.</p>}
                </section>
              </div>
            ) : null}

            {products.length >= 1 ? (
              <div className="compare-actions">
                <button type="button" onClick={() => requestConsultation(products)}>
                  {orderCart ? <>Thêm vào giỏ {products.length} sản phẩm</> : <>Tư vấn {products.length} sản phẩm</>} <UiIcon name="arrowRight" size={20} />
                </button>
              </div>
            ) : null}
          </>
        ) : null}

        {addModalOpen ? (
          <div className="compare-add-modal" role="presentation">
            <button className="compare-add-modal__backdrop" type="button" aria-label="Đóng chọn model" onClick={() => setAddModalOpen(false)} />
            <section className="compare-add-modal__dialog" role="dialog" aria-modal="true" aria-labelledby="compare-add-modal-title">
              <header>
                <h2 id="compare-add-modal-title">Thêm sản phẩm so sánh</h2>
                <button type="button" aria-label="Đóng chọn model" onClick={() => setAddModalOpen(false)}>
                  <UiIcon name="x" size={22} />
                </button>
              </header>
              <p>Các model thuộc {categoryName.toLocaleLowerCase()}.</p>
              {addLoading ? <CatalogueSkeleton cards={2} /> : null}
              {addFailure ? <SystemStatePanel state={getSystemStateForFailure(addFailure)} onRetry={() => setAddModalOpen(false)} /> : null}
              {!addLoading && !addFailure && !addCandidates.length ? <p className="compare-add-modal__empty">Không còn model phù hợp trong danh mục này.</p> : null}
              {!addLoading && !addFailure && addCandidates.length ? (
                <div className="compare-add-modal__list" aria-label="Model có thể thêm vào so sánh">
                  {addCandidates.map((product) => (
                    <button
                      key={product.product_id}
                      type="button"
                      aria-label={`Thêm ${getProductModelLabel(product)} vào so sánh`}
                      onClick={() => { toggle(product); setAddModalOpen(false); }}
                    >
                      <PublicImage media={product.cover_media} alt={product.name} />
                      <span>
                        <strong>{getProductModelLabel(product)}</strong>
                        <small>{getProductDisplayName(product) ?? product.name}</small>
                      </span>
                      <UiIcon name="listPlus" size={22} />
                    </button>
                  ))}
                </div>
              ) : null}
            </section>
          </div>
        ) : null}
      </section>
    </AppShell>
  );
};

export default ComparePage;
