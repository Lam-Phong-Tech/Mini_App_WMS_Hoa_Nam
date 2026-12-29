import { describe, expect, it } from "vitest";

import { describeReorder } from "@/components/order-controls";

const say = (result: Partial<Parameters<typeof describeReorder>[1]>) => describeReorder("PV-000123", { added: 0, kept: 0, skipped: [], failed: 0, ...result });

describe("lời báo sau Mua lại", () => {
  it("mọi món vào giỏ thì không cần nói thêm", () => { expect(say({ added: 2 })).toBeNull(); });

  it("mất mạng không bị nói thành hết hàng", () => {
    expect(say({ failed: 2 })).toBe("Chưa tải được sản phẩm của đơn PV-000123. Vui lòng thử lại");
    expect(say({ added: 1, failed: 1 })).toContain("1 sản phẩm chưa tải được");
    expect(say({ added: 1, failed: 1 })).not.toContain("hết hàng");
  });

  it("nêu tên món không còn", () => {
    expect(say({ skipped: [{ label: "DCMY125" }] })).toBe("DCMY125 hiện hết hàng hoặc ngừng bán");
    expect(say({ added: 1, skipped: [{ label: "DCMY125" }] })).toBe("Đã thêm 1 sản phẩm vào giỏ. DCMY125 hiện hết hàng hoặc ngừng bán");
    expect(say({ skipped: [{ label: "A" }, { label: "B" }] })).toBe("Các sản phẩm trong đơn này hiện không còn nhận đặt hàng");
  });

  it("giỏ đủ 50 loại thì nói rõ, không bảo là hết hàng", () => {
    expect(say({ full: 3 })).toBe("Giỏ đã đủ 50 sản phẩm khác nhau nên chưa thêm được 3 sản phẩm");
    expect(say({ added: 40, full: 10 })).toBe("Đã thêm 40 sản phẩm vào giỏ. Giỏ đã đủ 50 sản phẩm khác nhau nên 10 sản phẩm chưa vào giỏ");
  });

  it("món đã có sẵn trong giỏ", () => { expect(say({ kept: 1 })).toBe("Các sản phẩm của đơn này đã có sẵn trong giỏ"); });
});
