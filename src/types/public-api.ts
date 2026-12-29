export const DOMAIN_CODES = [
  "POWER_TOOLS",
  "HAND_TOOLS",
  "ACCESSORIES",
] as const;

export type DomainCode = (typeof DOMAIN_CODES)[number];
/** Power-source codes are configured by the public Catalogue, not hardcoded by the Mini App. */
export type PowerSource = string;
/** `best_selling`: xếp theo số chiếc đã bán 30 ngày gần nhất (API bổ sung P12). */
export type ProductSort = "featured" | "updated_desc" | "name_asc" | "best_selling";
/**
 * Availability as the customer sees it. `IN_STOCK`: còn hàng ở ít nhất một trong hai kho;
 * `PREORDER`: hết hàng, khách để lại thông tin đặt trước. Số lượng còn nằm ở `stock_quantity`.
 */
export type PublicAvailability = "IN_STOCK" | "PREORDER";
export type ApiErrorCode =
  | "VALIDATION_ERROR"
  | "VALIDATION_FAILED"
  | "INVALID_CURSOR"
  | "INVALID_FILTER"
  | "INVALID_QUERY"
  | "INVALID_SORT"
  | "INVALID_DOMAIN"
  | "PRODUCT_NOT_FOUND"
  | "PRODUCT_NOT_AVAILABLE"
  | "RESOURCE_NOT_FOUND"
  | "METHOD_NOT_ALLOWED"
  | "IDEMPOTENCY_CONFLICT"
  | "IDEMPOTENCY_KEY_REQUIRED"
  | "IDEMPOTENCY_KEY_INVALID"
  | "CONSENT_REQUIRED"
  | "PRIVACY_VERSION_MISMATCH"
  | "RATE_LIMITED"
  | "RATE_LIMIT_EXCEEDED"
  | "MAINTENANCE"
  | "SERVICE_UNAVAILABLE"
  | "FEATURE_DISABLED"
  | "ORDER_NOT_FOUND"
  | "ORDER_NOT_CANCELLABLE"
  | "ZALO_TOKEN_INVALID"
  | "VOUCHER_INVALID"
  | "VOUCHER_NOT_APPLICABLE"
  | "UPSTREAM_UNAVAILABLE"
  | "INTERNAL_ERROR"
  | "INTERNAL_SERVER_ERROR";

export interface ApiMeta {
  request_id?: string;
  data_version?: string;
  /** Client transport failed before a HTTP response, not an API/server failure. */
  transport_error?: boolean;
  retry_after_seconds?: number;
  estimated_end_at?: string;
  idempotent_replay?: boolean;
}

/** Pagination is part of the product response data contract, never HTTP meta. */
export interface ProductPageInfo {
  total?: number;
  next_cursor: string | null;
  has_more: boolean;
  limit?: number;
}

export type FieldErrors = Record<string, string[]>;

export interface ApiSuccess<T> {
  success: true;
  message: string;
  data: T;
  meta: ApiMeta;
  /** Present only for Products, Search, and Related list responses. */
  page_info?: ProductPageInfo;
  error_code: null;
  errors: null;
}

export interface ApiFailure {
  success: false;
  message: string;
  data: null;
  meta: ApiMeta;
  error_code: ApiErrorCode;
  errors: FieldErrors | null;
}

export type ApiEnvelope<T> = ApiSuccess<T> | ApiFailure;

export const isApiSuccess = <T>(
  response: ApiEnvelope<T>,
): response is ApiSuccess<T> => response.success;

export interface BrandDto {
  code: string;
  display_name: string;
}

export interface DomainDto {
  code: DomainCode;
  display_name: string;
  icon?: string | null;
}

export interface CategoryDto {
  code: string;
  display_name: string;
  domain: DomainCode;
  parent_code?: string | null;
  path: string[];
  icon?: string | null;
  sort_order: number;
  /** Published product count for this category, not an inventory quantity. */
  product_count?: number;
}

export interface MediaDto {
  media_id: string;
  type: "IMAGE" | "VIDEO" | "DOCUMENT";
  url: string;
  thumbnail_url?: string | null;
  alt?: string | null;
  sort_order: number;
}

export interface FeatureDto {
  code: string;
  label: string;
  icon?: string | null;
}

export interface SpecItemDto {
  code: string;
  label: string;
  value: string;
  unit?: string | null;
}

export interface SpecGroupDto {
  code: string;
  label: string;
  items: SpecItemDto[];
}

export interface VariantAttributeDto {
  code: string;
  label: string;
  value: string;
}

