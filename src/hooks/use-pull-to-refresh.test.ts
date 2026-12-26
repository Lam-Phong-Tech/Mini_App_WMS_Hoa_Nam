import { describe, expect, it } from "vitest";

import { getPullAxis, pullOffset, shouldRefreshFromPull } from "@/hooks/use-pull-to-refresh";

describe("kéo để tải lại", () => {
  it("chưa chốt hướng khi ngón tay mới nhúc nhích", () => {
    expect(getPullAxis(6, 8)).toBeNull();
  });

  it("vuốt ngang banner lệch xuống không phải là kéo", () => {
    expect(getPullAxis(-40, 12)).toBe("other");
    expect(getPullAxis(12, 14)).toBe("other");
  });

  it("chỉ kéo xuống rõ ràng mới tính, đẩy lên là cuộn trang", () => {
    expect(getPullAxis(3, 14)).toBe("pull");
    expect(getPullAxis(2, -30)).toBe("other");
  });

  it("dải chờ có giới hạn, thả đủ xa mới tải lại", () => {
    expect(pullOffset(-20)).toBe(0);
    expect(pullOffset(1000)).toBe(72);
    expect(shouldRefreshFromPull(100, 171, true)).toBe(false);
    expect(shouldRefreshFromPull(100, 172, true)).toBe(true);
    expect(shouldRefreshFromPull(100, 300, false)).toBe(false);
  });
});
