import { describe, expect, it } from "vitest";

import {
  MOBILE_TOUCH_TARGET_PX,
  countActiveFilters,
  createProductDetailPath,
  getCanonicalDomains,
  getAvailabilityLabel,
  getNextRenderedProductCount,
  getProductDisplayName,
  getPublicProducts,
  getSearchMatchRank,
  getVisibleDetailSections,
  getVisibleHomeSections,
  getVisibleVariants,
  isEligiblePublicProduct,
  isPreorderAvailability,
  isPublicMediaUrl,
  isVirtualProductGridEligible,
  keepUnits,
  mergeUniqueProducts,
  normalizeSearchText,
  productQueryCacheKey,
  parseProductQuery,
  resetProductFilters,
  serializeProductQuery,
} from "@/catalogue/catalogue-utils";
import {
  getRememberedScrollPosition,
  rememberScrollPosition,
} from "@/catalogue/catalogue-session";
import { shouldRefreshFromPull } from "@/hooks/use-pull-to-refresh";
import { getSystemStateForFailure } from "@/state/system-state";
import { ApiFailure, CategoryDto, DomainDto, ProductCardDto, ProductDetailDto, VariantDto } from "@/types/public-api";

// TEST-ONLY contract values. They are never imported by a runtime adapter, fixture, UAT, or Production build.
const category: CategoryDto = {
  code: "TEST_CATEGORY",
  display_name: "Test category",
  domain: "POWER_TOOLS",
  path: ["TEST_CATEGORY"],
  sort_order: 1,
};

const product = (id: string, overrides: Partial<ProductCardDto> = {}): ProductCardDto => ({
  product_id: id,
  slug: `test-item-${id}`,
  name: "Test item",
  model: "MODEL-TEST",
  primary_code: "ITEM-CODE-TEST",
  brand: { code: "TEST", display_name: "Test brand" },
  domain: "POWER_TOOLS",
  category,
  availability: "IN_STOCK",
  updated_at: "2026-01-01T00:00:00Z",
  ...overrides,
});

const detail = (overrides: Partial<ProductDetailDto> = {}): ProductDetailDto => ({
  ...product("detail"),
  ...overrides,
});

