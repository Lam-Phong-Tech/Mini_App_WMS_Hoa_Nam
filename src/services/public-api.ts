import { isSafePathSegment } from "@/validation/text-input";
import { MACHINE_IMAGES, MachineImageCode } from "@/catalogue/machine-images";
import { normalizeSearchText } from "@/catalogue/catalogue-utils";
import { runtimeSettings, RuntimeSettings } from "@/config/runtime";
import {
  ApiEnvelope,
  ApiMeta,
  ApiSuccess,
  CategoryDto,
  DomainCode,
  FacetDto,
  FulfillmentOptionsDto,
  HealthVersionDto,
  HomeDto,
  ProductCardDto,
  ProductDetailDto,
  ProductIdLookupDto,
  ProductPageInfo,
  ProductQuery,
  PublicConfigDto,
  PublicOrderAcceptedDto,
  PublicOrderInput,
  QuoteAcceptedDto,
  QuoteRequestInput,
  LocationDto,
  OrderCancelInput,
  OrderLookupInput,
  PublicOrderDetailDto,
  ZaloPhoneDto,
  PriceTierDto,
  PromotionDto,
  VoucherQuoteDto,
  VoucherQuoteInput,
  isApiSuccess,
} from "@/types/public-api";
import { DevCommerceServer } from "./dev-mock-commerce";
import { DEV_PROVINCES, DEV_WARDS } from "./dev-locations";

import { createSafeFailure, requestEnvelope } from "./api-client";
import {
  mapBackendCategories,
  mapBackendConfig,
  mapBackendFacets,
  mapBackendFulfillmentOptions,
  mapBackendOrderAccepted,
  mapBackendHealth,
  mapBackendHome,
  mapBackendProductDetail,
  applyVariantCards,
  mapBackendProductsByIds,
  mapBackendProductPage,
  mapBackendQuoteAccepted,
  mapBackendLocations,
  mapBackendOrderDetail,
  mapBackendZaloPhone,
  mapBackendPromotions,
  mapBackendVoucherQuote,
} from "./backend-public-mappers";

interface DevFixture {
  fixture_label: "DEV_UI_PREVIEW_FIXTURE_NOT_UAT_OR_PRODUCTION";
  approved_catalogue_data_present: false;
  config: PublicConfigDto;
  home: HomeDto;
  categories: CategoryDto[];
  products: ProductCardDto[];
  product_details: ProductDetailDto[];
  facets: FacetDto[];
}

const devPreviewCategory = (code: string, display_name: string, domain: DomainCode, sort_order: number): CategoryDto => ({
  code,
  display_name,
  domain,
  parent_code: null,
  path: [domain, code],
  sort_order,
});

const devPreviewCategories: CategoryDto[] = [
  devPreviewCategory("DEV_DRILL_FASTEN", "Máy khoan & vặn vít", "POWER_TOOLS", 1),
  devPreviewCategory("DEV_CONCRETE", "Dụng cụ bê tông & xây nề", "POWER_TOOLS", 2),
  devPreviewCategory("DEV_GRINDING", "Máy mài & đánh bóng", "POWER_TOOLS", 3),
  devPreviewCategory("DEV_CUTTING", "Máy cưa & cắt", "POWER_TOOLS", 4),
  devPreviewCategory("DEV_MEASURING", "Đo lường & chiếu sáng", "POWER_TOOLS", 5),
  devPreviewCategory("DEV_GARDEN", "Làm vườn", "POWER_TOOLS", 6),
  devPreviewCategory("DEV_CLAMPING", "Dụng cụ kẹp giữ", "HAND_TOOLS", 1),
  devPreviewCategory("DEV_WRENCH", "Cờ lê", "HAND_TOOLS", 2),
  devPreviewCategory("DEV_FASTENING", "Dụng cụ siết vặn", "HAND_TOOLS", 3),
  devPreviewCategory("DEV_HAND_CUTTING", "Dụng cụ cắt", "HAND_TOOLS", 4),
  devPreviewCategory("DEV_HAND_MEASURING", "Dụng cụ đo lường", "HAND_TOOLS", 5),
  devPreviewCategory("DEV_WALL_FINISHING", "Dụng cụ sơn & làm tường", "HAND_TOOLS", 6),
  devPreviewCategory("DEV_BATTERY", "Pin & sạc", "ACCESSORIES", 1),
  devPreviewCategory("DEV_DRILL_BITS", "Mũi khoan & đầu vít", "ACCESSORIES", 2),
  devPreviewCategory("DEV_CUTTING_WHEELS", "Lưỡi cắt & đá mài", "ACCESSORIES", 3),
];

interface DevProductContent {
  name: string;
  model: string;
  description: string;
  features: string[];
  specs: Array<{ code: string; label: string; value: string }>;
  mediaFile: string;
}

/**
 * DEV-only App PV prices (whole VND) used by the mock P2 server. They are not
 * imported or approved prices. `null` exercises the "Liên hệ" path.
 */
const DEV_PREVIEW_PRICES: Record<string, number | null> = {
  DCPL2045: 1290000, "DCZC02-26": 2490000, "DCSM03-100": 1590000, DCMY125: 1890000,
  "DDF07-100": 790000, DCPR16351: 1390000, "DJZ03-6": 590000, "DZC05-26B": 1690000,
  D051612B: 290000, D020501: 190000, D130109: 90000, D211508: null,
};

/** Số lượng còn của dữ liệu mẫu (cộng cả hai kho). DCMY125 hết hàng nên là hàng đặt trước. */
const DEV_PREVIEW_STOCK: Record<string, number> = {
  DCPL2045: 48, "DCZC02-26": 126, "DCSM03-100": 35, DCMY125: 0, "DDF07-100": 210, DCPR16351: 7,
  "DJZ03-6": 64, "DZC05-26B": 18, D051612B: 340, D020501: 1250, D130109: 2480, D211508: 12,
};

