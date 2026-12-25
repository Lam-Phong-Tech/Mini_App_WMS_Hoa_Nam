import { countActiveFilters, normalizeProductQuery, serializeProductQuery, visibleText } from "@/catalogue/catalogue-utils";
import type { AvailabilityFilterValue } from "@/catalogue/availability-presentation";
import { CategoryDto, ProductCardDto, ProductQuery } from "@/types/public-api";

/**
 * Tình trạng hàng chỉ lọc trong app (API không có tham số này) nhưng vẫn ghi trên đường dẫn bằng tên riêng,
 * để khách xem một sản phẩm rồi quay lại thì danh sách còn nguyên bộ lọc. `serializeProductQuery` không biết
 * tên này nên nó không bao giờ được gửi lên máy chủ.
 */
export const parseAvailability = (search: string): AvailabilityFilterValue => {
  const value = new URLSearchParams(search).get("stock");
  return value === "IN_STOCK" || value === "PREORDER" ? value : "ALL";
};

export const serializeCatalogueState = (query: ProductQuery, availability: AvailabilityFilterValue): string => {
  const search = serializeProductQuery(query);
  return availability === "ALL" ? search : `${search ? `${search}&` : "?"}stock=${availability}`;
};

/** Catalogue category totals cannot answer a search, feature or availability
 * filter. Those counts stay unknown until the endpoint provides an exact total
 * or the last cursor page has actually been loaded. */
export const getCategoryProductTotal = (
  query: ProductQuery,
  categories: CategoryDto[],
): number | null => {
  const normalized = normalizeProductQuery(query);
  if (normalized.q || normalized.power_source || normalized.feature?.length || Object.keys(normalized.spec ?? {}).length) {
    return null;
  }

  const matching = categories.filter((category) =>
    (!normalized.domain || category.domain === normalized.domain)
    && (!normalized.category || category.code === normalized.category),
  );
  if (normalized.category && !matching.length) return null;
  if (matching.some((category) => typeof category.product_count !== "number"
    || !Number.isInteger(category.product_count) || category.product_count < 0)) return null;
  // Never double count overlapping parent/child categories.
  if (matching.some((category) => category.parent_code
    && matching.some((candidate) => candidate.code === category.parent_code))) return null;

  const unique = new Map(matching.map((category) => [`${category.domain}:${category.code}`, category]));
  return [...unique.values()].reduce((total, category) => total + (category.product_count ?? 0), 0);
};

/** Labels come from public taxonomy, including newly added categories. A raw
 * backend code is not customer-facing copy, even during loading or failure. */
export const getCategoryFilterLabel = (
  code: string,
  categories: CategoryDto[],
  products: ProductCardDto[] = [],
): string => visibleText(categories.find((category) => category.code === code)?.display_name)
  ?? visibleText(products.find((product) => product.category.code === code)?.category.display_name)
  ?? "Danh mục đã chọn";

/** The availability control is a real client-side filter even though its
 * value is not sent to the public catalogue endpoint. Count it together with
 * query filters so the toolbar always reports the customer-visible state.
 * Danh mục đã nằm trong một nhóm hàng nên có danh mục thì không đếm thêm nhóm. */
export const getActiveCatalogueFilterCount = (
  query: ProductQuery,
  availability: AvailabilityFilterValue,
): number => {
  const normalized = normalizeProductQuery(query);
  return countActiveFilters(normalized)
    + Number(Boolean(normalized.domain) && !normalized.category)
    + Number(availability !== "ALL");
};

export const getCatalogueCountCopy = (
  renderedCount: number,
  totalCount: number | null,
  hasMore: boolean,
): { result: string; progress: string } => {
  const exactTotal = typeof totalCount === "number" && Number.isInteger(totalCount)
    && totalCount >= renderedCount && (!hasMore || totalCount > renderedCount)
    ? totalCount
    : hasMore ? null : renderedCount;
  return {
    result: exactTotal === null ? `Đang hiện ${renderedCount} sản phẩm` : `${exactTotal} sản phẩm`,
    progress: exactTotal === null
      ? `Đang hiện ${renderedCount} sản phẩm, còn nữa`
      : `Đã hiển thị ${renderedCount} / ${exactTotal} sản phẩm`,
  };
};
