import { describe, expect, it } from "vitest";

import { refreshResults, type ProductResultsState } from "@/hooks/use-product-results";
import type { ProductCardDto } from "@/types/public-api";

const card = (id: string, name = id): ProductCardDto => ({
  product_id: id, slug: id, name, primary_code: id.toUpperCase(), brand: { code: "HN", display_name: "Hoa Nam" }, domain: "POWER_TOOLS",
  category: { code: "PT_DRILL", display_name: "Máy khoan", domain: "POWER_TOOLS", path: [], sort_order: 0 }, availability: "IN_STOCK", updated_at: "2026-12-01T00:00:00Z",
});
const range = (from: number, to: number) => Array.from({ length: to - from }, (_, index) => card(`p${from + index}`));
const shown = (loaded: ProductCardDto[], rendered: number): ProductResultsState => ({
  kind: "success-data", products: loaded.slice(0, rendered), loadedProducts: loaded, loadedCount: loaded.length, renderedCount: rendered,
  totalCount: 120, nextCursor: "trang-3", hasMore: true, failure: null,
});

describe("làm mới danh sách đang xem", () => {
  it("giữ phần khách đã tải thêm, số thẻ đang hiện và chỗ tải tiếp", () => {
    const fresh = [card("p0", "Tên mới"), ...range(1, 50)];
    const next = refreshResults(shown(range(0, 100), 84), fresh, { next_cursor: "trang-2", has_more: true, total: 121 });
    expect(next.loadedCount).toBe(100);
    expect(next.renderedCount).toBe(84);
    expect(next.nextCursor).toBe("trang-3");
    expect(next.totalCount).toBe(121);
    expect(next.products[0].name).toBe("Tên mới");
  });

  it("mới xem trang đầu thì thay hẳn bằng dữ liệu mới", () => {
    const next = refreshResults(shown(range(0, 50), 24), range(10, 60), { next_cursor: "trang-2b", has_more: true, total: 120 });
    expect(next.loadedProducts[0].product_id).toBe("p10");
    expect(next.nextCursor).toBe("trang-2b");
    expect(next.renderedCount).toBe(24);
  });

  it("danh mục vừa hết hàng thì nói là trống, không giữ thẻ cũ", () => {
    expect(refreshResults(shown(range(0, 100), 84), [], { next_cursor: null, has_more: false, total: 0 }).kind).toBe("success-empty");
  });
});