/** Sample pieces-per-carton so the DEV preview shows the carton conversion. */
const DEV_PREVIEW_PACK_SIZES: Record<string, number> = { D020501: 20, D130109: 24, D051612B: 10, "DJZ03-6": 6 };

/** DEV list prices (struck through) — only where above the selling price. */
const DEV_PREVIEW_LIST_PRICES: Record<string, number> = { DCPL2045: 1490000, "DCZC02-26": 2790000, "DDF07-100": 890000, DCPR16351: 1550000 };

/** DEV carton tiers: from one carton −3%, from five cartons −6%. */
const devCartonTiers = (model: string): PriceTierDto[] | undefined => {
  const price = DEV_PREVIEW_PRICES[model];
  const pack = DEV_PREVIEW_PACK_SIZES[model];
  if (typeof price !== "number" || !pack) return undefined;
  const off = (percent: number) => Math.round(price * (100 - percent) / 100 / 100) * 100;
  return [{ min_quantity: pack, unit_price: off(3) }, { min_quantity: pack * 5, unit_price: off(6) }];
};

/** Thứ hạng bán chạy của dữ liệu mẫu (P12 `sort=best_selling`); BE thật xếp theo số chiếc đã bán 30 ngày. */
const DEV_PREVIEW_SALES_RANK = ["DCPL2045", "DCZC02-26", "D020501", "DDF07-100", "DCSM03-100", "DCPR16351", "D130109", "DJZ03-6"];

const devPreviewProduct = (index: number, categoryCode: string, content: DevProductContent): ProductDetailDto => {
  const category = devPreviewCategories.find((item) => item.code === categoryCode);
  if (!category) throw new Error(`Unknown DEV preview category: ${categoryCode}`);
  return {
    product_id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    slug: `dev-preview-${content.model.toLocaleLowerCase()}`,
    name: content.name,
    model: content.model,
    primary_code: null,
    brand: { code: "DEV_PREVIEW", display_name: "Dữ liệu mẫu DEV" },
    domain: category.domain,
    category,
    summary: `${content.description} (DEMO DEV)`,
    cover_media: {
      media_id: `dev-wireframe-${content.mediaFile}`,
      type: "IMAGE",
      // The DEV browser preview needs a locally served product asset. Runtime
      // production data continues to supply each approved public media URL.
      url: MACHINE_IMAGES[content.model as MachineImageCode],
      alt: `${content.name} — ảnh mẫu wireframe DEV`,
      sort_order: 0,
    },
    availability: DEV_PREVIEW_STOCK[content.model] ? "IN_STOCK" : "PREORDER",
    ...(DEV_PREVIEW_STOCK[content.model] ? { stock_quantity: DEV_PREVIEW_STOCK[content.model] } : {}),
    price: DEV_PREVIEW_PRICES[content.model] ?? null,
    unit: "Chiếc",
    pack_size: DEV_PREVIEW_PACK_SIZES[content.model] ?? null,
    ...(DEV_PREVIEW_LIST_PRICES[content.model] ? { list_price: DEV_PREVIEW_LIST_PRICES[content.model] } : {}),
    ...(devCartonTiers(content.model) ? { price_tiers: devCartonTiers(content.model) } : {}),
    updated_at: `2026-08-${String(20 + index).padStart(2, "0")}T08:00:00+07:00`,
    // The fixture itself is labelled DEV-only in its contract and Home notice.
    // Keep the rendered product copy equal to the wireframe so this reusable
    // template can accept a production DTO without presentation changes.
    description: content.description,
    features: content.features.map((label, featureIndex) => ({ code: `dev-feature-${index}-${featureIndex}`, label })),
    // Same group code for every product, as the backend mapper does: Compare
    // merges specification rows by group code.
    spec_groups: [{ code: "specifications", label: "Thông tin sản phẩm", items: content.specs }],
    variants: [],
    bundle_items: [],
    compatibility: [],
    media: [],
  };
};

