import { afterEach, describe, expect, it, vi } from "vitest";
import { startsOnStage } from "@/hooks/use-header-tone";
import { isReturningFromBack, markNavBack, takeSearchReplaced } from "./nav";
import { FAST_SCROLL_PX_PER_MS, REVEAL_MOTION } from "@/hooks/use-scroll-reveal";

describe("returning to a page the customer already saw", () => {
  it("is true right after a back navigation and expires shortly after", () => {
    vi.useFakeTimers();
    try {
      vi.advanceTimersByTime(5_000);
      expect(isReturningFromBack()).toBe(false);
      markNavBack();
      expect(isReturningFromBack()).toBe(true);
      vi.advanceTimersByTime(2_000);
      expect(isReturningFromBack()).toBe(false);
    } finally { vi.useRealTimers(); }
  });

  it("keeps the scroll reveal short and subtle", () => {
    // Hiện dần chỉ là điểm nhấn: không dài hơn nửa giây, không trượt quá 16px, lướt nhanh thì bỏ qua.
    expect(REVEAL_MOTION.duration).toBeLessThanOrEqual(0.5);
    expect(REVEAL_MOTION.offset).toBeLessThanOrEqual(16);
    expect(REVEAL_MOTION.staggerMax).toBeLessThanOrEqual(0.2);
    expect(FAST_SCROLL_PX_PER_MS).toBeGreaterThan(1);
  });
});

describe("khung hình đầu tiên của trang mới", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it("đầu trang tối ngay khi trang mở ra với khu ảnh tối, máy bảng chỉ có ở trang chủ", () => {
    vi.stubGlobal("window", { innerWidth: 384 });
    expect([startsOnStage("home"), startsOnStage("product-detail"), startsOnStage("cart")]).toEqual([true, true, false]);
    vi.stubGlobal("window", { innerWidth: 820 });
    expect([startsOnStage("home"), startsOnStage("product-detail")]).toEqual([true, false]);
  });

  it("đường dẫn chưa đổi do lọc hay gõ từ khóa thì trang được cuộn về đầu như thường", () => {
    expect(takeSearchReplaced()).toBe(false);
  });
});
