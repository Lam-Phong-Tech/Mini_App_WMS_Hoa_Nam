import { describe, expect, it } from "vitest";

import { getProductTraits, splitHighlights } from "./product-highlights";

describe("ý chính của mô tả", () => {
  it("bỏ số thứ tự, viết hoa đầu ý, bỏ dấu chấm cuối", () => {
    expect(splitHighlights("1. Động cơ không chổi than\n2. chắn điều chỉnh nhanh\n- tay cầm PP+TPR 2 màu.")).toEqual([
      "Động cơ không chổi than", "Chắn điều chỉnh nhanh", "Tay cầm PP+TPR 2 màu",
    ]);
  });

  it("không cắt nhầm con số đứng đầu ý", () => {
    expect(splitHighlights("1.5kW mạnh mẽ\n3 chế độ khoan")).toEqual(["1.5kW mạnh mẽ", "3 chế độ khoan"]);
    expect(splitHighlights("đinh, vít, v.v.")).toEqual(["Đinh, vít, v.v."]);
    expect(splitHighlights(null)).toEqual([]);
  });

  it("nhãn nhóm hàng và danh mục không phải đặc điểm", () => {
    const category = { code: "HT_CUT", display_name: "Dụng cụ cắt", domain: "HAND_TOOLS" as const, path: [], sort_order: 0 };
    const features = ["Dụng cụ cầm tay", "Dụng cụ cắt", "Không chổi than", "Không chổi than"].map((label, index) => ({ code: String(index), label }));
    expect(getProductTraits({ category, features })).toEqual(["Không chổi than"]);
    expect(getProductTraits({ category, features: features.slice(0, 2) })).toEqual([]);
  });
});