const devPreviewProductDetails: ProductDetailDto[] = [
  devPreviewProduct(1, "DEV_DRILL_FASTEN", { name: "Máy vặn vít dùng pin không chổi than", model: "DCPL2045", description: "Thân máy nhỏ gọn, đèn LED đôi và cơ cấu kiểm soát mô-men xoắn cho không gian làm việc hẹp.", features: ["Không chổi than", "Đèn LED", "Kiểm soát mô-men xoắn"], specs: [{ code: "power", label: "Nguồn điện", value: "20V MAX" }, { code: "power_output", label: "Công suất tối đa", value: "270W" }, { code: "torque", label: "Mô-men xoắn", value: "45 N.m" }, { code: "chuck", label: "Dung lượng kẹp", value: "Lục giác 6,35 mm" }], mediaFile: "dcpl2045.jpg" }),
  devPreviewProduct(2, "DEV_CONCRETE", { name: "Máy đầm búa không dây", model: "DCZC02-26", description: "Ba chế độ khoan, khoan búa và phá dỡ; thiết kế tối ưu cho công việc bê tông và xây nề.", features: ["Không chổi than", "Điều khiển an toàn DSC", "3 chế độ"], specs: [{ code: "power", label: "Nguồn điện", value: "20V MAX" }, { code: "power_output", label: "Công suất tối đa", value: "600W" }, { code: "concrete", label: "Bê tông", value: "Ø26 mm" }, { code: "weight", label: "Trọng lượng", value: "3,4 kg" }], mediaFile: "dczc02-26.png" }),
  devPreviewProduct(3, "DEV_GRINDING", { name: "Máy mài góc dùng pin không chổi than", model: "DCSM03-100", description: "Máy mài góc dùng pin, tay cầm thoải mái và lưới lọc bụi kim loại tháo rời thuận tiện vệ sinh.", features: ["Không chổi than", "Chống rung", "Lọc bụi tháo rời"], specs: [{ code: "power", label: "Nguồn điện", value: "20V MAX" }, { code: "power_output", label: "Công suất tối đa", value: "630W" }, { code: "disc", label: "Đường kính đá", value: "Ø100 mm" }, { code: "speed", label: "Tốc độ định mức", value: "8.500/phút" }], mediaFile: "dcsm03-100.png" }),
  devPreviewProduct(4, "DEV_CUTTING", { name: "Cưa tròn không dây không chổi than", model: "DCMY125", description: "Cưa tròn dùng pin với góc cắt điều chỉnh, đèn làm việc LED và kết cấu gọn cho thao tác một tay.", features: ["Không chổi than", "Đèn LED", "Điều chỉnh góc cắt"], specs: [{ code: "power", label: "Nguồn điện", value: "20V MAX" }, { code: "power_output", label: "Công suất tối đa", value: "800W" }, { code: "blade", label: "Lưỡi cưa", value: "Ø125 mm" }, { code: "angle", label: "Góc cắt", value: "45°" }], mediaFile: "dcmy125.png" }),
  devPreviewProduct(5, "DEV_MEASURING", { name: "Máy đo khoảng cách bằng laser", model: "DDF07-100", description: "Thiết bị đo khoảng cách laser nhỏ gọn, hỗ trợ nhiều chế độ đo và màn hình đọc rõ thông số.", features: ["Đo 8 lần", "Màn hình số", "Tự tắt tiết kiệm pin"], specs: [{ code: "range", label: "Phạm vi đo", value: "0,05-100 m" }, { code: "resolution", label: "Đơn vị nhỏ nhất", value: "1 mm" }, { code: "laser", label: "Cấp laser", value: "2" }, { code: "weight", label: "Trọng lượng", value: "102 g" }], mediaFile: "ddf07-100.png" }),
  devPreviewProduct(6, "DEV_GARDEN", { name: "Cắt cành không dây không chổi than", model: "DCPR16351", description: "Kéo cắt cành dùng pin, lưỡi thép SK5 và thân máy nhỏ gọn cho công việc làm vườn.", features: ["Không chổi than", "Lưỡi SK5", "Công tắc an toàn"], specs: [{ code: "power", label: "Nguồn điện", value: "16V MAX" }, { code: "power_output", label: "Công suất tối đa", value: "500W" }, { code: "hard_branch", label: "Cành cứng", value: "Ø20 mm" }, { code: "soft_branch", label: "Cành mềm", value: "Ø35 mm" }], mediaFile: "dcpr16351.png" }),
  devPreviewProduct(7, "DEV_DRILL_FASTEN", { name: "Máy khoan điện", model: "DJZ03-6", description: "Máy khoan điện nhỏ gọn, tốc độ biến đổi và công tắc đảo chiều cho các công việc khoan cơ bản.", features: ["Tốc độ biến đổi", "Đảo chiều", "Đầu kẹp 6,5 mm"], specs: [{ code: "power", label: "Nguồn điện", value: "Điện AC" }, { code: "power_output", label: "Công suất", value: "420W" }, { code: "speed", label: "Tốc độ không tải", value: "0-4.200/phút" }, { code: "steel", label: "Khả năng khoan thép", value: "Ø6,5 mm" }], mediaFile: "djz03-6.png" }),
  devPreviewProduct(8, "DEV_CONCRETE", { name: "Máy khoan búa", model: "DZC05-26B", description: "Máy khoan búa điện với ba chế độ khoan, búa-khoan và phá dỡ cho công việc xây dựng.", features: ["3 chế độ", "Khớp an toàn", "SDS-Plus"], specs: [{ code: "power", label: "Nguồn điện", value: "Điện AC" }, { code: "power_output", label: "Công suất", value: "800W" }, { code: "speed", label: "Tốc độ không tải", value: "0-1.200/phút" }, { code: "concrete", label: "Bê tông", value: "Ø26 mm" }], mediaFile: "dzc05-26b.png" }),
  devPreviewProduct(9, "DEV_WRENCH", { name: "Bộ cờ lê kết hợp 12 chi tiết", model: "D051612B", description: "Bộ cờ lê thép dụng cụ mạ crôm mờ chống gỉ, xếp trong túi vải dễ cất giữ và mang theo.", features: ["12 chi tiết", "Thép dụng cụ", "Túi đựng đi kèm"], specs: [{ code: "set", label: "Quy cách", value: "Bộ 12 chi tiết" }, { code: "size", label: "Cỡ cờ lê", value: "6-32 mm" }], mediaFile: "d051612b.jpg" }),
  devPreviewProduct(10, "DEV_FASTENING", { name: "Bộ đầu vít 26 chi tiết", model: "D020501", description: "Bộ đầu vít nhiều quy cách được sắp xếp trong hộp, phù hợp sửa chữa và bảo trì thông dụng.", features: ["26 chi tiết", "Hộp phân loại", "Nhiều chuẩn đầu vít"], specs: [{ code: "set", label: "Quy cách", value: "26 chi tiết" }, { code: "package", label: "Kiểu đóng gói", value: "Hộp" }, { code: "group", label: "Nhóm", value: "Dụng cụ siết vặn" }], mediaFile: "d020501.jpg" }),
  devPreviewProduct(11, "DEV_HAND_MEASURING", { name: "Thước cuộn thép", model: "D130109", description: "Thước cuộn thép có bề mặt sơn mờ giảm phản chiếu và vỏ ABS chịu va đập.", features: ["Vỏ ABS", "Móc chống trượt", "Bề mặt sơn mờ"], specs: [{ code: "size", label: "Quy cách", value: "5 m x 25 mm" }, { code: "width", label: "Bề rộng", value: "25 mm" }], mediaFile: "d130109.jpg" }),
  devPreviewProduct(12, "DEV_WALL_FINISHING", { name: "Bàn cắt gạch", model: "D211508", description: "Bàn cắt gạch dùng lưỡi hợp kim, hỗ trợ đường cắt thẳng và cơ cấu dẫn hướng ổn định.", features: ["Lưỡi hợp kim", "Dẫn hướng ổn định", "Khung thép"], specs: [{ code: "tile_thickness", label: "Độ dày gạch", value: "6-15 mm" }, { code: "tile_width", label: "Chiều rộng gạch", value: "35-800 mm" }], mediaFile: "d211508.jpg" }),
];

