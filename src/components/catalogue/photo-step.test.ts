import { describe, expect, it } from "vitest";

import { getPhotoStep } from "@/components/catalogue/product-gallery";

describe("vuốt đổi ảnh sản phẩm", () => {
  it("chỉ vuốt ngang rõ ràng mới đổi ảnh; cuộn trang hơi chéo thì không", () => {
    expect([getPhotoStep(-60, 10), getPhotoStep(60, -10)]).toEqual([1, -1]);
    expect([getPhotoStep(-50, -300), getPhotoStep(45, 40), getPhotoStep(30, 0), getPhotoStep(0, 0)]).toEqual([0, 0, 0, 0]);
  });
});
