import { cleanLine, toSearchTerm } from "@/validation/text-input";
import { isPackagedImage } from "@/catalogue/machine-images";
import {
  CategoryDto,
  DOMAIN_CODES,
  DomainDto,
  DomainCode,
  FacetDto,
  HomeSectionDto,
  MediaDto,
  ProductCardDto,
  ProductDetailDto,
  ProductQuery,
  ProductSort,
  PublicAvailability,
  VariantDto,
} from "@/types/public-api";
import { AVAILABILITY_PRESENTATION } from "@/catalogue/availability-presentation";

export const MOBILE_TOUCH_TARGET_PX = 44;
export const SEARCH_DEBOUNCE_MS = 220;
export const PRODUCT_PAGE_LIMIT = 20;
export const PROGRESSIVE_INITIAL_BATCH = 4;
export const PROGRESSIVE_BATCH_SIZE = 4;
export const RELATED_INITIAL_BATCH = 2;
export const RELATED_BATCH_SIZE = 2;
export const VIRTUAL_PRODUCT_THRESHOLD = 80;

const EMPTY_MARKERS = new Set(["", "-", "n/a", "null", "undefined"]);
const SORTS: ProductSort[] = ["featured", "updated_desc", "name_asc", "best_selling"];

export const visibleText = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return EMPTY_MARKERS.has(normalized.toLocaleLowerCase()) ? null : normalized;
};

export const isPublicMediaUrl = (value: unknown): value is string => {
  const text = visibleText(value);
  if (!text) return false;

  // The app's own bundled files: root paths, and "./" paths from a build
  // with a relative base (Zalo Device and the web preview).
  if (text.startsWith("/") || text.startsWith("./") || isPackagedImage(text)) return true;
  // Pictures embedded in the single-file web preview.
  if (/^data:image\/(?:png|jpeg|webp|gif);base64,/.test(text)) return true;

  try {
    const url = new URL(text);
    return url.protocol === "https:";
  } catch {
    return false;
  }
};

export const isEligiblePublicProduct = (
  product: Pick<ProductCardDto, "availability" | "name" | "slug" | "product_id">,
): boolean =>
  (product.availability === "IN_STOCK" || product.availability === "PREORDER") &&
  Boolean(visibleText(product.name)) &&
  Boolean(visibleText(product.slug)) &&
  Boolean(visibleText(product.product_id));

export const isPreorderAvailability = (availability: PublicAvailability): boolean =>
  availability === "PREORDER";

/** Khách đã chốt: còn hàng thì hiện số lượng còn, hết hàng thì ghi "Đặt trước" (không ghi "Hết hàng").
 * Máy chủ chưa công bố số lượng thì chỉ ghi "Sẵn hàng", không đoán số. */
export const getAvailabilityLabel = (availability: PublicAvailability, stock?: number | null, unit = "chiếc"): string =>
  availability === "IN_STOCK" && typeof stock === "number" && stock > 0
    ? `Còn ${stock.toLocaleString("vi-VN")}\u00a0${unit.toLocaleLowerCase("vi")}` : AVAILABILITY_PRESENTATION[availability].label;


/** "8 chi tiết", "13 mm", "1 thùng", "1 triệu": số không đứng cuối dòng một mình, tách khỏi đơn vị của nó. */
export const keepUnits = (text: string): string => text
  .replace(/(\d) (?=(?:mm|cm|m|kg|g|V|W|Ah|inch|chi tiết|pin|món|thùng|chiếc|cái|bộ|sản phẩm|triệu|₫|năm|tháng|ngày|giờ)(?![\p{L}\d]))/gu, "$1\u00a0")
  .replace(/chi tiết/gu, "chi\u00a0tiết")
  // "Bộ combo không / dây không chổi than" đọc sai nghĩa: các cụm này đi liền nhau.
  .replace(/(không) (dây)|(chổi) (than)|(bu) (lông)|(dụng) (cụ)|(đầu) (vít)|(cờ) (lê)|(đo) (lường)|(chiếu) (sáng)|(thiết) (bị)|(bê) (tông)|(làm) (vườn)|(làm) (sạch)|(phát) (điện)/giu, (words) => words.replace(" ", "\u00a0"));