const devPreviewFixture: DevFixture = {
  fixture_label: "DEV_UI_PREVIEW_FIXTURE_NOT_UAT_OR_PRODUCTION",
  approved_catalogue_data_present: false,
  config: {
    config_version: "DEV-UI-PREVIEW-1",
    hotline: null,
    zalo_oa: null,
    // Cùng lịch với /config trên DEV để bản xem thử có trạng thái "đang làm việc / ngoài giờ".
    support_hours: { timezone: "Asia/Ho_Chi_Minh", intervals: [
      { days: ["MON", "TUE", "WED", "THU", "FRI"], opens_at: "08:00", closes_at: "17:30" },
      { days: ["SAT"], opens_at: "08:00", closes_at: "12:00" },
    ], note: "Chủ nhật và ngày lễ nghỉ." },
    // DEV placeholders so quote/preorder requests can be submitted to the mock.
    // Chưa có trang chính sách thật: để trống, app hiện phần giải thích có sẵn thay vì mở một địa chỉ không tồn tại.
    privacy_policy_url: null,
    privacy_version: "DEV-1",
    quote_request: { max_items: 20, max_quantity: null },
    maintenance: {
      enabled: false,
      message: null,
      estimated_end_at: null,
    },
    min_supported_app_version: null,
    feature_flags: {
      catalogue_enabled: true,
      quote_request_enabled: true,
      // Lets an ordering build exercise the mock P1/P2 flow; an ordering UI
      // still needs VITE_ENABLE_ORDERS or the DEV preview build switch.
      orders: true,
    },
  },
  home: {
    domains: [
      { code: "POWER_TOOLS", display_name: "Máy công cụ" },
      { code: "HAND_TOOLS", display_name: "Dụng cụ cầm tay" },
      { code: "ACCESSORIES", display_name: "Phụ kiện" },
    ],
    sections: [
      {
        kind: "CATEGORY_HIGHLIGHTS",
        title: "Danh mục nổi bật",
        items: [
          devPreviewCategories.find((category) => category.code === "DEV_CLAMPING")!,
          devPreviewCategories.find((category) => category.code === "DEV_CONCRETE")!,
          devPreviewCategories.find((category) => category.code === "DEV_HAND_CUTTING")!,
          devPreviewCategories.find((category) => category.code === "DEV_DRILL_FASTEN")!,
        ],
      },
      {
        kind: "FEATURED_PRODUCTS",
        title: "Mẫu hiển thị",
        items: devPreviewProductDetails.slice(0, 4),
      },
    ],
  },
  categories: devPreviewCategories,
  products: devPreviewProductDetails,
  product_details: devPreviewProductDetails,
  facets: [
    {
      code: "category",
      label: "Danh mục",
      type: "CATEGORY",
      options: devPreviewCategories.map((category) => ({
        value: category.code,
        label: category.display_name,
        count: devPreviewProductDetails.filter((product) => product.category.code === category.code).length,
      })),
    },
  ],
};

export interface PublicApiAdapter {
  getConfig(): Promise<ApiEnvelope<PublicConfigDto>>;
  getHome(): Promise<ApiEnvelope<HomeDto>>;
  getCategories(domain?: DomainCode): Promise<ApiEnvelope<CategoryDto[]>>;
  getProducts(query?: ProductQuery): Promise<ApiEnvelope<ProductCardDto[]>>;
  getProductsByIds(productIds: string[]): Promise<ApiEnvelope<ProductIdLookupDto>>;
  getProduct(slug: string): Promise<ApiEnvelope<ProductDetailDto>>;
  getRelatedProducts(
    slug: string,
    cursor?: string,
    limit?: number,
  ): Promise<ApiEnvelope<ProductCardDto[]>>;
  getFacets(query?: ProductQuery): Promise<ApiEnvelope<FacetDto[]>>;
  getHealthVersion(): Promise<ApiEnvelope<HealthVersionDto>>;
  createQuoteRequest(
    input: QuoteRequestInput,
    idempotencyKey: string,
  ): Promise<ApiEnvelope<QuoteAcceptedDto>>;
  /** P1: delivery/pickup options for the checkout screen. */
  getFulfillmentOptions(): Promise<ApiEnvelope<FulfillmentOptionsDto>>;
  /** P2: create a real order. Totals in the response are authoritative. */
  createOrder(
    input: PublicOrderInput,
    idempotencyKey: string,
  ): Promise<ApiEnvelope<PublicOrderAcceptedDto>>;
  /** P4 (proposed): order status by code + phone. */
  lookupOrder(input: OrderLookupInput): Promise<ApiEnvelope<PublicOrderDetailDto>>;
  /** P5 (proposed): customer cancels while NEW/CONFIRMED. */
  cancelOrder(code: string, input: OrderCancelInput, idempotencyKey: string): Promise<ApiEnvelope<PublicOrderDetailDto>>;
  /** P6 (proposed): provinces/cities (34 since 01/07/2025). */
  getProvinces(): Promise<ApiEnvelope<LocationDto[]>>;
  /** P7 (proposed): wards of a province. */
  getWards(provinceCode: string): Promise<ApiEnvelope<LocationDto[]>>;
  /** P8 (proposed): exchange a one-time Zalo phone token for the number. */
  resolveZaloPhone(token: string): Promise<ApiEnvelope<ZaloPhoneDto>>;
  /** P10 (proposed): running promotions for the Home banner. */
  getPromotions(): Promise<ApiEnvelope<PromotionDto[]>>;
  /** P11 (proposed): check a voucher against the current cart. */
  quoteVoucher(input: VoucherQuoteInput): Promise<ApiEnvelope<VoucherQuoteDto>>;
}

