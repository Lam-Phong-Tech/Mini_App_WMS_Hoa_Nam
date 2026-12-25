import { describe, expect, it } from "vitest";

import { getHomeCategoryCollection, getHomeCategoryTitle, HOME_CONCRETE_MODEL_CODES } from "@/catalogue/home-category-collection";
import { ProductCardDto } from "@/types/public-api";

const product = (primary_code: string): ProductCardDto => ({
  product_id: primary_code,
  slug: primary_code.toLowerCase(),
  name: `Búa phá dỡ điện – ${primary_code}`,
  primary_code,
  brand: { code: "HN", display_name: "Hoa Nam" },
  domain: "POWER_TOOLS",
  category: { code: "PT_CONCRETE", display_name: "Dụng cụ bê tông & xây nề", domain: "POWER_TOOLS", path: [], sort_order: 0 },
  availability: "IN_STOCK",
  updated_at: "2026-09-28T00:00:00Z",
});

describe("approved Home category collections", () => {
  it("keeps the six concrete models in the approved order", () => {
    const source = [product("OTHER"), ...[...HOME_CONCRETE_MODEL_CODES].reverse().map(product)];
    expect(getHomeCategoryCollection(source, { home_category: "CONCRETE" }).map((item) => item.primary_code))
      .toEqual(HOME_CONCRETE_MODEL_CODES);
    expect(getHomeCategoryTitle({ home_category: "CONCRETE" })).toBe("Bê tông và xây dựng");
  });

  it("does not constrain ordinary product-list routes", () => {
    const source = [product("OTHER")];
    expect(getHomeCategoryCollection(source, { category: "PT_CONCRETE" })).toBe(source);
    expect(getHomeCategoryTitle({ category: "PT_CONCRETE" })).toBeNull();
  });
});

describe("bộ máy bê tông khi danh mục không có mã đã duyệt", () => {
  it("hiện cả danh mục, khách không gặp màn trống", () => {
    const source = [product("DCZC02-26"), product("DZC05-26B")];
    expect(getHomeCategoryCollection(source, { home_category: "CONCRETE" })).toBe(source);
  });
});