export interface VariantDto {
  variant_id: string;
  variant_name: string;
  primary_code?: string | null;
  attributes: VariantAttributeDto[];
  availability: PublicAvailability;
  media?: MediaDto[];
  /** Trang riêng của mã này: trên máy chủ mỗi phiên bản cũng là một sản phẩm trong danh mục. */
  slug?: string | null;
  /** Máy chủ đánh dấu đây chính là mã của trang đang mở. */
  is_default?: boolean;
  /** Số lượng còn, cộng cả hai kho; vắng hoặc `null`: máy chủ chưa công bố. */
  stock_quantity?: number | null;
  /** Selling unit published for this SKU, e.g. "Chiếc" or "Thùng 10 chiếc". */
  unit?: string | null;
  /** App PV price for this SKU in whole VND; `null` = "Liên hệ". */
  price?: number | null;
  /** Pieces per carton, for showing the carton conversion. `null` = unknown. */
  pack_size?: number | null;
  /** Proposed: list price for this SKU, above `price`. */
  list_price?: number | null;
  /** Proposed: quantity price breaks for this SKU. */
  price_tiers?: PriceTierDto[];
  /** `false` when the backend sent no stock status (display default only). */
  availability_confirmed?: boolean;
  /** Mã khác cùng dòng, là một sản phẩm riêng: giá, tồn, tình trạng của trang đang mở không phải của nó. */
  is_sibling?: true;
}

export interface LinkableItemDto {
  label: string;
  product_slug?: string | null;
}

/** "From `min_quantity` pieces, each costs `unit_price`" (whole VND). */
export interface PriceTierDto {
  min_quantity: number;
  unit_price: number;
}

export interface ProductCardDto {
  product_id: string;
  slug: string;
  name: string;
  model?: string | null;
  primary_code?: string | null;
  brand: BrandDto;
  domain: DomainCode;
  category: CategoryDto;
  summary?: string | null;
  cover_media?: MediaDto | null;
  availability: PublicAvailability;
  /** Số lượng còn, cộng cả hai kho; vắng hoặc `null`: máy chủ chưa công bố, app chỉ ghi "Sẵn hàng". */
  stock_quantity?: number | null;
  updated_at: string;
  /**
   * Public App PV price in whole VND (`app_price`). `null` means the price is
   * not published ("Liên hệ"); absent means the endpoint predates prices.
   * The warehouse price is never part of the public contract.
   */
  price?: number | null;
  /** Selling unit when the product itself is a single sellable SKU. */
  unit?: string | null;
  /**
   * Pieces per carton ("thùng"). Orders are always counted in `unit`
   * (pieces); the warehouse ships cartons, so the app shows the conversion.
   */
  pack_size?: number | null;
  /** Proposed: list ("niêm yết") price shown struck through when above `price`. */
  list_price?: number | null;
  /** Proposed: quantity price breaks, e.g. from one carton. Orders still count pieces. */
  price_tiers?: PriceTierDto[];
  /**
   * `false` when the backend sent no stock status: the app still shows the
   * historic IN_STOCK default but never lets the product into the cart.
   */
  availability_confirmed?: boolean;
}

export interface ProductDetailDto extends ProductCardDto {
  description?: string | null;
  /** A public catalogue descriptor, not a selectable SKU/variant group. */
  family_name?: string | null;
  /** Public use/application copy approved in the catalogue. */
  usage?: string | null;
  /** Public package/accessory copy with barcode and pack-count data removed. */
  package_contents?: string | null;
  features?: FeatureDto[];
  spec_groups?: SpecGroupDto[];
  variants?: VariantDto[];
  bundle_items?: LinkableItemDto[];
  compatibility?: LinkableItemDto[];
  media?: MediaDto[];
}

/** Current public records resolved from D13's ID-only library lookup. */
export interface ProductIdLookupDto {
  items: ProductCardDto[];
  /** IDs confirmed by the public API as no longer available to the app. */
  missing_ids: string[];
}

export interface FacetOptionDto {
  value: string;
  label: string;
  count?: number;
}

export interface FacetDto {
  code: string;
  label: string;
  type: "CATEGORY" | "POWER_SOURCE" | "FEATURE" | "SPEC";
  options: FacetOptionDto[];
}

export interface ContactPhoneDto {
  display: string;
  tel: string;
}

export interface ZaloOaDto {
  id: string | null;
  chat_url: string;
}

export interface SupportHoursDto {
  timezone: "Asia/Ho_Chi_Minh";
  intervals: Array<{
    days: Array<"MON" | "TUE" | "WED" | "THU" | "FRI" | "SAT" | "SUN">;
    opens_at: string;
    closes_at: string;
  }>;
  /** Lời dặn thêm của cửa hàng, ví dụ ngày lễ nghỉ. */
  note?: string | null;
}

