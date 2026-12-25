import { describe, expect, it } from "vitest";

import { DOUBLE_TAP_MS, isStrayTap } from "./tap-guard";

const card = { name: "thẻ sản phẩm" };
const buy = { name: "nút Mua ngay của trang vừa mở" };
const at = (ms: number, target: unknown, x = 100, y = 600) => ({ at: ms, x, y, target });

describe("chạm đúp", () => {
  it("cú thứ hai trúng thứ vừa hiện ra dưới ngón tay thì bỏ qua", () => {
    expect(isStrayTap(at(0, card), at(200, buy))).toBe(true);
    expect(isStrayTap(at(0, card), at(420, buy, 108, 590))).toBe(true);
    // Trúng khoảng trống (nền tấm vừa mở) cũng vậy: tấm không tự đóng lại ngay.
    expect(isStrayTap(at(0, card), at(200, null))).toBe(true);
  });

  it("bấm liền tay cùng một nút vẫn ăn từng lần", () => {
    expect(isStrayTap(at(0, card), at(120, card))).toBe(false);
  });

  it("chờ một nhịp hoặc chạm chỗ khác là chủ ý của khách", () => {
    expect(isStrayTap(at(0, card), at(DOUBLE_TAP_MS, buy))).toBe(false);
    expect(isStrayTap(at(0, card), at(200, buy, 180, 600))).toBe(false);
    expect(isStrayTap(null, at(200, buy))).toBe(false);
  });

  it("nhãn và ô bên trong nhãn là một cú chạm", () => {
    expect(isStrayTap(at(0, card), at(2, buy))).toBe(false);
  });
});
