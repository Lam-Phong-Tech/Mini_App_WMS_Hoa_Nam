import { createRequire } from "node:module";

import postcss, { Plugin, Root } from "postcss";
import { compile } from "sass";
import { afterEach, describe, expect, it, vi } from "vitest";

const load = () => {
  vi.stubEnv("NODE_ENV", "production");
  const require = createRequire(import.meta.url);
  const file = require.resolve("../../postcss.config.js");
  delete require.cache[file];
  return (require(file) as { plugins: Plugin[] }).plugins.find((plugin) => plugin.postcssPlugin === "hn-drop-unused-classes");
};
const run = async (css: string, from: string) => (await postcss([load() as Plugin]).process(css, { from: `${process.cwd()}/${from}` })).css;

describe("release build: unused class rules", () => {
  afterEach(() => { vi.unstubAllEnvs(); });

  it("drops rules for classes no longer in the source and keeps the rest", async () => {
    const css = await run(".lop-da-bo-tu-lau { color: red } .stage-head, .lop-da-bo-tu-lau b { color: blue }", "src/css/order-preview.scss");
    expect(css).not.toContain("lop-da-bo-tu-lau");
    expect(css).toContain(".stage-head { color: blue }");
  });

  it("keeps classes built from a prefix, zmp-ui classes and names inside :not()", async () => {
    const source = ".support-row--orders { a: b } .zaui-snackbar { a: b } .stage-head:not(.lop-da-bo-tu-lau) { a: b }";
    expect(await run(source, "src/css/order-preview.scss")).toBe(source);
  });

  it("does not mistake an id prefix such as `order-${field}` for a class prefix", async () => {
    expect(await run(".order-lop-da-bo-tu-lau { a: b }", "src/css/order-preview.scss")).toBe("");
  });

  it("drops :is() and :has() only when every option inside is gone", async () => {
    expect(await run(".stage-head :is(.lop-da-bo-tu-lau, .lop-khac-cung-da-bo) { a: b }", "src/css/order-preview.scss")).toBe("");
    expect(await run(".stage-head:has(> .lop-da-bo-tu-lau) { a: b }", "src/css/order-preview.scss")).toBe("");
    const source = ".stage-head :is(.lop-da-bo-tu-lau, .stage-sheet) { a: b }";
    expect(await run(source, "src/css/order-preview.scss")).toBe(source);
  });

  // Dải "Đang mất mạng" từng mất sạch kiểu dáng: thanh menu đổi tên lớp trong JSX còn luật của dải vẫn đi theo tên cũ.
  it("finds no orphan rule in the app stylesheet: renaming a class in JSX means renaming its rules", async () => {
    const file = "src/css/order-preview.scss";
    const { css } = compile(`${process.cwd()}/${file}`);
    const selectors = (root: Root) => { const all: string[] = []; root.walkRules((rule) => { all.push(...rule.selectors); }); return all; };
    const kept = new Set(selectors(postcss.parse(await run(css, file))));
    expect(selectors(postcss.parse(css)).filter((selector) => !kept.has(selector))).toEqual([]);
  });

  it("never touches stylesheets outside src/css", async () => {
    const source = ".lop-da-bo-tu-lau { a: b }";
    expect(await run(source, "node_modules/zmp-ui/zaui.css")).toBe(source);
  });
});