/** A created order must survive slow mobile networks; the customer retries
 * with the same Idempotency-Key, so a long timeout cannot duplicate it. */
export const ORDER_REQUEST_TIMEOUT_MS = 20_000;

let requestSequence = 0;

const createRequestId = () => {
  requestSequence += 1;
  return `client-${Date.now().toString(36)}-${requestSequence}`;
};

const asSuccess = <T>(data: T, meta: ApiMeta = {}): ApiSuccess<T> => ({
  success: true,
  message: "Đã tải dữ liệu",
  data,
  meta: {
    request_id: createRequestId(),
    ...meta,
  },
  error_code: null,
  errors: null,
});

const appendQuery = (query?: ProductQuery): string => {
  if (!query) return "";

  const searchParams = new URLSearchParams();
  if (query.q?.trim()) searchParams.set("q", query.q.trim());
  if (query.domain) searchParams.set("domain", query.domain);
  if (query.category) searchParams.set("category", query.category);
  if (query.power_source) searchParams.set("power_source", query.power_source);
  query.feature?.forEach((feature) => searchParams.append("feature", feature));
  if (query.spec) {
    Object.entries(query.spec).forEach(([code, value]) => {
      if (!/^[a-z][a-z0-9_]*$/.test(code)) return;
      const values = Array.isArray(value) ? value : [value];
      values.forEach((item) => searchParams.append(`spec.${code}`, item));
    });
  }
  if (query.sort) searchParams.set("sort", query.sort);
  if (query.cursor) searchParams.set("cursor", query.cursor);
  if (query.limit) searchParams.set("limit", String(query.limit));

  const serialized = searchParams.toString();
  return serialized ? `?${serialized}` : "";
};

const PUBLIC_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** D13 accepts stable UUID IDs only and the server limits a batch to 50. */
export const normalizeProductIdsLookup = (productIds: string[]): string[] | null => {
  const normalized: string[] = [];
  const seen = new Set<string>();
  for (const value of productIds) {
    const id = value.trim().toLowerCase();
    if (!PUBLIC_UUID.test(id)) return null;
    if (!seen.has(id)) {
      seen.add(id);
      normalized.push(id);
    }
  }
  return normalized.length && normalized.length <= 50 ? normalized : null;
};

const appendIdsLookupQuery = (productIds: string[]): string => {
  const parameters = new URLSearchParams();
  productIds.forEach((productId) => parameters.append("ids[]", productId));
  return `?${parameters.toString()}`;
};

const createApiBaseUrl = (origin: string): string =>
  `${origin.replace(/\/$/, "")}/api/v1/public`;

export class HttpPublicApiAdapter implements PublicApiAdapter {
  private readonly apiBaseUrl: string;

  constructor(origin: string) {
    this.apiBaseUrl = createApiBaseUrl(origin);
  }

  private get(path: string): Promise<ApiEnvelope<unknown>> {
    return requestEnvelope<unknown>(`${this.apiBaseUrl}${path}`, {
      headers: {
        Accept: "application/json",
        "X-Request-ID": createRequestId(),
      },
    });
  }

  private async mapResponse<T>(
    response: Promise<ApiEnvelope<unknown>>,
    mapper: (value: unknown) => T | null,
  ): Promise<ApiEnvelope<T>> {
    const envelope = await response;
    if (!envelope.success) return envelope;

    const data = mapper(envelope.data);
    return data === null
      ? createSafeFailure("INTERNAL_ERROR", envelope.meta)
      : { ...envelope, data };
  }

  async getConfig(): Promise<ApiEnvelope<PublicConfigDto>> {
    return this.mapResponse(this.get("/config"), mapBackendConfig);
  }

  async getHome(): Promise<ApiEnvelope<HomeDto>> {
    return this.mapResponse(this.get("/home"), mapBackendHome);
  }

  async getCategories(domain?: DomainCode): Promise<ApiEnvelope<CategoryDto[]>> {
    return this.mapResponse(
      this.get(`/categories${domain ? `?domain=${encodeURIComponent(domain)}` : ""}`),
      mapBackendCategories,
    );
  }

  async getProducts(query?: ProductQuery): Promise<ApiEnvelope<ProductCardDto[]>> {
    const envelope = await this.get(`/products${appendQuery(query)}`);
    if (!envelope.success) return envelope;
    const page = mapBackendProductPage(envelope.data);
    return {
      ...envelope,
      data: page.items,
      page_info: page.page_info,
    };
  }

  async getProductsByIds(productIds: string[]): Promise<ApiEnvelope<ProductIdLookupDto>> {
    const ids = normalizeProductIdsLookup(productIds);
    if (!ids) return createSafeFailure("INVALID_QUERY");
    return this.mapResponse(this.get(`/products${appendIdsLookupQuery(ids)}`), mapBackendProductsByIds);
  }

  async getProduct(slug: string): Promise<ApiEnvelope<ProductDetailDto>> {
    // ".." hay ký tự lạ trên đường dẫn không được trở thành một địa chỉ API khác.
    if (!isSafePathSegment(slug)) return createSafeFailure("RESOURCE_NOT_FOUND");
    const response = await this.mapResponse(this.get(`/products/${encodeURIComponent(slug)}`), mapBackendProductDetail);
    if (!isApiSuccess(response)) return response;
    // Máy chủ không ghi tình trạng của các mã cùng dòng: hỏi thêm một lượt theo id. Không hỏi được thì vẫn mở trang như thường.
    const ids = (response.data.variants ?? []).filter((variant) => variant.availability_confirmed === false || variant.slug === undefined).map((variant) => variant.variant_id);
    const lookupIds = response.data.variants && response.data.variants.length > 1 ? normalizeProductIdsLookup(ids.slice(0, 50)) : null;
    if (!lookupIds) return response;
    // Mạng yếu thì không bắt cả trang chờ lượt hỏi thêm này.
    const cards = await Promise.race([
      this.getProductsByIds(lookupIds).catch(() => null),
      new Promise<null>((resolve) => { setTimeout(() => resolve(null), SIBLING_LOOKUP_MS); }),
    ]);
    return cards && isApiSuccess(cards) ? { ...response, data: applyVariantCards(response.data, cards.data.items) } : response;
  }