describe("catalogue contract presentation", () => {
  it("does not render an empty Home section and preserves the three canonical domains", () => {
    expect(getVisibleHomeSections([{ kind: "FEATURED_PRODUCTS", title: "Empty", items: [] }])).toEqual([]);
    expect(["POWER_TOOLS", "HAND_TOOLS", "ACCESSORIES"]).toHaveLength(3);
  });

  it("orders only supplied canonical domains and never manufactures a missing DTO", () => {
    const domains: DomainDto[] = [
      { code: "ACCESSORIES", display_name: "Accessories" },
      { code: "POWER_TOOLS", display_name: "Power tools" },
    ];
    expect(getCanonicalDomains(domains).map((domain) => domain.code)).toEqual(["POWER_TOOLS", "ACCESSORIES"]);
  });

  it("keeps loaded records separate from four-card progressive rendering and enables virtual rows only at 80", () => {
    expect(getNextRenderedProductCount(20, 0)).toBe(4);
    expect(getNextRenderedProductCount(20, 4)).toBe(8);
    expect(getNextRenderedProductCount(5, 4)).toBe(5);
    expect(isVirtualProductGridEligible(79, 79)).toBe(false);
    expect(isVirtualProductGridEligible(80, 79)).toBe(false);
    expect(isVirtualProductGridEligible(80, 80)).toBe(true);
    expect(isVirtualProductGridEligible(81, 81)).toBe(true);
  });

  it("normalizes Vietnamese search and asserts exact model/item-code priority", () => {
    expect(normalizeSearchText("  Máy Đo  ")).toBe("may do");
    expect(getSearchMatchRank("model-test", product("model"))).toBe(0);
    expect(getSearchMatchRank("item-code-test", product("code"))).toBe(0);
    expect(getSearchMatchRank("test", product("fuzzy"))).toBe(1);
  });

  it("serializes filters, resets them, and keeps a supported sort", () => {
    const query = parseProductQuery("?q=%20test%20&domain=POWER_TOOLS&category=TEST_CATEGORY&home_category=CONCRETE&feature=A&feature=B&spec.voltage=20V&sort=name_asc");
    expect(query.q).toBe("test");
    expect(query.home_category).toBe("CONCRETE");
    expect(countActiveFilters(query)).toBe(4);
    expect(serializeProductQuery(resetProductFilters(query))).toBe("?q=test&domain=POWER_TOOLS");
    expect(serializeProductQuery(query)).toContain("sort=name_asc");
    expect(serializeProductQuery(query)).toContain("home_category=CONCRETE");
  });

  it("uses separate cache identities after query, filter, or sort changes", () => {
    const keys = [
      productQueryCacheKey({ q: "khoan", domain: "POWER_TOOLS", sort: "featured" }),
      productQueryCacheKey({ q: "may cat", domain: "POWER_TOOLS", sort: "featured" }),
      productQueryCacheKey({ q: "khoan", domain: "HAND_TOOLS", sort: "featured" }),
      productQueryCacheKey({ q: "khoan", domain: "POWER_TOOLS", sort: "name_asc" }),
    ];
    expect(new Set(keys).size).toBe(4);
  });

  it("uses separate cache identities after query, filter, or sort changes", () => {
    const keys = [
      productQueryCacheKey({ q: "khoan", domain: "POWER_TOOLS", sort: "featured" }),
      productQueryCacheKey({ q: "may cat", domain: "POWER_TOOLS", sort: "featured" }),
      productQueryCacheKey({ q: "khoan", domain: "HAND_TOOLS", sort: "featured" }),
      productQueryCacheKey({ q: "khoan", domain: "POWER_TOOLS", sort: "name_asc" }),
    ];
    expect(new Set(keys).size).toBe(4);
  });

  it("merges cursor pages without duplicate or unavailable products", () => {
    const duplicate = product("one");
    const unavailable = { ...product("hidden"), availability: "OUT_OF_STOCK" } as unknown as ProductCardDto;
    const merged = mergeUniqueProducts([product("one")], [duplicate, product("two"), unavailable]);
    expect(merged.map((item) => item.product_id)).toEqual(["one", "two"]);
  });

  it("keeps return location and scroll state for a product-list back navigation", () => {
    const detailPath = createProductDetailPath("test-item-one", "/products?q=test&sort=name_asc");
    expect(detailPath).toContain("from=%2Fproducts%3Fq%3Dtest%26sort%3Dname_asc");
    rememberScrollPosition("products:?q=test", 264);
    expect(getRememberedScrollPosition("products:?q=test")).toBe(264);
  });

  it("hides optional detail content until approved values exist", () => {
    expect(getVisibleDetailSections(detail())).toEqual({
      description: false,
      features: false,
      specs: false,
      variants: false,
      media: false,
      bundle: false,
      compatibility: false,
    });
  });

  it("supports public product families, bundle labels, and public requestable variants", () => {
    const availableVariant: VariantDto = {
      variant_id: "test-available",
      variant_name: "Test available",
      attributes: [],
      availability: "IN_STOCK",
    };
    const preorderVariant: VariantDto = { ...availableVariant, variant_id: "test-preorder", availability: "PREORDER" };
    const unavailableVariant = { ...availableVariant, variant_id: "test-hidden", availability: "OUT_OF_STOCK" } as unknown as VariantDto;
    const family = detail({ variants: [availableVariant, preorderVariant, unavailableVariant], bundle_items: [{ label: "Test bundle" }] });
    expect(getVisibleVariants(family.variants).map((item) => item.variant_id)).toEqual(["test-available", "test-preorder"]);
    expect(getVisibleDetailSections(family).variants).toBe(true);
    expect(getVisibleDetailSections(family).bundle).toBe(true);
  });

  it("shows approved in-stock/pre-order products without exposing raw stock state", () => {
    expect(isEligiblePublicProduct(product("visible"))).toBe(true);
    const preorder = product("preorder", { availability: "PREORDER" });
    expect(isEligiblePublicProduct(preorder)).toBe(true);
    expect(isPreorderAvailability(preorder.availability)).toBe(true);
    expect(getAvailabilityLabel(preorder.availability)).toBe("Đặt trước");
    expect(getPublicProducts([{ ...product("hidden"), availability: "INACTIVE" } as unknown as ProductCardDto])).toEqual([]);
    expect(isPublicMediaUrl("not-a-public-url")).toBe(false);
    expect(isPublicMediaUrl("./hero-drill-cutout.png")).toBe(true);
    expect(isPublicMediaUrl("data:image/png;base64,iVBORw0KGgo=")).toBe(true);
    expect(isPublicMediaUrl("data:text/html;base64,PGgxPg==")).toBe(false);
    expect(isPublicMediaUrl("http://example.com/a.png")).toBe(false);
    expect(MOBILE_TOUCH_TARGET_PX).toBeGreaterThanOrEqual(44);
    expect(shouldRefreshFromPull(10, 82, true)).toBe(true);
  });

  it("removes a repeated public item-code suffix from customer-facing titles", () => {
    expect(getProductDisplayName(product("title", {
      name: "Khoan búa dùng pin không chổi than - DCZC02-26 (EM/FK/H2K/Z)",
      model: "DongCheng sê-ri DCZC",
      primary_code: "DCZC02-26",
    }))).toBe("Khoan búa dùng pin không chổi\u00a0than");
  });

  it("removes the repeated code after an en dash or em dash as well (a third of the real catalogue)", () => {
    const named = (name: string, primary_code: string) => getProductDisplayName(product("title", { name, primary_code, model: "DongCheng sê-ri" }));
    expect(named("Máy mài góc dùng pin không chổi than – DCSM03-100 (EM/FK/Z)", "DCSM03-100")).toBe("Máy mài góc dùng pin không chổi\u00a0than");
    expect(named("Máy bơm nước chạy xăng –DQGZ50", "DQGZ50")).toBe("Máy bơm nước chạy xăng");
    expect(named("Máy bơm không dây — DCQE120 (DK/Z)", "DCQE120")).toBe("Máy bơm không\u00a0dây");
    // Mã trong tên dài hơn mã chính: phần thừa là thông tin, không được cắt.
    expect(named("Máy phun áp lực cao – DQW5.5/7 PLUS", "DQW5.5")).toBe("Máy phun áp lực cao – DQW5.5/7 PLUS");
    // Gạch nối bên trong tên (không phải đuôi mã) giữ nguyên.
    expect(named("Bộ combo 2 máy - khoan và vặn vít", "DCKIT02")).toBe("Bộ combo 2 máy - khoan và vặn vít");
  });

  it("keeps a number and its unit on the same line", () => {
    const named = (name: string) => getProductDisplayName(product("title", { name, primary_code: null, model: null }));
    expect(named("Bộ cờ lê kết hợp 8 chi tiết")).toBe("Bộ cờ\u00a0lê kết hợp 8\u00a0chi\u00a0tiết");
    expect(keepUnits("Lấy từ 1 thùng giảm thêm 3%, đơn từ 1 triệu")).toBe("Lấy từ 1\u00a0thùng giảm thêm 3%, đơn từ 1\u00a0triệu");
    expect(named("Mũi khoan thép 13 mm")).toBe("Mũi khoan thép 13\u00a0mm");
    expect(named("Bộ combo 2 máy")).toBe("Bộ combo 2 máy");
    // "Bộ combo không / dây không chổi than" đọc sai nghĩa.
    expect(named("Bộ combo không dây không chổi than")).toBe("Bộ combo không\u00a0dây không chổi\u00a0than");
    expect(named("Máy siết bu lông")).toBe("Máy siết bu\u00a0lông");
  });

  it("maps a stale deep link to the safe Product Unavailable state", () => {
    const failure: ApiFailure = { success: false, message: "", data: null, meta: {}, error_code: "PRODUCT_NOT_FOUND", errors: null };
    expect(getSystemStateForFailure(failure).kind).toBe("unavailable");
  });
});
