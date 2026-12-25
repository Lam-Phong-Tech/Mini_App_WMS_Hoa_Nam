import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { AutoCarousel, getLoopCopies, isNearSlide } from "@/components/auto-carousel";

const slides = (count: number) => Array.from({ length: count }, (_, index) => ({
  key: `s${index}`,
  label: `Máy ${index + 1}`,
  render: ({ near }: { near: boolean }) => createElement("p", null, near ? "gần" : "xa"),
}));
const render = (props: Partial<Parameters<typeof AutoCarousel>[0]> = {}, count = 5) =>
  renderToStaticMarkup(createElement(AutoCarousel, { label: "Sản phẩm bán chạy", slides: slides(count), ...props }));

describe("auto carousel", () => {
  it("treats the neighbours as near, also across the loop seam", () => {
    expect([0, 1, 2, 3, 4].filter((index) => isNearSlide(index, 0, 5))).toEqual([0, 1, 4]);
    expect([0, 1, 2, 3, 4].filter((index) => isNearSlide(index, 2, 5))).toEqual([1, 2, 3]);
  });

  it("draws every slide before Swiper is loaded, so nothing jumps when it arrives", () => {
    const html = render();
    expect(html.match(/class="swiper-slide"/g)).toHaveLength(5);
    expect(html).toContain('aria-roledescription="carousel"');
    expect(html).toContain('aria-label="2 / 5: Máy 2"');
    expect(html.match(/gần/g)).toHaveLength(3);
  });

  it("always offers a pause button when it can run by itself, and none when it cannot", () => {
    expect(render()).toContain("Tạm dừng tự chạy");
    expect(render()).toContain("carousel__progress");
    expect(render({ interval: 0 })).not.toContain("carousel__pause");
    expect(render({ interval: 0 })).not.toContain("carousel__progress");
  });

  it("shows no dots for a single slide and nothing for an empty list", () => {
    expect(render({}, 1)).not.toContain("carousel__dots");
    expect(render({}, 1)).toContain("is-single");
    expect(render({}, 0)).toBe("");
  });

  it("lays product rails out from the left edge", () => {
    expect(render({ align: "start" })).toContain("carousel carousel--rail");
    expect(render()).not.toContain("carousel--rail");
  });
});

describe("chạy vòng liền mạch", () => {
  it("đủ trang thì vẽ một lượt, thiếu trang thì vẽ thêm lượt nữa", () => {
    expect(getLoopCopies(6, 1.2, true)).toBe(1);
    expect(getLoopCopies(3, 1.2, true)).toBe(2);
    expect(getLoopCopies(8, 2.3, false)).toBe(1);
    expect(getLoopCopies(4, 2.3, false)).toBe(2);
    expect(getLoopCopies(3, 4.4, false)).toBe(4);
  });
});
