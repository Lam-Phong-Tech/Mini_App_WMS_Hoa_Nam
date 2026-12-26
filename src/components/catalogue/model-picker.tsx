import { useRef } from "react";

import { getPublicProducts, SEARCH_DEBOUNCE_MS, visibleText } from "@/catalogue/catalogue-utils";
import { getProductModelLabel } from "@/catalogue/product-identity";
import { CatalogueFailure, InfiniteLoadTrigger, ResultSkeleton } from "@/components/catalogue/catalogue-feedback";
import { ProductPick } from "@/components/catalogue/product-pick";
import { UiIcon } from "@/components/ui-icon";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useHeldResults, useProductResults } from "@/hooks/use-product-results";
import { useAppContext } from "@/state/app-context";
import { DomainCode, ProductCardDto } from "@/types/public-api";
import { INPUT_LIMITS, limitTyping, SEARCH_FIELD_PROPS, SEARCH_PLACEHOLDER } from "@/validation/text-input";

const PICK_PAGE = 50;
/** Danh mục có từng này máy trở lên thì mới cần ô tìm. */
export const PICK_SEARCH_FROM = 9;

/** Mọi máy của một danh mục, đọc dần từng trang. Hai nơi cùng hỏi một danh mục thì dùng chung một lần tải. */
export const useCategoryModels = (domain?: DomainCode, category?: string, search = "") => {
  const { api, catalogueGeneration } = useAppContext();
  return useProductResults(
    api, { domain, category, q: visibleText(search) ?? undefined, limit: PICK_PAGE }, Boolean(category), PICK_PAGE, PICK_PAGE, "compare", catalogueGeneration,
  );
};

export const ModelSearchField = ({ value, onChange }: { value: string; onChange: (value: string) => void }) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  return <label className="sheet-search">
    <UiIcon name="search" size={20} />
    <input ref={inputRef} type="search" enterKeyHint="search" value={value} placeholder={SEARCH_PLACEHOLDER} aria-label="Tìm model trong danh mục"
      maxLength={INPUT_LIMITS.search} {...SEARCH_FIELD_PROPS} onChange={(event) => onChange(limitTyping(event.target.value, INPUT_LIMITS.search))}
      onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) event.currentTarget.blur(); }} />
    {value ? <button type="button" aria-label="Xóa chữ đã gõ" onClick={() => { onChange(""); inputRef.current?.focus(); }}><UiIcon name="x" size={18} /></button> : null}
  </label>;
};

/** Danh sách chọn máy để so sánh: đủ cả danh mục, cuộn tới cuối thì tải thêm. */
export const ModelPicker = ({ domain, category, search, exclude, onPick, "aria-label": label }: {
  domain: DomainCode;
  category: string;
  search: string;
  /** Máy đang so sánh thì không hiện lại. */
  exclude: string[];
  onPick: (product: ProductCardDto) => void;
  "aria-label": string;
}) => {
  const { value: term } = useDebouncedValue(search, SEARCH_DEBOUNCE_MS);
  const results = useCategoryModels(domain, category, term);
  const { shown, held } = useHeldResults(results);
  const products = getPublicProducts(shown.products).filter((product) => !exclude.includes(product.product_id));
  if (!products.length && (results.kind === "idle" || results.kind === "loading")) return <ResultSkeleton rows={4} />;
  if (!shown.products.length && results.failure) return <CatalogueFailure failure={results.failure} onRetry={results.reload} />;
  if (!products.length && !results.hasMore) return <p className="versus__note" role="status">{visibleText(search) ? `Không tìm thấy “${visibleText(search)}” trong danh mục này.` : "Không còn model phù hợp trong danh mục này."}</p>;
  return <>
    <div className={`pick-list${held ? " is-held" : ""}`} role="group" aria-label={label} aria-busy={held ? true : undefined}>
      {products.map((product) => <ProductPick key={product.product_id} product={product} label={`Thêm ${getProductModelLabel(product)} vào so sánh`} onClick={() => onPick(product)} />)}
    </div>
    {held ? null : <InfiniteLoadTrigger loading={results.kind === "loading-more"} failure={results.kind === "load-more-error" ? results.failure : null}
      hasMore={results.renderedCount < results.loadedCount || results.hasMore} shown={results.renderedCount} onLoadMore={results.loadMore} />}
  </>;
};