/** The public API may append the model and variant group to a marketing name
 * (for example, `Tên sản phẩm - DCZC02-26 (EM/FK/H2K/Z)`).  The model is
 * rendered in its own UI field, so repeating that suffix turns a two-line
 * title into three lines and diverges from the approved product cards.
 * Dữ liệu thật dùng cả gạch nối "-" lẫn gạch ngang dài "–" / "—" trước mã
 * (khoảng một phần ba số sản phẩm), nên nhận mọi loại gạch. */
export const getProductDisplayName = (
  product: Pick<ProductCardDto, "name" | "model" | "primary_code">,
): string | null => {
  const name = visibleText(product.name);
  const model = visibleText(product.model);
  const primaryCode = visibleText(product.primary_code);
  if (!name) return null;

  const suffix = primaryCode ?? model;
  if (!suffix) return keepUnits(name);
  const escapedSuffix = suffix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return keepUnits(name.replace(new RegExp(`\\s*[-\u2010-\u2015\u2212]\\s*${escapedSuffix}(?:\\s*\\([^)]*\\))?\\s*$`, "iu"), "").trim() || name);
};

export const getPublicProducts = (
  products: ProductCardDto[] | undefined,
): ProductCardDto[] => (products ?? []).filter(isEligiblePublicProduct);

const isProductCard = (
  item: CategoryDto | ProductCardDto,
): item is ProductCardDto => "product_id" in item;

export const getVisibleHomeSections = (
  sections: HomeSectionDto[] | undefined,
): HomeSectionDto[] =>
  (sections ?? []).filter((section) => {
    if (!visibleText(section.title)) return false;
    return section.items.some((item) =>
      isProductCard(item)
        ? isEligiblePublicProduct(item)
        : Boolean(visibleText(item.display_name) && visibleText(item.code)),
    );
  });

export const getVisibleCategories = (
  categories: CategoryDto[] | undefined,
): CategoryDto[] =>
  (categories ?? []).filter(
    (category) => Boolean(visibleText(category.code) && visibleText(category.display_name)),
  );

/** Keep the three public domain codes in the approved visual order without
 * manufacturing a missing DTO record or its display name. */
export const getCanonicalDomains = (
  domains: DomainDto[] | undefined,
): DomainDto[] => Array.from(DOMAIN_CODES).reduce<DomainDto[]>((ordered, code) => {
  const match = (domains ?? []).find((domain) => domain.code === code && visibleText(domain.display_name));
  if (match) ordered.push(match);
  return ordered;
}, []);

/** The UI may reveal only a small batch even when one opaque API page has been
 * loaded. This never changes the server cursor or pretends more records exist. */
export const getNextRenderedProductCount = (
  loadedCount: number,
  currentRenderedCount: number,
  batchSize = PROGRESSIVE_BATCH_SIZE,
): number => Math.min(
  Math.max(0, loadedCount),
  Math.max(0, currentRenderedCount) + Math.max(1, batchSize),
);

export const isVirtualProductGridEligible = (
  loadedEligibleCount: number,
  renderedEligibleCount: number,
): boolean =>
  loadedEligibleCount >= VIRTUAL_PRODUCT_THRESHOLD &&
  renderedEligibleCount >= VIRTUAL_PRODUCT_THRESHOLD;

export const getVisibleVariants = (
  variants: VariantDto[] | undefined,
): VariantDto[] =>
  (variants ?? []).filter(
    (variant) =>
      (variant.availability === "IN_STOCK" || variant.availability === "PREORDER") &&
      Boolean(visibleText(variant.variant_id) && visibleText(variant.variant_name)),
  );

export const getProductMedia = (
  product: Pick<ProductDetailDto, "media" | "cover_media">,
  variant: VariantDto | null = null,
): MediaDto[] => {
  const candidateMedia = variant?.media?.length ? variant.media : product.media?.length ? product.media : product.cover_media ? [product.cover_media] : [];
  const seen = new Set<string>();

  return candidateMedia
    .filter((media) => isPublicMediaUrl(media.url))
    .filter((media) => {
      if (seen.has(media.media_id)) return false;
      seen.add(media.media_id);
      return true;
    })
    .sort((first, second) => first.sort_order - second.sort_order);
};