  getRelatedProducts(
    slug: string,
    cursor?: string,
    limit?: number,
  ): Promise<ApiEnvelope<ProductCardDto[]>> {
    const search = appendQuery({ cursor, limit });
    return this.getProductsFromPage(`/products/${encodeURIComponent(slug)}/related${search}`);
  }

  private async getProductsFromPage(path: string): Promise<ApiEnvelope<ProductCardDto[]>> {
    const envelope = await this.get(path);
    if (!envelope.success) return envelope;
    const page = mapBackendProductPage(envelope.data);
    return {
      ...envelope,
      data: page.items,
      page_info: page.page_info,
    };
  }

  async getFacets(query?: ProductQuery): Promise<ApiEnvelope<FacetDto[]>> {
    return this.mapResponse(this.get(`/facets${appendQuery(query)}`), mapBackendFacets);
  }

  async getHealthVersion(): Promise<ApiEnvelope<HealthVersionDto>> {
    return this.mapResponse(this.get("/health/version"), mapBackendHealth);
  }

  createQuoteRequest(
    input: QuoteRequestInput,
    idempotencyKey: string,
  ): Promise<ApiEnvelope<QuoteAcceptedDto>> {
    return this.mapResponse(requestEnvelope<unknown>(`${this.apiBaseUrl}/quote-requests`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
        "X-Request-ID": createRequestId(),
      },
      body: JSON.stringify(input),
    }, fetch, 15_000), mapBackendQuoteAccepted);
  }

  async getFulfillmentOptions(): Promise<ApiEnvelope<FulfillmentOptionsDto>> {
    return this.mapResponse(this.get("/fulfillment-options"), mapBackendFulfillmentOptions);
  }

  createOrder(
    input: PublicOrderInput,
    idempotencyKey: string,
  ): Promise<ApiEnvelope<PublicOrderAcceptedDto>> {
    return this.mapResponse(requestEnvelope<unknown>(`${this.apiBaseUrl}/orders`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
        "X-Request-ID": createRequestId(),
      },
      body: JSON.stringify(input),
    }, fetch, ORDER_REQUEST_TIMEOUT_MS), mapBackendOrderAccepted);
  }

  private post(path: string, body: unknown, idempotencyKey?: string): Promise<ApiEnvelope<unknown>> {
    return requestEnvelope<unknown>(`${this.apiBaseUrl}${path}`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
        "X-Request-ID": createRequestId(),
      },
      body: JSON.stringify(body),
    }, fetch, ORDER_REQUEST_TIMEOUT_MS);
  }

  // Phone goes in a POST body, never in a URL that proxies and logs keep.
  lookupOrder(input: OrderLookupInput): Promise<ApiEnvelope<PublicOrderDetailDto>> {
    return this.mapResponse(this.post("/orders/lookup", input), mapBackendOrderDetail);
  }

  cancelOrder(code: string, input: OrderCancelInput, idempotencyKey: string): Promise<ApiEnvelope<PublicOrderDetailDto>> {
    return this.mapResponse(this.post(`/orders/${encodeURIComponent(code)}/cancel`, input, idempotencyKey), mapBackendOrderDetail);
  }

  getProvinces(): Promise<ApiEnvelope<LocationDto[]>> {
    return this.mapResponse(this.get("/locations/provinces"), mapBackendLocations);
  }

  getWards(provinceCode: string): Promise<ApiEnvelope<LocationDto[]>> {
    return this.mapResponse(this.get(`/locations/provinces/${encodeURIComponent(provinceCode)}/wards`), mapBackendLocations);
  }

  resolveZaloPhone(token: string): Promise<ApiEnvelope<ZaloPhoneDto>> {
    return this.mapResponse(this.post("/zalo/phone", { token }), mapBackendZaloPhone);
  }

  getPromotions(): Promise<ApiEnvelope<PromotionDto[]>> {
    return this.mapResponse(this.get("/promotions"), (data) => mapBackendPromotions(data));
  }

  quoteVoucher(input: VoucherQuoteInput): Promise<ApiEnvelope<VoucherQuoteDto>> {
    return this.mapResponse(this.post("/vouchers/quote", input), mapBackendVoucherQuote);
  }
}

const getDevCursorOffset = (cursor: string | undefined): number | null => {
  if (!cursor) return 0;
  const match = /^dev-preview-offset-(\d+)$/.exec(cursor);
  if (!match) return null;
  return Number.parseInt(match[1], 10);
};

const getDevPageLimit = (limit: number | undefined): number => {
  if (!Number.isFinite(limit)) return 20;
  return Math.min(Math.max(Math.floor(limit ?? 20), 1), 50);
};

const hasDevValueFilter = (query: ProductQuery): boolean =>
  Boolean(query.power_source || query.feature?.length || Object.keys(query.spec ?? {}).length);

const onlyLettersAndDigits = (value: string): string => value.replace(/[^a-z0-9]/g, "");

/**
 * Khớp theo từng chữ: mỗi chữ khách gõ phải mở đầu một chữ trong tên hoặc nhóm hàng, riêng mã máy khớp ở đoạn nào cũng
 * được ("2045", "dcpl 2045"). Không dò câu giới thiệu: bỏ dấu thì "khoảng" trong câu cũng thành "khoan". `null`: không khớp.
 */