export interface PublicConfigDto {
  config_version: string;
  /** Optional public Fanpage target for the floating support widget. */
  fanpage?: { id: string | null; url: string } | null;
  hotline: ContactPhoneDto | null;
  hotline_fallback?: ContactPhoneDto | null;
  zalo_oa: ZaloOaDto | null;
  support_hours: SupportHoursDto | null;
  privacy_policy_url: string | null;
  /** Version of the exact privacy notice currently shown to the customer. */
  privacy_version: string | null;
  quote_request?: {
    max_items: number;
    max_quantity: number | null;
  };
  maintenance: {
    enabled: boolean;
    message: string | null;
    estimated_end_at: string | null;
  };
  min_supported_app_version: string | null;
  feature_flags: Record<string, boolean>;
}

export interface HomeSectionDto {
  kind: "CATEGORY_HIGHLIGHTS" | "FEATURED_PRODUCTS" | "RECENTLY_UPDATED";
  /** Raw Public Storefront section code, kept so Home can select FEATURED
   * without treating a cursor catalogue page as a homepage section. */
  source_code?: string | null;
  title: string;
  items: Array<CategoryDto | ProductCardDto>;
}

export interface HomeDto {
  domains: DomainDto[];
  sections: HomeSectionDto[];
}

export interface ProductQuery {
  q?: string;
  domain?: DomainCode;
  category?: string;
  /** A presentation-only collection entered from an approved Home shortcut.
   * It is retained in the app URL/cache but is never sent to Public Storefront. */
  home_category?: "CONCRETE";
  power_source?: PowerSource;
  feature?: string[];
  spec?: Record<string, string | string[]>;
  sort?: ProductSort;
  cursor?: string;
  limit?: number;
}

export interface QuoteRequestItemInput {
  product_id: string;
  variant_id?: string | null;
  /** A customer-stated quantity, never stock, reservation, or checkout quantity. */
  quantity?: number | null;
}

export interface QuoteRequestInput {
  /** The Public Storefront 1.2 request shape. A selected product is one item. */
  items: QuoteRequestItemInput[];
  full_name: string;
  phone: string;
  province_code?: string | null;
  note?: string | null;
  consent: true;
  privacy_version: string;
}

export interface QuoteAcceptedDto {
  request_id: string;
  status: "RECEIVED";
}

export interface HealthVersionDto {
  api_version: "v1";
  min_supported_app_version: string | null;
  status: "ok" | "maintenance";
}

/* Orders (P1/P2) ---------------------------------------------------------- */

export type FulfillmentMethodCode = "DELIVERY" | "PICKUP";
export type PickupReadyAfter = "SAME_DAY_4H" | "NEXT_DAY" | "TWO_DAYS";

export interface FulfillmentMethodDto {
  code: FulfillmentMethodCode;
  enabled: boolean;
}

export interface TimeSlotDto {
  code: string;
  label: string;
}

export interface PickupPointDto {
  id: string;
  code: string;
  name: string;
  address: string;
  phone: string | null;
  /** Seven 0/1 flags, Monday → Sunday. */
  open_days: string;
  open_time: string | null;
  close_time: string | null;
  ready_after: PickupReadyAfter | null;
  maps_url: string | null;
}

/** P1 `GET /public/fulfillment-options`. */
export interface FulfillmentOptionsDto {
  methods: FulfillmentMethodDto[];
  /** Whole VND; charged for DELIVERY only. */
  shipping_fee: number;
  /** Whole VND; `null` means delivery is never free. */
  free_shipping_from: number | null;
  /**
   * Proposed P1 extension, whole VND: from this goods amount (after discount, before shipping) the order is still
   * accepted but Hoa Nam calls to agree on payment. Missing = app default, `null` = no such rule.
   */
  confirm_payment_from?: number | null;
  /** Inclusive YYYY-MM-DD window for `requested_date`. */
  date_from: string;
  date_to: string;
  time_slots: TimeSlotDto[];
  checkout_note: string | null;
  pickup_points: PickupPointDto[];
  privacy_version: string;
  /** Proposed P1 extension; `null` = app defaults (50 lines × 9.999). */
  limits?: OrderLimitsDto | null;
}

export interface OrderLimitsDto {
  max_items: number;
  max_quantity: number;
}

export interface PublicOrderItemInput {
  /** Sellable SKU id as required by P2. */
  product_id: string;
  quantity: number;
}