export interface VisibleDetailSections {
  description: boolean;
  features: boolean;
  specs: boolean;
  variants: boolean;
  media: boolean;
  bundle: boolean;
  compatibility: boolean;
}

export const getVisibleDetailSections = (
  product: ProductDetailDto,
): VisibleDetailSections => ({
  description: Boolean(visibleText(product.description)),
  features: Boolean(product.features?.some((feature) => visibleText(feature.label))),
  specs: Boolean(
    product.spec_groups?.some((group) =>
      visibleText(group.label) && group.items.some((item) => visibleText(item.label) && visibleText(item.value)),
    ),
  ),
  variants: getVisibleVariants(product.variants).length > 0,
  media: getProductMedia(product).length > 0,
  bundle: Boolean(product.bundle_items?.some((item) => visibleText(item.label))),
  compatibility: Boolean(product.compatibility?.some((item) => visibleText(item.label))),
});

export const normalizeSearchText = (value: string): string =>
  value
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLocaleLowerCase()
    .replace(/\s+/g, " ");

/**
 * This rank is a client-side assertion of the G0 search contract. The server remains
 * authoritative because cursor results must not be re-sorted by the Mini App.
 */
export const getSearchMatchRank = (
  query: string,
  product: Pick<ProductCardDto, "model" | "primary_code" | "name" | "category">,
): number => {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return 3;
  const model = visibleText(product.model);
  const primaryCode = visibleText(product.primary_code);

  if (
    normalizeSearchText(model ?? "") === normalizedQuery ||
    normalizeSearchText(primaryCode ?? "") === normalizedQuery
  ) {
    return 0;
  }

  if (normalizeSearchText(product.name).startsWith(normalizedQuery)) return 1;
  if (normalizeSearchText(product.category.display_name).includes(normalizedQuery)) return 2;
  return 3;
};

/** Giá trị lọc đến từ đường dẫn nên được giới hạn như mọi ô nhập khác. */
const MAX_FILTER_VALUES = 20;
const filterText = (value: unknown): string | null =>
  typeof value === "string" ? visibleText(cleanLine(value).slice(0, 100)) : null;

const uniqueTextValues = (values: string[] | undefined): string[] | undefined => {
  const unique = Array.from(
    new Set((values ?? []).slice(0, MAX_FILTER_VALUES).map((value) => filterText(value)).filter((value): value is string => Boolean(value))),
  );
  return unique.length ? unique : undefined;
};

export const normalizeProductQuery = (query: ProductQuery): ProductQuery => {
  const q = visibleText(toSearchTerm(query.q));
  const category = filterText(query.category);
  const powerSource = filterText(query.power_source);
  const feature = uniqueTextValues(query.feature);
  const spec = Object.entries(query.spec ?? {}).reduce<Record<string, string | string[]>>(
    (result, [code, value]) => {
      if (!/^[a-z][a-z0-9_]{0,63}$/.test(code)) return result;
      const values = uniqueTextValues(Array.isArray(value) ? value : [value]);
      if (values?.length) result[code] = values.length === 1 ? values[0] : values;
      return result;
    },
    {},
  );

  return {
    ...(q ? { q } : {}),
    ...(query.domain && DOMAIN_CODES.includes(query.domain) ? { domain: query.domain } : {}),
    ...(category ? { category } : {}),
    ...(query.home_category === "CONCRETE" ? { home_category: "CONCRETE" as const } : {}),
    ...(powerSource ? { power_source: powerSource } : {}),
    ...(feature ? { feature } : {}),
    ...(Object.keys(spec).length ? { spec } : {}),
    sort: SORTS.includes(query.sort ?? "featured") ? query.sort ?? "featured" : "featured",
    ...(visibleText(query.cursor) ? { cursor: visibleText(query.cursor) ?? undefined } : {}),
    limit: Math.min(Math.max(query.limit ?? PRODUCT_PAGE_LIMIT, 1), 50),
  };
};