const getDevSearchRank = (product: ProductCardDto, normalizedQuery: string): number | null => {
  const code = onlyLettersAndDigits(normalizedQuery);
  const codes = [product.model, product.primary_code].map((value) => onlyLettersAndDigits(normalizeSearchText(value ?? "")));
  if (code && codes.includes(code)) return 0;
  const name = normalizeSearchText(product.name);
  if (name.startsWith(normalizedQuery)) return 1;
  const terms = normalizedQuery.split(" ");
  const covers = (text: string, matches: (word: string, term: string) => boolean = (word, term) => word.startsWith(term)) => {
    const words = text.split(/[^a-z0-9.]+/);
    return terms.every((term) => words.some((word) => matches(word, term)));
  };
  // Gõ "khoan" thì máy khoan rồi máy cùng nhóm khoan đứng trước máy đo "khoảng cách".
  const nameAndGroup = `${name} ${normalizeSearchText(product.category.display_name)}`;
  const sameWord = (word: string, term: string) => word === term;
  if (covers(name, sameWord)) return 2;
  if (covers(nameAndGroup, sameWord)) return 3;
  if (covers(name) || (code.length > 1 && codes.some((value) => value.includes(code)))) return 4;
  return covers(nameAndGroup) ? 5 : null;
};

const filterDevProducts = (query: ProductQuery = {}): ProductCardDto[] => {
  const normalizedQuery = normalizeSearchText(query.q ?? "");
  if (hasDevValueFilter(query)) return [];

  const filtered = devPreviewFixture.products.filter((product) => {
    if (query.domain && product.domain !== query.domain) return false;
    if (query.category && product.category.code !== query.category) return false;
    return !normalizedQuery || getDevSearchRank(product, normalizedQuery) !== null;
  });

  return [...filtered].sort((first, second) => {
    if (query.sort === "name_asc") {
      return first.name.localeCompare(second.name, "vi");
    }
    if (query.sort === "updated_desc") {
      return second.updated_at.localeCompare(first.updated_at);
    }
    if (query.sort === "best_selling") {
      const rank = (product: ProductCardDto) => {
        const position = DEV_PREVIEW_SALES_RANK.indexOf(product.model ?? "");
        return position < 0 ? DEV_PREVIEW_SALES_RANK.length : position;
      };
      return rank(first) - rank(second);
    }
    if (normalizedQuery) {
      return (getDevSearchRank(first, normalizedQuery) ?? 9) - (getDevSearchRank(second, normalizedQuery) ?? 9);
    }
    return 0;
  });
};

const getDevProductPage = (
  products: ProductCardDto[],
  cursor: string | undefined,
  limit: number | undefined,
): ApiEnvelope<ProductCardDto[]> => {
  const offset = getDevCursorOffset(cursor);
  if (offset === null || offset > products.length) {
    return createSafeFailure("INVALID_CURSOR");
  }

  const pageLimit = getDevPageLimit(limit);
  const data = products.slice(offset, offset + pageLimit);
  const nextOffset = offset + data.length;
  const pageInfo: ProductPageInfo = {
    total: products.length,
    limit: pageLimit,
    next_cursor: nextOffset < products.length ? `dev-preview-offset-${nextOffset}` : null,
    has_more: nextOffset < products.length,
  };
  return { ...asSuccess(data), page_info: pageInfo };
};

/**
 * Độ trễ mạng mô phỏng cho dữ liệu mẫu (chỉ khi đặt VITE_DEV_MOCK_LATENCY_MS),
 * để bản xem thử hiện khung tải giống khi gọi API thật. Mặc định 0.
 */
const DEV_MOCK_LATENCY_MS = Math.max(0, Number(import.meta.env.VITE_DEV_MOCK_LATENCY_MS ?? 0) || 0);
const withDevLatency = <T>(value: T): Promise<T> => (DEV_MOCK_LATENCY_MS
  ? new Promise((resolve) => { setTimeout(() => resolve(value), DEV_MOCK_LATENCY_MS); })
  : Promise.resolve(value));

/** Chờ tối đa chừng này để biết tình trạng các mã cùng dòng. */
const SIBLING_LOOKUP_MS = 1500;

export class DevMockPublicApiAdapter implements PublicApiAdapter {
  getConfig(): Promise<ApiEnvelope<PublicConfigDto>> {
    return Promise.resolve(asSuccess(devPreviewFixture.config));
  }

  getHome(): Promise<ApiEnvelope<HomeDto>> {
    return Promise.resolve(asSuccess(devPreviewFixture.home));
  }

  getCategories(domain?: DomainCode): Promise<ApiEnvelope<CategoryDto[]>> {
    const categories = domain
      ? devPreviewFixture.categories.filter((category) => category.domain === domain)
      : devPreviewFixture.categories;
    return Promise.resolve(asSuccess(categories.map((category) => ({
      ...category,
      product_count: devPreviewFixture.products.filter((product) => product.category.code === category.code).length,
    }))));
  }

  getProducts(query?: ProductQuery): Promise<ApiEnvelope<ProductCardDto[]>> {
    return withDevLatency(getDevProductPage(filterDevProducts(query), query?.cursor, query?.limit));
  }

  getProductsByIds(productIds: string[]): Promise<ApiEnvelope<ProductIdLookupDto>> {
    const uniqueIds = Array.from(new Set(productIds));
    const productsById = new Map(devPreviewFixture.products.map((product) => [product.product_id, product]));
    const items = uniqueIds.reduce<ProductCardDto[]>((products, id) => {
      const product = productsById.get(id);
      if (product) products.push(product);
      return products;
    }, []);
    return Promise.resolve(asSuccess({
      items,
      missing_ids: uniqueIds.filter((id) => !productsById.has(id)),
    }));
  }

  getProduct(slug: string): Promise<ApiEnvelope<ProductDetailDto>> {
    const product = devPreviewFixture.product_details.find((item) => item.slug === slug);
    return withDevLatency(product ? asSuccess(product) : createSafeFailure("PRODUCT_NOT_FOUND"));
  }