/** P2 `POST /public/orders` body. */
export interface PublicOrderInput {
  items: PublicOrderItemInput[];
  full_name: string;
  phone: string;
  fulfillment_method: FulfillmentMethodCode;
  pickup_point_id: string | null;
  address: string | null;
  province_code: string | null;
  province_name: string | null;
  district_name: string | null;
  /** Proposed P2 extension (2-level administration since 01/07/2025). */
  ward_name?: string | null;
  requested_date: string;
  time_slot: string | null;
  note: string | null;
  zalo_user_id?: string | null;
  zalo_name?: string | null;
  /** Proposed P2 extension: voucher the server re-checks and applies (P11). */
  voucher_code?: string | null;
  consent: true;
  privacy_version: string;
}

export type PublicOrderStatus = "NEW" | "CONFIRMED" | "PREPARING" | "SHIPPING" | "READY" | "DONE" | "CANCELLED";

/** P2 response: totals are always calculated by the server. */
export interface PublicOrderAcceptedDto {
  order_id: string;
  code: string;
  status: PublicOrderStatus;
  fulfillment_method: FulfillmentMethodCode;
  requested_date: string;
  time_slot: string | null;
  subtotal: number;
  shipping_fee: number;
  /** Proposed: goods discount from a voucher (0 when none). total = subtotal − discount + shipping_fee. */
  discount?: number;
  voucher_code?: string | null;
  total: number;
  has_unpriced_items: boolean;
  /** Proposed: payment is agreed on the phone, so `payment_method` is not final yet. Missing = the app applies its own rule. */
  payment_to_confirm?: boolean;
  created_at: string;
}

/** P10 (proposed): a running promotion for the Home banner. */
export interface PromotionDto {
  id: string;
  title: string;
  subtitle: string | null;
  /** Short label on the banner, e.g. "-5%" or "Freeship". */
  badge: string | null;
  starts_at: string | null;
  /** Real end of the campaign; the app shows the date, never a fake countdown. */
  ends_at: string | null;
  voucher_code: string | null;
  /** Where the banner leads: a product query, or nothing. */
  link: { q?: string | null; domain?: DomainCode | null; category?: string | null } | null;
  tone: "primary" | "warm" | "success";
}

/** P11 (proposed): price a voucher against the current cart. */
export interface VoucherQuoteInput {
  code: string;
  items: PublicOrderItemInput[];
  fulfillment_method: FulfillmentMethodCode;
}

export interface VoucherQuoteDto {
  code: string;
  title: string;
  /** Goods discount in VND for this cart. */
  discount: number;
  /** Shipping fee waived in VND (delivery only). */
  shipping_discount: number;
  min_subtotal: number | null;
  ends_at: string | null;
}

/* Proposed endpoints (mocked until the backend ships them) --------------- */

export type OrderPaymentMethod = "COD" | "AT_STORE";

export interface PublicOrderLineDto {
  product_id: string;
  name: string;
  code: string | null;
  variant_name: string | null;
  unit: string;
  /** Pieces, as ordered. */
  quantity: number;
  unit_price: number | null;
  line_total: number | null;
  pack_size: number | null;
}

export interface OrderStatusEventDto {
  status: PublicOrderStatus;
  at: string;
  note: string | null;
}

export interface OrderPickupPointSummaryDto {
  name: string;
  address: string;
  phone: string | null;
  open_time: string | null;
  close_time: string | null;
  maps_url: string | null;
}

/** P4 `POST /public/orders/lookup` and P5 cancel response. Personal data is masked. */
export interface PublicOrderDetailDto extends PublicOrderAcceptedDto {
  time_slot_label: string | null;
  payment_method: OrderPaymentMethod;
  recipient_name: string;
  recipient_phone: string;
  address: string | null;
  province_name: string | null;
  ward_name: string | null;
  pickup_point: OrderPickupPointSummaryDto | null;
  note: string | null;
  items: PublicOrderLineDto[];
  history: OrderStatusEventDto[];
  can_cancel: boolean;
  cancel_reason: string | null;
  updated_at: string;
}

export interface OrderLookupInput {
  code: string;
  phone: string;
}

export type OrderCancelReason = "CHANGED_MIND" | "WRONG_ITEMS" | "WRONG_ADDRESS" | "DELIVERY_TIME" | "OTHER";

export interface OrderCancelInput {
  phone: string;
  reason_code: OrderCancelReason;
  note?: string | null;
}

/** P6/P7 administrative units (province → ward, no district since 01/07/2025). */
/** P8 (proposed): phone number behind a one-time Zalo `getPhoneNumber` token. */
export interface ZaloPhoneDto {
  phone: string;
}

export interface LocationDto {
  code: string;
  name: string;
}

