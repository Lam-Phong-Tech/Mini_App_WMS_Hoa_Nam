import { createRequire } from "node:module";

import postcss, { Plugin } from "postcss";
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
    const source = ".support-tile--orders { a: b } .zaui-snackbar { a: b } .stage-head:not(.lop-da-bo-tu-lau) { a: b }";
    expect(await run(source, "src/css/order-preview.scss")).toBe(source);
  });

  it("never touches stylesheets outside src/css", async () => {
    const source = ".lop-da-bo-tu-lau { a: b }";
    expect(await run(source, "node_modules/zmp-ui/zaui.css")).toBe(source);
  });
});
