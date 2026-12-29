import {
  CategoryDto,
  DOMAIN_CODES,
  DomainCode,
  DomainDto,
  FacetDto,
  FeatureDto,
  FulfillmentMethodCode,
  FulfillmentOptionsDto,
  LocationDto,
  OrderLimitsDto,
  OrderPaymentMethod,
  OrderStatusEventDto,
  PickupPointDto,
  PublicOrderDetailDto,
  PublicOrderLineDto,
  PickupReadyAfter,
  PublicOrderAcceptedDto,
  PublicOrderStatus,
  PriceTierDto,
  PromotionDto,
  VoucherQuoteDto,
  TimeSlotDto,
  HealthVersionDto,
  HomeDto,
  HomeSectionDto,
  MediaDto,
  ProductCardDto,
  ProductIdLookupDto,
  ProductDetailDto,
  PublicAvailability,
  PublicConfigDto,
  ProductPageInfo,
  QuoteAcceptedDto,
  SpecItemDto,
  VariantDto,
  ZaloPhoneDto,
} from "@/types/public-api";

type UnknownRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const toRecord = (value: unknown): UnknownRecord => isRecord(value) ? value : {};
const toArray = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const mojibakeMarker = /(?:Ã.|Â.|Ä.|Å.|Æ.|á[º»])/u;

/**
 * The public API must return UTF-8. While its bad source rows are being
 * corrected, recover the common UTF-8-as-Latin-1 form without touching
 * already-valid Vietnamese text or malformed input.
 */
const repairUtf8Mojibake = (value: string): string => {
  if (!mojibakeMarker.test(value) || [...value].some((character) => character.codePointAt(0)! > 0xff)) return value;

  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(value, (character) => character.charCodeAt(0)));
  } catch {
    return value;
  }
};

const toText = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? repairUtf8Mojibake(value.trim()) : null;
const toBoolean = (value: unknown): boolean => value === true;
const toOptionalBoolean = (value: unknown): boolean | undefined =>
  typeof value === "boolean" ? value : undefined;
const toNumber = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;
const toScalarText = (value: unknown): string | null =>
  typeof value === "string"
    ? toText(value)
    : typeof value === "number" && Number.isFinite(value)
      ? String(value)
      : null;

const PRIVATE_TEXT_LABEL = /(?:m[aã]\s*v[ạa]ch|barcode|\bprice\b|gi[aá]\s*b[aá]n|\bcost\b|\bsupplier\b|\binternal\b|t[ồo]n\s*kho)/iu;

