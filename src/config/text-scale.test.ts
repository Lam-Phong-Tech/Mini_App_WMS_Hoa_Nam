import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { isTightRoom, readTextScale } from "./text-scale";

describe("text scale of the phone", () => {
  it("reads how much Android enlarges text while em stays still", () => {
    // Máy thật, chữ 115%: khung 1em vẫn 100px, dòng chữ cao 115px.
    expect(readTextScale(100, 115)).toEqual({ text: 1.15, em: 1.15 });
    expect(readTextScale(100, 100)).toEqual({ text: 1, em: 1 });
  });

  it("does not enlarge twice where em already follows the text", () => {
    expect(readTextScale(130, 130)).toEqual({ text: 1.3, em: 1 });
  });

  it("falls back to 1 when nothing could be measured", () => {
    expect(readTextScale(0, 0)).toEqual({ text: 1, em: 1 });
    expect(readTextScale(0, 115).em).toBe(1);
  });

  it("knows when the screen is too narrow for the enlarged text", () => {
    expect(isTightRoom(384, 1.15)).toBe(false);
    expect(isTightRoom(384, 2)).toBe(true);
    expect(isTightRoom(320, 1)).toBe(false);
  });
});

describe("lengths that must grow with the text", () => {
  const css = readFileSync(new URL("../css/order-preview.scss", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

  it("never uses a bare em length, which Android keeps still", () => {
    const bare = [...css.matchAll(/([-\w]+)\s*:\s*([^;{}]*?(?<![\w.#-])[-+]?(?:\d*\.)?\d+em\b[^;{}]*)/g)]
      .filter(([, property]) => !["letter-spacing", "font-size", "text-underline-offset"].includes(property))
      .map(([, property, value]) => `${property}: ${value.trim()}`);
    expect(bare).toEqual([]);
    expect([...css.matchAll(/@container[^{]*\dem\b[^{]*/g)].map(([rule]) => rule)).toEqual([]);
  });
});