export const parseProductQuery = (search: string): ProductQuery => {
  const params = new URLSearchParams(search);
  // Không có prototype: "spec.constructor=x" trên đường dẫn không được chạm vào thuộc tính sẵn có của Object.
  const spec: Record<string, string[]> = Object.create(null);
  params.forEach((value, key) => {
    if (!key.startsWith("spec.")) return;
    const code = key.slice("spec.".length);
    spec[code] = [...(spec[code] ?? []), value];
  });
  const domain = params.get("domain") ?? undefined;

  return normalizeProductQuery({
    q: params.get("q") ?? undefined,
    domain: DOMAIN_CODES.includes(domain as DomainCode) ? (domain as DomainCode) : undefined,
    category: params.get("category") ?? undefined,
    home_category: params.get("home_category") === "CONCRETE" ? "CONCRETE" : undefined,
    power_source: params.get("power_source") as ProductQuery["power_source"],
    feature: params.getAll("feature"),
    spec,
    sort: params.get("sort") as ProductSort,
  });
};

export const serializeProductQuery = (query: ProductQuery): string => {
  const normalized = normalizeProductQuery(query);
  const params = new URLSearchParams();
  if (normalized.q) params.set("q", normalized.q);
  if (normalized.domain) params.set("domain", normalized.domain);
  if (normalized.category) params.set("category", normalized.category);
  if (normalized.home_category) params.set("home_category", normalized.home_category);
  if (normalized.power_source) params.set("power_source", normalized.power_source);
  normalized.feature?.forEach((value) => params.append("feature", value));
  Object.entries(normalized.spec ?? {}).forEach(([code, value]) => {
    (Array.isArray(value) ? value : [value]).forEach((item) => params.append(`spec.${code}`, item));
  });
  if (normalized.sort && normalized.sort !== "featured") params.set("sort", normalized.sort);
  const serialized = params.toString();
  return serialized ? `?${serialized}` : "";
};

export const productQueryCacheKey = (query: ProductQuery): string => {
  const withoutCursor = normalizeProductQuery(query);
  delete withoutCursor.cursor;
  return serializeProductQuery(withoutCursor);
};

export const countActiveFilters = (query: ProductQuery): number => {
  const normalized = normalizeProductQuery(query);
  return [
    normalized.category,
    normalized.power_source,
    ...(normalized.feature ?? []),
    ...Object.values(normalized.spec ?? {}).reduce<string[]>(
      (values, value) => values.concat(Array.isArray(value) ? value : [value]),
      [],
    ),
  ].filter(Boolean).length;
};

export const resetProductFilters = (query: ProductQuery): ProductQuery => {
  const normalized = normalizeProductQuery(query);
  return normalizeProductQuery({
    q: normalized.q,
    domain: normalized.domain,
    sort: "featured",
  });
};

export const mergeUniqueProducts = (
  current: ProductCardDto[],
  incoming: ProductCardDto[],
): ProductCardDto[] => {
  const seenProductIds = new Set<string>();
  const seenSlugs = new Set<string>();
  return [...current, ...incoming].filter((product) => {
    if (!isEligiblePublicProduct(product)) return false;
    if (seenProductIds.has(product.product_id) || seenSlugs.has(product.slug)) return false;
    seenProductIds.add(product.product_id);
    seenSlugs.add(product.slug);
    return true;
  });
};

export const createProductReturnPath = (pathname: string, search: string): string =>
  `${pathname}${search}`;

export const createProductDetailPath = (slug: string, returnPath: string): string =>
  `/products/${encodeURIComponent(slug)}?from=${encodeURIComponent(returnPath)}`;

export const getSafeReturnPath = (search: string): string | null => {
  const candidate = new URLSearchParams(search).get("from");
  return candidate && candidate.startsWith("/") && !candidate.startsWith("//") ? candidate : null;
};

export const getFacetOptions = (facet: FacetDto): FacetDto["options"] =>
  facet.options.filter((option) => Boolean(visibleText(option.value) && visibleText(option.label)));