  getRelatedProducts(
    slug: string,
    cursor?: string,
    limit?: number,
  ): Promise<ApiEnvelope<ProductCardDto[]>> {
    const product = devPreviewFixture.product_details.find((item) => item.slug === slug);
    if (!product) return Promise.resolve(createSafeFailure("PRODUCT_NOT_FOUND"));

    const related = devPreviewFixture.products.filter(
      (item) => item.slug !== product.slug && item.domain === product.domain,
    );
    return withDevLatency(getDevProductPage(related, cursor, limit));
  }

  getFacets(query?: ProductQuery): Promise<ApiEnvelope<FacetDto[]>> {
    const categories = query?.domain
      ? devPreviewFixture.categories.filter((category) => category.domain === query.domain)
      : devPreviewFixture.categories;
    const facets = devPreviewFixture.facets.map((facet) => ({
      ...facet,
      options: facet.options.filter((option) => categories.some((category) => category.code === option.value)),
    }));
    return Promise.resolve(asSuccess(facets));
  }

  getHealthVersion(): Promise<ApiEnvelope<HealthVersionDto>> {
    return Promise.resolve(
      asSuccess({
        api_version: "v1",
        min_supported_app_version: null,
        status: "ok",
      }),
    );
  }

  /** Stand-in commerce backend; see dev-mock-commerce.ts. */
  private readonly commerce = new DevCommerceServer({
    products: devPreviewFixture.product_details,
    options: () => devFulfillmentOptions(),
    quotePrivacyVersion: "DEV-1",
    provinces: DEV_PROVINCES,
    wards: DEV_WARDS,
  });

  createQuoteRequest(input: QuoteRequestInput, idempotencyKey: string): Promise<ApiEnvelope<QuoteAcceptedDto>> {
    return Promise.resolve(this.commerce.createQuoteRequest(input, idempotencyKey));
  }

  getFulfillmentOptions(): Promise<ApiEnvelope<FulfillmentOptionsDto>> {
    return Promise.resolve(this.commerce.getFulfillmentOptions());
  }

  createOrder(input: PublicOrderInput, idempotencyKey: string): Promise<ApiEnvelope<PublicOrderAcceptedDto>> {
    return Promise.resolve(this.commerce.createOrder(input, idempotencyKey));
  }

  lookupOrder(input: OrderLookupInput): Promise<ApiEnvelope<PublicOrderDetailDto>> {
    return Promise.resolve(this.commerce.lookupOrder(input));
  }

  cancelOrder(code: string, input: OrderCancelInput, idempotencyKey: string): Promise<ApiEnvelope<PublicOrderDetailDto>> {
    return Promise.resolve(this.commerce.cancelOrder(code, input, idempotencyKey));
  }

  getProvinces(): Promise<ApiEnvelope<LocationDto[]>> {
    return Promise.resolve(this.commerce.getProvinces());
  }

  getWards(provinceCode: string): Promise<ApiEnvelope<LocationDto[]>> {
    return Promise.resolve(this.commerce.getWards(provinceCode));
  }

  resolveZaloPhone(token: string): Promise<ApiEnvelope<ZaloPhoneDto>> {
    return Promise.resolve(this.commerce.resolveZaloPhone(token));
  }

  getPromotions(): Promise<ApiEnvelope<PromotionDto[]>> {
    return Promise.resolve(this.commerce.getPromotions());
  }

  quoteVoucher(input: VoucherQuoteInput): Promise<ApiEnvelope<VoucherQuoteDto>> {
    return Promise.resolve(this.commerce.quoteVoucher(input));
  }
}

const addDays = (isoDate: string, days: number): string => {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/** DEV-only P1 values; the dates follow the device clock like the server. */
/** DEV catalogue records, for tests of the DEV commerce mock. */
export const getDevPreviewProductDetails = (): ProductDetailDto[] => devPreviewFixture.product_details;

/** Ngày hôm nay theo giờ Việt Nam (UTC+7): 00:00–07:00 sáng ở VN vẫn là "hôm qua" theo UTC. */
export const vietnamToday = (now = Date.now()): string => new Date(now + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);

export const devFulfillmentOptions = (today = vietnamToday()): FulfillmentOptionsDto => ({
  methods: [{ code: "DELIVERY", enabled: true }, { code: "PICKUP", enabled: true }],
  shipping_fee: 30000,
  free_shipping_from: 2000000,
  confirm_payment_from: 50000000,
  date_from: addDays(today, 1),
  date_to: addDays(today, 14),
  time_slots: [{ code: "08-12", label: "08:00 - 12:00" }, { code: "13-17", label: "13:00 - 17:00" }],
  checkout_note: "Bản xem thử: đơn chưa được gửi tới Hoa Nam.",
  pickup_points: [{
    id: "00000000-0000-4000-a000-000000000001",
    code: "DEV-PICKUP",
    name: "Cửa hàng Hoa Nam (mẫu)",
    // Địa chỉ mẫu để thử bản đồ, chưa phải cửa hàng thật.
    address: "Chợ Bến Thành, Thành phố Hồ Chí Minh (địa chỉ mẫu)",
    phone: null,
    open_days: "1111110",
    open_time: "08:00",
    close_time: "17:30",
    ready_after: "SAME_DAY_4H",
    maps_url: "https://www.google.com/maps/search/?api=1&query=Ch%E1%BB%A3%20B%E1%BA%BFn%20Th%C3%A0nh%2C%20Th%C3%A0nh%20ph%E1%BB%91%20H%E1%BB%93%20Ch%C3%AD%20Minh",
  }],
  privacy_version: "DEV-1",
  limits: { max_items: 50, max_quantity: 9999 },
});

export const createPublicApiAdapter = (
  settings: RuntimeSettings = runtimeSettings,
): PublicApiAdapter =>
  settings.useDevMock
    ? new DevMockPublicApiAdapter()
    : new HttpPublicApiAdapter(settings.apiBaseUrl);