/** Keep approved public prose while removing a private, delimited fragment. */
const sanitizePublicText = (value: unknown): string | null => {
  const text = toText(value);
  if (!text) return null;

  const withoutInlineBarcode = text
    .replace(/(?:m[aã]\s*v[ạa]ch|barcode)\s*[:#-]?\s*[A-Z0-9-]{8,}/giu, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (!withoutInlineBarcode) return null;

  const fragments = withoutInlineBarcode
    .split(/\s*(?:;|\r?\n)\s*/u)
    .filter((fragment) => fragment && !PRIVATE_TEXT_LABEL.test(fragment));
  return toText(fragments.join("\n"));
};

const SPEC_LABELS: Record<string, string> = {
  power_source: "Nguồn điện",
  power_source_detail: "Nguồn điện",
  power: "Công suất",
  voltage: "Điện áp",
  capability: "Khả năng",
  no_load_speed: "Tốc độ không tải",
  impact_frequency: "Tần suất va đập",
  max_torque: "Mô-men xoắn tối đa",
  weight: "Trọng lượng",
  dimensions: "Kích thước",
  chuck: "Khả năng kẹp",
  diameter: "Đường kính",
};

const PRIVATE_SPEC_CODE = /(?:barcode|ma_vach|stock|inventory|quantity|price|cost|supplier|internal|source|audit|pdf|catalog|page)/iu;

const toSpecLabel = (code: string, value: unknown): string | null => {
  const record = toRecord(value);
  const explicit = toText(record.label) ?? toText(record.name);
  if (explicit) return explicit;
  return SPEC_LABELS[code] ?? code.replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
};

const sanitizePackageContents = (value: unknown): string | null => {
  const text = sanitizePublicText(value);
  if (!text) return null;

  const publicFragments = text
    .split(/[;\n]+/u)
    .map((fragment) => fragment.trim())
    .filter((fragment) => !/^(?:mã\s*vạch|barcode|đóng\s*gói)\s*:/iu.test(fragment));
  return publicFragments.length ? publicFragments.join("; ") : null;
};

const compactMap = <T>(
  value: unknown,
  mapper: (candidate: unknown, index: number) => T | null,
): T[] => toArray(value).reduce<T[]>((items, candidate, index) => {
  const mapped = mapper(candidate, index);
  if (mapped !== null) items.push(mapped);
  return items;
}, []);

/** Whole, non-negative VND or `null` ("Liên hệ"). Anything else is unpublished. */
export const toPublicPrice = (value: unknown): number | null =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;

/** Pieces per carton: a whole number of at least 2, otherwise unknown. */
/** True only when the backend actually stated a stock status. */
const hasStatedAvailability = (value: unknown): boolean => Boolean(toText(value));

export const toPackSize = (value: unknown): number | null =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 2 && value <= 100000 ? value : null;

/**
 * Proposed pricing extras. A list price only counts when it is above the
 * selling price, and a tier only when it is a real break (at least 2 pieces,
 * cheaper than the base price). Tiers are sorted and de-duplicated so the app
 * never shows a "discount" that is not one.
 */
export const toListPrice = (value: unknown, price: number | null | undefined): number | null => {
  const listPrice = toPublicPrice(value);
  return listPrice !== null && typeof price === "number" && listPrice > price ? listPrice : null;
};

export const toPriceTiers = (value: unknown, price: number | null | undefined): PriceTierDto[] => {
  if (!Array.isArray(value) || typeof price !== "number" || price <= 0) return [];
  const tiers = value.flatMap((candidate): PriceTierDto[] => {
    if (!candidate || typeof candidate !== "object") return [];
    const record = candidate as Record<string, unknown>;
    const min = record.min_quantity;
    const unitPrice = toPublicPrice(record.unit_price);
    if (typeof min !== "number" || !Number.isSafeInteger(min) || min < 2 || min > 1_000_000) return [];
    if (unitPrice === null || unitPrice <= 0 || unitPrice >= price) return [];
    return [{ min_quantity: min, unit_price: unitPrice }];
  }).sort((a, b) => a.min_quantity - b.min_quantity);
  // Keep only breaks that get cheaper as the quantity grows.
  const result: PriceTierDto[] = [];
  for (const tier of tiers) {
    const previous = result[result.length - 1];
    if (previous && tier.min_quantity === previous.min_quantity) continue;
    if (previous && tier.unit_price >= previous.unit_price) continue;
    result.push(tier);
  }
  return result.slice(0, 5);
};

const mapPricingExtras = (record: Record<string, unknown>): { list_price?: number | null; price_tiers?: PriceTierDto[] } => {
  if (!Object.prototype.hasOwnProperty.call(record, "price")) return {};
  const price = toPublicPrice(record.price);
  const listPrice = Object.prototype.hasOwnProperty.call(record, "list_price") ? toListPrice(record.list_price, price) : null;
  const tiers = toPriceTiers(record.price_tiers, price);
  return {
    ...(listPrice !== null ? { list_price: listPrice } : {}),
    ...(tiers.length ? { price_tiers: tiers } : {}),
  };
};

const toDomainCode = (value: unknown): DomainCode | null =>
  DOMAIN_CODES.includes(value as DomainCode) ? value as DomainCode : null;

/** Số lượng còn: số nguyên từ 0. Giá trị khác coi như máy chủ chưa công bố, không đoán. */
export const toStockQuantity = (value: unknown): number | null =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;

/**
 * Khách đã chốt: còn hàng thì hiện số lượng, hết thì cho đặt trước. Vì vậy số lượng bằng 0 hay trạng thái
 * OUT_OF_STOCK đều thành PREORDER, không bao giờ làm sản phẩm biến mất. Máy chủ không ghi trạng thái
 * thì theo số lượng; cũng không có số lượng thì giữ IN_STOCK như trước (chỉ để hiển thị).
 */
const toPublicAvailability = (value: unknown, stock: number | null = null): PublicAvailability | null => {
  const availability = toText(value);
  if (stock === 0 || availability === "OUT_OF_STOCK") return "PREORDER";
  if (!availability) return "IN_STOCK";
  return availability === "IN_STOCK" || availability === "PREORDER" ? availability : null;
};

/** Hàng đặt trước thì không kèm số lượng: nhãn, giỏ và nút mua cùng nói một điều. */
const stockFields = (record: Record<string, unknown>, availability: PublicAvailability): { stock_quantity?: number } => {
  const stock = toStockQuantity(record.stock_quantity);
  return stock !== null && availability === "IN_STOCK" ? { stock_quantity: stock } : {};
};
const statesAvailability = (record: Record<string, unknown>): boolean =>
  hasStatedAvailability(record.availability) || toStockQuantity(record.stock_quantity) !== null;

const mapBrand = (value: unknown): ProductCardDto["brand"] | null => {
  const brand = toRecord(value);
  const code = toText(brand.code);
  const displayName = toText(brand.name) ?? toText(brand.display_name);
  return code && displayName ? { code, display_name: displayName } : null;
};

const mapCategory = (value: unknown, domain: DomainCode): CategoryDto | null => {
  const category = toRecord(value);
  const code = toText(category.code);
  const displayName = toText(category.name) ?? toText(category.display_name);
  if (!code || !displayName) return null;

  return {
    code,
    display_name: displayName,
    domain,
    parent_code: null,
    path: [domain, code],
    sort_order: 0,
  };
};

const mapMedia = (productId: string, value: unknown): MediaDto[] =>
  compactMap(value, (candidate, index) => {
    const image = toRecord(candidate);
    const url = toText(image.url);
    if (!url) return null;

    return {
      media_id: `${productId}:image:${index}`,
      type: "IMAGE" as const,
      url,
      alt: toText(image.alt_text) ?? toText(image.alt),
      sort_order: index,
    };
  });

const mapFeatures = (value: unknown): FeatureDto[] => {
  if (typeof value === "string") {
    const label = sanitizePublicText(value);
    return label ? [{ code: "feature-1", label }] : [];
  }

  return compactMap(value, (candidate, index) => {
    if (typeof candidate === "string") {
      const label = sanitizePublicText(candidate);
      return label ? { code: `feature-${index + 1}`, label } : null;
    }
    const feature = toRecord(candidate);
    // Nhãn phân loại ("Dụng cụ cầm tay") và nhãn tiếp thị ("Khuyến mãi") không phải đặc điểm của máy.
    if (feature.type === "CATEGORY" || feature.type === "MARKETING") return null;
    const code = toText(feature.code) ?? `feature-${index + 1}`;
    const label = sanitizePublicText(feature.name) ?? sanitizePublicText(feature.label) ?? sanitizePublicText(feature.value);
    return label ? { code, label } : null;
  });
};

const mapSpecItem = (codeValue: unknown, value: unknown): SpecItemDto | null => {
  const code = toText(codeValue);
  // Public power-source specifications are not importer/source provenance.
  // Keep the private-field denylist, with only these two approved exceptions.
  const publicPowerSource = code === "power_source" || code === "power_source_detail";
  if (!code || (!publicPowerSource && PRIVATE_SPEC_CODE.test(code))) return null;
  const record = toRecord(value);
  const textValue = toScalarText(record.value) ?? toScalarText(value);
  const label = toSpecLabel(code, value);
  const unit = toText(record.unit);
  return code && label && textValue ? { code, label, value: textValue, ...(unit ? { unit } : {}) } : null;
};

/** Supports both the original array contract and importer JSON objects. */
const mapSpecItems = (value: unknown): SpecItemDto[] => {
  if (Array.isArray(value)) {
    return compactMap(value, (candidate) => {
      const spec = toRecord(candidate);
      return mapSpecItem(spec.code, candidate);
    });
  }

  return Object.entries(toRecord(value))
    .map(([code, specValue]) => mapSpecItem(code, specValue))
    .filter((item): item is SpecItemDto => item !== null);
};

/**
 * Phiên bản chính là sản phẩm đang mở (chỉ có một phiên bản, cùng id, hoặc máy chủ đánh dấu mặc định) mà không ghi tình trạng
 * riêng thì theo tình trạng của sản phẩm. Các mã khác cùng dòng phải chờ `applyVariantCards` hoặc máy chủ nói rõ.
 */
const inheritAvailability = (variants: VariantDto[], card: ProductCardDto): VariantDto[] => {
  if (card.availability_confirmed === false) return variants;
  const own = variants.length === 1 ? variants[0] : getOwnVariant(variants, card.product_id);
  if (!own || own.availability_confirmed !== false) return variants;
  return variants.map((variant) => variant === own ? withCard(variant, card) : variant);
};

/** Trong danh sách có mã của chính trang này thì các mã còn lại là sản phẩm khác, không được mượn giá hay tồn của nhau. */
const markSiblings = (variants: VariantDto[], productId: string): VariantDto[] => {
  const own = variants.length > 1 ? getOwnVariant(variants, productId) : undefined;
  return own ? variants.map((variant) => variant === own ? variant : { ...variant, is_sibling: true as const }) : variants;
};

/** Tình trạng, số lượng và giá của phiên bản lấy từ chính sản phẩm của nó trong danh mục; phần phiên bản tự ghi thì giữ. */
const withCard = (variant: VariantDto, card: ProductCardDto): VariantDto => {
  const next: VariantDto = {
    ...variant,
    ...(variant.availability_confirmed === false ? { availability: card.availability } : {}),
    ...(variant.availability_confirmed === false && card.stock_quantity !== undefined ? { stock_quantity: card.stock_quantity } : {}),
  };
  if (card.availability_confirmed !== false) delete next.availability_confirmed;
  return next;
};

/** Mã của chính trang đang mở. Máy chủ xếp mã này ở vị trí bất kỳ, nên không được lấy phần tử đầu danh sách. */
export const getOwnVariant = (variants: VariantDto[], productId: string): VariantDto | undefined =>
  variants.find((variant) => variant.variant_id.toLowerCase() === productId.toLowerCase()) ?? variants.find((variant) => variant.is_default);

/**
 * Mỗi mã cùng dòng cũng là một sản phẩm trong danh mục: tra theo id thì biết tình trạng, giá, số lượng và trang riêng của nó.
 * `cards`: kết quả tra; mã không tra được thì giữ nguyên (chưa xác nhận tình trạng).
 */
export const applyVariantCards = (detail: ProductDetailDto, cards: ProductCardDto[]): ProductDetailDto => {
  const byId = new Map(cards.map((card) => [card.product_id.toLowerCase(), card]));
  return {
    ...detail,
    variants: detail.variants?.map((variant) => {
      const card = byId.get(variant.variant_id.toLowerCase());
      if (!card) return variant;
      return {
        ...withCard(variant, card),
        slug: card.slug,
        ...(variant.price === undefined && card.price !== undefined
          ? { price: card.price, ...(card.list_price !== undefined ? { list_price: card.list_price } : {}), ...(card.price_tiers ? { price_tiers: card.price_tiers } : {}) } : {}),
        ...(variant.pack_size === undefined && card.pack_size !== undefined ? { pack_size: card.pack_size } : {}),
      };
    }),
  };
};

const mapVariants = (value: unknown): VariantDto[] =>
  compactMap(value, (candidate) => {
    const variant = toRecord(candidate);
    const variantId = toText(variant.id) ?? toText(variant.variant_id);
    const variantName = toText(variant.variant_label) ?? toText(variant.name) ?? toText(variant.variant_name);
    if (!variantId || !variantName) return null;

    const unit = toText(variant.unit);
    const availability = toPublicAvailability(variant.availability, toStockQuantity(variant.stock_quantity));
    if (!availability) return null;
    return {
      variant_id: variantId,
      variant_name: variantName,
      primary_code: toText(variant.code) ?? toText(variant.primary_code),
      attributes: unit ? [{ code: "unit", label: "Đơn vị", value: unit }] : [],
      availability,
      ...stockFields(variant, availability),
      ...(variant.is_default === true ? { is_default: true } : {}),
      ...(unit ? { unit } : {}),
      ...(Object.prototype.hasOwnProperty.call(variant, "price") ? { price: toPublicPrice(variant.price) } : {}),
      ...(Object.prototype.hasOwnProperty.call(variant, "pack_size") ? { pack_size: toPackSize(variant.pack_size) } : {}),
      ...mapPricingExtras(variant),
      ...(statesAvailability(variant) ? {} : { availability_confirmed: false }),
    };
  });

/**
 * Public catalogue rows may be IN_STOCK or PREORDER. An item without the
 * agreed domain, category, or brand cannot be rendered safely in the public
 * Mini App taxonomy, so the adapter omits it instead of inventing a value.
 */
export const mapBackendProduct = (value: unknown): ProductCardDto | null => {
  const product = toRecord(value);
  const productId = toText(product.id) ?? toText(product.product_id);
  const slug = toText(product.slug);
  const name = toText(product.name);
  const domain = toDomainCode(product.domain);
  const availability = toPublicAvailability(product.availability, toStockQuantity(product.stock_quantity));
  if (!productId || !slug || !name || !domain || !availability) return null;

  const brand = mapBrand(product.brand);
  const category = mapCategory(product.category, domain);
  if (!brand || !category) return null;

  const media = mapMedia(productId, product.images ?? product.media);
  const primarySource = toArray(product.images).find((candidate) => toRecord(candidate).is_primary === true);
  const primaryMedia = primarySource ? mapMedia(productId, [primarySource])[0] : media[0] ?? null;

  return {
    product_id: productId,
    slug,
    name,
    model: toText(product.model),
    primary_code: toText(product.primary_code),
    brand,
    domain,
    category,
    summary: sanitizePublicText(product.short_description) ?? sanitizePublicText(product.summary) ?? sanitizePublicText(product.description),
    cover_media: primaryMedia,
    availability,
    ...stockFields(product, availability),
    updated_at: toText(product.updated_at) ?? "",
    // Only the App PV price is public. Keep the key absent for older
    // endpoints so the app can tell "not published" from "not supported".
    ...(Object.prototype.hasOwnProperty.call(product, "price") ? { price: toPublicPrice(product.price) } : {}),
    ...(toText(product.unit) ? { unit: toText(product.unit) } : {}),
    ...(Object.prototype.hasOwnProperty.call(product, "pack_size") ? { pack_size: toPackSize(product.pack_size) } : {}),
    ...mapPricingExtras(product),
    // The catalogue keeps its historic IN_STOCK default for display, but a
    // status the backend never sent cannot open the cart.
    ...(statesAvailability(product) ? {} : { availability_confirmed: false }),
  };
};

export const mapBackendProductDetail = (value: unknown): ProductDetailDto | null => {
  const card = mapBackendProduct(value);
  if (!card) return null;

  const product = toRecord(value);
  const specItems = mapSpecItems(product.specifications);
  const media = mapMedia(card.product_id, product.images ?? product.media);

  return {
    ...card,
    description: sanitizePublicText(product.description)
      ?? sanitizePublicText(product.long_description)
      ?? sanitizePublicText(product.product_description)
      ?? sanitizePublicText(product.short_description),
    family_name: toText(product.family_name) ?? toText(product.product_family) ?? toText(product.family),
    usage: toText(product.usage) ?? toText(product.application) ?? toText(product.use_case),
    package_contents: sanitizePackageContents(product.package_contents ?? product.package ?? product.accessories),
    features: mapFeatures(product.features),
    spec_groups: specItems.length ? [{ code: "specifications", label: "Thông số kỹ thuật", items: specItems }] : [],
    variants: markSiblings(inheritAvailability(mapVariants(product.variants), card), card.product_id),
    bundle_items: [],
    compatibility: [],
    media,
  };
};

export const mapBackendConfig = (value: unknown): PublicConfigDto => {
  const config = toRecord(value);
  const contact = toRecord(config.contact);
  const privacy = toRecord(config.privacy);
  const maintenance = toRecord(config.maintenance);
  const supportHours = toRecord(config.support_hours);
  const configuredHotline = toRecord(config.hotline);
  const configuredOa = toRecord(config.zalo_oa);
  const configuredFanpage = toRecord(config.fanpage);
  const quoteRequest = toRecord(config.quote_request);
  const weekday = toRecord(supportHours.weekday);
  const saturday = toRecord(supportHours.saturday);
  const intervals: NonNullable<PublicConfigDto["support_hours"]>["intervals"] = compactMap(supportHours.intervals, (candidate) => {
    const interval = toRecord(candidate);
    const days = compactMap(interval.days, (day) => {
      const value = toText(day);
      return value && ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].includes(value)
        ? value as NonNullable<PublicConfigDto["support_hours"]>["intervals"][number]["days"][number]
        : null;
    });
    const opensAt = toText(interval.opens_at);
    const closesAt = toText(interval.closes_at);
    return days.length && opensAt && closesAt ? { days, opens_at: opensAt, closes_at: closesAt } : null;
  });
  const weekdayOpen = toText(weekday.open);
  const weekdayClose = toText(weekday.close);
  const saturdayOpen = toText(saturday.open);
  const saturdayClose = toText(saturday.close);
  const hasConfiguredIntervals = intervals.length > 0;
  if (!hasConfiguredIntervals && weekdayOpen && weekdayClose) intervals.push({ days: ["MON", "TUE", "WED", "THU", "FRI"], opens_at: weekdayOpen, closes_at: weekdayClose });
  if (!hasConfiguredIntervals && saturdayOpen && saturdayClose) intervals.push({ days: ["SAT"], opens_at: saturdayOpen, closes_at: saturdayClose });

  const hotlineDisplay = toText(configuredHotline.display) ?? toText(contact.hotline);
  const hotlineTel = toText(configuredHotline.tel) ?? hotlineDisplay;
  const oaUrl = toText(configuredOa.chat_url) ?? toText(contact.zalo_oa_url);
  const oaId = toText(configuredOa.id) ?? toText(contact.zalo_oa_id);
  const fanpageUrl = toText(configuredFanpage.url) ?? toText(contact.fanpage_url);
  const fanpageId = toText(configuredFanpage.id) ?? toText(contact.fanpage_id);
  const featureFlags = Object.entries(toRecord(config.feature_flags)).reduce<Record<string, boolean>>(
    (result, [key, enabled]) => ({ ...result, [key]: toBoolean(enabled) }),
    {},
  );
  const configuredMaxItems = toNumber(quoteRequest.max_items);
  const configuredMaxQuantity = toNumber(quoteRequest.max_quantity);

  return {
    config_version: toText(config.config_version) ?? toText(config.contract_version) ?? "unknown",
    fanpage: fanpageUrl ? { id: fanpageId, url: fanpageUrl } : null,
    hotline: hotlineDisplay && hotlineTel ? { display: hotlineDisplay, tel: hotlineTel } : null,
    zalo_oa: oaUrl ? { id: oaId, chat_url: oaUrl } : null,
    support_hours: intervals.length ? { timezone: "Asia/Ho_Chi_Minh", intervals, note: toText(supportHours.note) } : null,
    privacy_policy_url: toText(config.privacy_policy_url) ?? toText(privacy.url),
    privacy_version: toText(config.privacy_version) ?? toText(privacy.version),
    quote_request: {
      max_items: typeof configuredMaxItems === "number" && Number.isInteger(configuredMaxItems) && configuredMaxItems > 0
        ? configuredMaxItems
        : 20,
      max_quantity: typeof configuredMaxQuantity === "number" && Number.isInteger(configuredMaxQuantity) && configuredMaxQuantity > 0
        ? configuredMaxQuantity
        : null,
    },
    maintenance: {
      enabled: toBoolean(maintenance.enabled),
      message: toText(maintenance.message),
      estimated_end_at: null,
    },
    min_supported_app_version: null,
    feature_flags: featureFlags,
  };
};

export const mapBackendHome = (value: unknown): HomeDto => {
  const home = toRecord(value);
  const domains: DomainDto[] = compactMap(home.domains, (candidate) => {
    const domain = toRecord(candidate);
    const code = toDomainCode(domain.code);
    const displayName = toText(domain.name) ?? toText(domain.display_name);
    return code && displayName ? { code, display_name: displayName } : null;
  });

  const sections: HomeSectionDto[] = compactMap(home.sections, (candidate) => {
    const section = toRecord(candidate);
    const title = toText(section.title);
    if (!title) return null;
    const items = toArray(section.items)
      .map(mapBackendProduct)
      .filter((product): product is ProductCardDto => Boolean(product));
    if (!items.length) return null;
    return {
      kind: toText(section.code) === "NEWEST" ? "RECENTLY_UPDATED" : "FEATURED_PRODUCTS",
      source_code: toText(section.code),
      title,
      items,
    };
  });

  return { domains, sections };
};

export const mapBackendCategories = (value: unknown): CategoryDto[] => {
  const data = toRecord(value);
  const categories = Array.isArray(value) ? value : data.items;
  return compactMap(categories, (candidate, index) => {
    const category = toRecord(candidate);
    const code = toText(category.code);
    const displayName = toText(category.name) ?? toText(category.display_name);
    const domain = toDomainCode(category.domain);
    if (!code || !displayName || !domain) return null;
    const productCount = toNumber(category.product_count);
    return {
      code,
      display_name: displayName,
      domain,
      parent_code: null,
      path: [domain, code],
      sort_order: index + 1,
      ...(typeof productCount === "number" && Number.isInteger(productCount) && productCount >= 0
        ? { product_count: productCount }
        : {}),
    };
  });
};

export interface BackendProductPage {
  items: ProductCardDto[];
  page_info: ProductPageInfo;
}

const mapBackendProductList = (value: unknown): BackendProductPage => {
  const data = toRecord(value);
  const pageInfo = toRecord(data.page_info);
  const total = toNumber(pageInfo.total);
  const nextCursor = toText(pageInfo.next_cursor);
  const explicitHasMore = toOptionalBoolean(pageInfo.has_more);
  const hasMore = (explicitHasMore ?? Boolean(nextCursor)) && Boolean(nextCursor);
  return {
    items: toArray(data.items)
      .map(mapBackendProduct)
      .filter((product): product is ProductCardDto => Boolean(product)),
    page_info: {
      next_cursor: hasMore ? nextCursor : null,
      has_more: hasMore,
      ...(typeof toNumber(pageInfo.limit) === "number" ? { limit: toNumber(pageInfo.limit) } : {}),
      ...(typeof total === "number" && Number.isInteger(total) && total >= 0 ? { total } : {}),
    },
  };
};

export const mapBackendProductPage = mapBackendProductList;

/** D13 list mode has no page_info: the server preserves ids[] request order. */
export const mapBackendProductsByIds = (value: unknown): ProductIdLookupDto => {
  const data = toRecord(value);
  return {
    items: toArray(data.items)
      .map(mapBackendProduct)
      .filter((product): product is ProductCardDto => Boolean(product)),
    missing_ids: toArray(data.missing_ids)
      .map(toText)
      .filter((id): id is string => Boolean(id)),
  };
};

export const mapBackendFacets = (value: unknown): FacetDto[] => {
  const data = toRecord(value);
  const mapOptions = (candidate: unknown): FacetDto["options"] => compactMap(candidate, (option) => {
    const record = toRecord(option);
    const optionValue = toText(record.code) ?? toText(record.value);
    const label = toText(record.name) ?? toText(record.label) ?? optionValue;
    return optionValue && label ? { value: optionValue, label, count: toNumber(record.count) } : null;
  });

  const facets: FacetDto[] = [];
  const fixedFacets: FacetDto[] = [
    { code: "category", label: "Danh mục", type: "CATEGORY", options: mapOptions(data.category) },
    { code: "power_source", label: "Nguồn động lực", type: "POWER_SOURCE", options: mapOptions(data.power_source) },
    { code: "feature", label: "Tính năng", type: "FEATURE", options: mapOptions(data.feature) },
  ];
  fixedFacets.forEach((facet) => {
    if (facet.options.length) facets.push(facet);
  });

  toArray(data.spec).forEach((candidate) => {
    const spec = toRecord(candidate);
    const code = toText(spec.code);
    const label = toText(spec.label) ?? code;
    if (!code || !label) return;
    const options: FacetDto["options"] = compactMap(spec.values, (option) => {
      const record = toRecord(option);
      const optionValue = toText(record.value);
      return optionValue ? { value: optionValue, label: optionValue, count: toNumber(record.count) } : null;
    });
    if (options.length) facets.push({ code, label, type: "SPEC", options });
  });

  return facets;
};

export const mapBackendHealth = (value: unknown): HealthVersionDto => {
  const data = toRecord(value);
  return {
    api_version: "v1",
    min_supported_app_version: null,
    status: toText(data.status)?.toLowerCase() === "maintenance" ? "maintenance" : "ok",
  };
};

export const mapBackendQuoteAccepted = (value: unknown): QuoteAcceptedDto | null => {
  const data = toRecord(value);
  const requestId = toText(data.request_id);
  const status = toText(data.status);
  return requestId && status === "RECEIVED" ? { request_id: requestId, status: "RECEIVED" } : null;
};

/* Orders (P1/P2) ---------------------------------------------------------- */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const toIsoDate = (value: unknown): string | null => {
  const text = toText(value);
  if (!text || !ISO_DATE.test(text)) return null;
  const date = new Date(`${text}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text ? null : text;
};
const toMoney = (value: unknown): number | null =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
const toMethod = (value: unknown): FulfillmentMethodCode | null =>
  value === "DELIVERY" || value === "PICKUP" ? value : null;
const READY_AFTER: PickupReadyAfter[] = ["SAME_DAY_4H", "NEXT_DAY", "TWO_DAYS"];
const ORDER_STATUSES: PublicOrderStatus[] = ["NEW", "CONFIRMED", "PREPARING", "SHIPPING", "READY", "DONE", "CANCELLED"];
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

const mapPickupPoint = (value: unknown): PickupPointDto | null => {
  const point = toRecord(value);
  const id = toText(point.id);
  const code = toText(point.code);
  const name = toText(point.name);
  const address = toText(point.address);
  if (!id || !code || !name || !address) return null;
  const openDays = toText(point.open_days);
  const openTime = toText(point.open_time);
  const closeTime = toText(point.close_time);
  const readyAfter = toText(point.ready_after);
  return {
    id, code, name, address,
    phone: toText(point.phone),
    // Unknown opening days are treated as "every day" so a point is never
    // silently hidden; the server still validates the requested date.
    open_days: openDays && /^[01]{7}$/.test(openDays) ? openDays : "1111111",
    open_time: openTime && CLOCK.test(openTime) ? openTime : null,
    close_time: closeTime && CLOCK.test(closeTime) ? closeTime : null,
    ready_after: READY_AFTER.includes(readyAfter as PickupReadyAfter) ? readyAfter as PickupReadyAfter : null,
    maps_url: toText(point.maps_url)?.startsWith("https://") ? toText(point.maps_url) : null,
  };
};

/** P1. Returns null when the options cannot safely drive a checkout. */
export const mapBackendFulfillmentOptions = (value: unknown): FulfillmentOptionsDto | null => {
  const data = toRecord(value);
  const methods = compactMap(data.methods, (candidate) => {
    const method = toRecord(candidate);
    const code = toMethod(method.code);
    return code ? { code, enabled: toBoolean(method.enabled) } : null;
  });
  const shippingFee = toMoney(data.shipping_fee);
  const dateFrom = toIsoDate(data.date_from);
  const dateTo = toIsoDate(data.date_to);
  const privacyVersion = toText(data.privacy_version);
  if (!methods.length || shippingFee === null || !dateFrom || !dateTo || dateFrom > dateTo || !privacyVersion) return null;

  const seenSlots = new Set<string>();
  const timeSlots = compactMap(data.time_slots, (candidate): TimeSlotDto | null => {
    const slot = toRecord(candidate);
    const code = toText(slot.code);
    const label = toText(slot.label);
    if (!code || !label || seenSlots.has(code)) return null;
    seenSlots.add(code);
    return { code, label };
  });
  const pickupPoints = compactMap(data.pickup_points, mapPickupPoint);
  return {
    // PICKUP without a visible point cannot be completed, whatever the flag says.
    methods: methods.map((method) => method.code === "PICKUP" && !pickupPoints.length ? { ...method, enabled: false } : method),
    shipping_fee: shippingFee,
    free_shipping_from: toMoney(data.free_shipping_from),
    // Thiếu hoặc sai kiểu thì để trống cho app dùng mức mặc định; chỉ `null` ghi rõ mới là không áp dụng.
    confirm_payment_from: data.confirm_payment_from === null ? null : toMoney(data.confirm_payment_from) ?? undefined,
    date_from: dateFrom,
    date_to: dateTo,
    time_slots: timeSlots,
    checkout_note: sanitizePublicText(data.checkout_note),
    pickup_points: pickupPoints,
    privacy_version: privacyVersion,
    limits: toOrderLimits(data.limits),
  };
};

const toOrderLimits = (value: unknown): OrderLimitsDto | null => {
  const limits = toRecord(value);
  const maxItems = limits.max_items;
  const maxQuantity = limits.max_quantity;
  return typeof maxItems === "number" && Number.isSafeInteger(maxItems) && maxItems >= 1 && maxItems <= 200
    && typeof maxQuantity === "number" && Number.isSafeInteger(maxQuantity) && maxQuantity >= 1 && maxQuantity <= 1_000_000
    ? { max_items: maxItems, max_quantity: maxQuantity }
    : null;
};

/** P2 accepted (201) or idempotent replay (200). */
export const mapBackendOrderAccepted = (value: unknown): PublicOrderAcceptedDto | null => {
  const data = toRecord(value);
  const orderId = toText(data.order_id);
  const code = toText(data.code);
  const status = toText(data.status) as PublicOrderStatus | null;
  const method = toMethod(data.fulfillment_method);
  const requestedDate = toIsoDate(data.requested_date);
  const subtotal = toMoney(data.subtotal);
  const shippingFee = toMoney(data.shipping_fee);
  const total = toMoney(data.total);
  if (!orderId || !code || !status || !ORDER_STATUSES.includes(status) || !method || !requestedDate
    || subtotal === null || shippingFee === null || total === null) return null;
  const discount = toMoney(data.discount);
  const voucherCode = toText(data.voucher_code);
  return {
    order_id: orderId,
    code,
    status,
    fulfillment_method: method,
    requested_date: requestedDate,
    time_slot: toText(data.time_slot),
    subtotal,
    shipping_fee: shippingFee,
    ...(discount !== null && discount > 0 && discount <= subtotal ? { discount } : {}),
    ...(voucherCode ? { voucher_code: voucherCode } : {}),
    total,
    has_unpriced_items: toBoolean(data.has_unpriced_items),
    ...(typeof data.payment_to_confirm === "boolean" ? { payment_to_confirm: data.payment_to_confirm } : {}),
    created_at: toText(data.created_at) ?? "",
  };
};

/* Proposed endpoints P4–P7 (see docs/orders/API_BO_SUNG_MOCK.md) ----------- */

const toOrderStatus = (value: unknown): PublicOrderStatus | null => {
  const status = toText(value);
  return status && ORDER_STATUSES.includes(status as PublicOrderStatus) ? status as PublicOrderStatus : null;
};
const toPayment = (value: unknown): OrderPaymentMethod | null =>
  value === "COD" || value === "AT_STORE" ? value : null;

const mapOrderLine = (value: unknown): PublicOrderLineDto | null => {
  const line = toRecord(value);
  const productId = toText(line.product_id);
  const name = toText(line.name);
  const quantity = line.quantity;
  if (!productId || !name || typeof quantity !== "number" || !Number.isSafeInteger(quantity) || quantity < 1) return null;
  return {
    product_id: productId,
    name,
    code: toText(line.code),
    variant_name: toText(line.variant_name),
    unit: toText(line.unit) ?? "Chiếc",
    quantity,
    unit_price: toMoney(line.unit_price),
    line_total: toMoney(line.line_total),
    pack_size: toPackSize(line.pack_size),
  };
};

const mapStatusEvent = (value: unknown): OrderStatusEventDto | null => {
  const event = toRecord(value);
  const status = toOrderStatus(event.status);
  const at = toText(event.at);
  return status && at && !Number.isNaN(Date.parse(at)) ? { status, at, note: sanitizePublicText(event.note) } : null;
};

/** P4 lookup / P5 cancel. Rejects anything that cannot be shown safely. */
export const mapBackendOrderDetail = (value: unknown): PublicOrderDetailDto | null => {
  const accepted = mapBackendOrderAccepted(value);
  if (!accepted) return null;
  const data = toRecord(value);
  const payment = toPayment(data.payment_method);
  const items = compactMap(data.items, mapOrderLine);
  const recipientName = toText(data.recipient_name);
  const recipientPhone = toText(data.recipient_phone);
  if (!payment || !items.length || !recipientName || !recipientPhone) return null;
  const point = isRecord(data.pickup_point) ? data.pickup_point : null;
  const pointName = point ? toText(point.name) : null;
  const pointAddress = point ? toText(point.address) : null;
  const history = compactMap(data.history, mapStatusEvent).sort((a, b) => a.at.localeCompare(b.at));
  return {
    ...accepted,
    time_slot_label: toText(data.time_slot_label),
    payment_method: payment,
    recipient_name: recipientName,
    recipient_phone: recipientPhone,
    address: toText(data.address),
    province_name: toText(data.province_name),
    ward_name: toText(data.ward_name),
    pickup_point: point && pointName && pointAddress ? {
      name: pointName,
      address: pointAddress,
      phone: toText(point.phone),
      open_time: toText(point.open_time),
      close_time: toText(point.close_time),
      maps_url: toText(point.maps_url)?.startsWith("https://") ? toText(point.maps_url) : null,
    } : null,
    note: toText(data.note),
    items,
    history,
    // Only offer cancelling while the server says so and the order is early.
    can_cancel: toBoolean(data.can_cancel) && (accepted.status === "NEW" || accepted.status === "CONFIRMED"),
    cancel_reason: toText(data.cancel_reason),
    updated_at: toText(data.updated_at) ?? accepted.created_at,
  };
};

/** P8: `{ phone }` in local form (0xxxxxxxxx). */
export const mapBackendZaloPhone = (value: unknown): ZaloPhoneDto | null => {
  const phone = toText(toRecord(value).phone);
  return phone && /^0\d{9}$/.test(phone) ? { phone } : null;
};

/** P6/P7: `[{ code, name }]`, de-duplicated by code. */
export const mapBackendLocations = (value: unknown): LocationDto[] | null => {
  if (!Array.isArray(value)) return null;
  const seen = new Set<string>();
  return compactMap(value, (candidate) => {
    const location = toRecord(candidate);
    const code = toText(location.code);
    const name = toText(location.name);
    if (!code || !name || seen.has(code)) return null;
    seen.add(code);
    return { code, name };
  });
};


const PROMOTION_TONES: PromotionDto["tone"][] = ["primary", "warm", "success"];
const toIsoInstant = (value: unknown): string | null => {
  const text = toText(value);
  return text && !Number.isNaN(Date.parse(text)) ? text : null;
};

/**
 * P10: running promotions. Expired rows are dropped here as well as on the
 * server, so a stale cache never advertises a finished campaign.
 */
export const mapBackendPromotions = (value: unknown, now: Date = new Date()): PromotionDto[] | null => {
  if (!Array.isArray(value)) return null;
  const seen = new Set<string>();
  return value.flatMap((candidate): PromotionDto[] => {
    const row = toRecord(candidate);
    const id = toScalarText(row.id);
    const title = sanitizePublicText(row.title);
    if (!id || !title || seen.has(id)) return [];
    const endsAt = toIsoInstant(row.ends_at);
    const startsAt = toIsoInstant(row.starts_at);
    if (endsAt && Date.parse(endsAt) <= now.getTime()) return [];
    if (startsAt && Date.parse(startsAt) > now.getTime()) return [];
    seen.add(id);
    const link = isRecord(row.link) ? row.link : null;
    const linkDomain = link ? toDomainCode(link.domain) : null;
    const linkQ = link ? toText(link.q) : null;
    const linkCategory = link ? toText(link.category) : null;
    const code = toText(row.voucher_code);
    const tone = PROMOTION_TONES.includes(row.tone as PromotionDto["tone"]) ? row.tone as PromotionDto["tone"] : "primary";
    return [{
      id,
      title,
      subtitle: sanitizePublicText(row.subtitle),
      badge: toText(row.badge),
      starts_at: startsAt,
      ends_at: endsAt,
      voucher_code: code && /^[A-Z0-9-]{3,20}$/.test(code) ? code : null,
      link: linkDomain || linkQ || linkCategory ? { domain: linkDomain, q: linkQ, category: linkCategory } : null,
      tone,
    }];
  }).slice(0, 6);
};

/** P11: a voucher priced against the cart. */
export const mapBackendVoucherQuote = (value: unknown): VoucherQuoteDto | null => {
  const data = toRecord(value);
  const code = toText(data.code);
  const title = sanitizePublicText(data.title);
  const discount = toMoney(data.discount);
  const shippingDiscount = toMoney(data.shipping_discount) ?? 0;
  if (!code || !title || discount === null) return null;
  if (discount === 0 && shippingDiscount === 0) return null;
  return {
    code,
    title,
    discount,
    shipping_discount: shippingDiscount,
    min_subtotal: toMoney(data.min_subtotal),
    ends_at: toIsoInstant(data.ends_at),
  };
};
