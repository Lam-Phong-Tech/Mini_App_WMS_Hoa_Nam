import { useEffect, useState } from "react";

import { AVAILABILITY_PRESENTATION, AvailabilityFilterValue } from "@/catalogue/availability-presentation";
import { getCategoryProductTotal } from "@/catalogue/catalogue-filter-utils";
import { normalizeProductQuery, productQueryCacheKey, visibleText } from "@/catalogue/catalogue-utils";
import { DOMAIN_PRESENTATION } from "@/catalogue/category-presentation";
import { BottomSheet, useLingering } from "@/components/bottom-sheet";
import { ChipChoice } from "@/components/chip-choice";
import { useCatalogueCategories } from "@/hooks/use-catalogue-categories";
import { PublicApiAdapter } from "@/services/public-api";
import { useOrderCart } from "@/state/order-context";
import { DomainCode, DomainDto, ProductQuery, ProductSort } from "@/types/public-api";


interface FilterSheetProps {
  visible: boolean;
  api: PublicApiAdapter;
  query: ProductQuery;
  availability: AvailabilityFilterValue;
  domains: DomainDto[];
  /** Số sản phẩm đang hiện ngoài danh sách; chỉ đúng khi khách chưa đổi gì trong tấm. */
  productCount?: number;
  onClose: () => void;
  onApply: (query: ProductQuery, availability: AvailabilityFilterValue) => void;
}

const AVAILABILITY_OPTIONS: { value: AvailabilityFilterValue; label: string }[] = [
  { value: "ALL", label: "Tất cả" },
  { value: "IN_STOCK", label: AVAILABILITY_PRESENTATION.IN_STOCK.label },
  { value: "PREORDER", label: AVAILABILITY_PRESENTATION.PREORDER.label },
];

const SORT_OPTIONS: { value: ProductSort; label: string }[] = [
  { value: "featured", label: "Mặc định" },
  { value: "name_asc", label: "Tên A–Z" },
];

/** Đường dẫn cũ `updated_desc` vẫn mở được, nhưng tấm lọc không còn kiểu xếp này. */
const toSheetQuery = (query: ProductQuery): ProductQuery =>
  normalizeProductQuery({ ...query, cursor: undefined, sort: query.sort === "updated_desc" ? "featured" : query.sort });

export const FilterSheet = ({ visible, api, query, availability, domains, productCount, onClose, onApply }: FilterSheetProps) => {
  const [shown, closing] = useLingering(visible || null);
  const [draft, setDraft] = useState<ProductQuery>(() => toSheetQuery(query));
  const [draftAvailability, setDraftAvailability] = useState<AvailabilityFilterValue>(availability);
  // Lấy danh mục của mọi nhóm một lần: đổi nhóm trong tấm không phải tải lại, và biết nhóm nào chưa có hàng.
  const categories = useCatalogueCategories(api, undefined, visible);
  // Xếp theo hàng bán chạy cần API P12, chỉ có khi app nhận đặt hàng.
  const ordering = useOrderCart() !== null;

  useEffect(() => {
    if (!visible) return;
    setDraft(toSheetQuery(query));
    setDraftAvailability(availability);
  }, [availability, query, visible]);

  if (!shown) return null;

  const untouched = draftAvailability === availability && productQueryCacheKey(draft) === productQueryCacheKey(toSheetQuery(query));
  const count = untouched && typeof productCount === "number" ? productCount
    : draftAvailability === "ALL" && categories.kind !== "loading" && categories.kind !== "error" ? getCategoryProductTotal(draft, categories.categories) : null;
  const change = (patch: Partial<ProductQuery>) => setDraft((current) => normalizeProductQuery({ ...current, home_category: undefined, power_source: undefined, feature: undefined, spec: undefined, ...patch }));
  const clear = () => {
    setDraft(normalizeProductQuery({ q: query.q, sort: "featured" }));
    setDraftAvailability("ALL");
  };
  // Danh mục chưa có sản phẩm nào thì chọn vào chỉ ra danh sách trống.
  const categoryOptions = categories.categories.filter((category) => (!draft.domain || category.domain === draft.domain)
    && (category.product_count !== 0 || category.code === draft.category));
  const domainOptions = domains.filter((domain) => domain.code === draft.domain
    || !categories.categories.length || getCategoryProductTotal({ domain: domain.code }, categories.categories) !== 0);
  const sort = draft.sort ?? "featured";
  const sortOptions = ordering || sort === "best_selling" ? [SORT_OPTIONS[0], { value: "best_selling" as const, label: "Bán chạy" }, ...SORT_OPTIONS.slice(1)] : SORT_OPTIONS;

  return <BottomSheet className="filter-sheet" title="Lọc và sắp xếp" closing={closing} onClose={onClose}
    foot={<>
      <button type="button" className="order-button order-button--secondary filter-sheet__clear" onClick={clear}>Xóa bộ lọc</button>
      <button type="button" className="order-button filter-sheet__apply" onClick={() => onApply(draft, draftAvailability)}>{count === null ? "Áp dụng" : `Xem ${count} sản phẩm`}</button>
    </>}>
    <ChipChoice<AvailabilityFilterValue> wrap name="filter-availability" legend="Trạng thái hàng" value={draftAvailability} options={AVAILABILITY_OPTIONS} onChange={setDraftAvailability} />
    {domainOptions.length > 1 ? <ChipChoice<DomainCode | ""> wrap name="filter-domain" legend="Nhóm sản phẩm" value={draft.domain ?? ""}
      options={[{ value: "", label: "Tất cả" }, ...domainOptions.map((domain) => ({ value: domain.code, label: DOMAIN_PRESENTATION[domain.code]?.tabLabel ?? visibleText(domain.display_name) ?? domain.code }))]}
      onChange={(domain) => change({ domain: domain || undefined, category: undefined })} /> : null}
    {categories.failure ? <div className="chip-choice chip-choice--failed" role="alert"><b>Danh mục</b><p>Chưa tải được danh mục.<button type="button" className="stage-link" onClick={categories.reload}>Thử lại</button></p></div>
      : categories.kind === "loading" ? <div className="chip-choice chip-choice--loading" role="status" aria-label="Đang tải danh mục"><b>Danh mục</b><div aria-hidden="true"><i /><i /><i /><i /></div></div>
        : categoryOptions.length ? <ChipChoice wrap name="filter-category" legend="Danh mục" value={draft.category ?? ""}
          options={[{ value: "", label: "Tất cả" }, ...categoryOptions.map((category) => ({ value: category.code, label: visibleText(category.display_name) ?? category.code }))]}
          onChange={(category) => change({ category: category || undefined })} /> : null}
    <ChipChoice<ProductSort> wrap name="filter-sort" legend="Sắp xếp" value={sort} options={sortOptions} onChange={(value) => change({ sort: value })} />
  </BottomSheet>;
};
