import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import postcss from "postcss";
import { describe, expect, it } from "vitest";
import { filterLocations, locationKind } from "@/components/location-picker";
import { formatTimeRange } from "@/order/order-history";

const style = readFileSync(new URL("./order-preview.scss", import.meta.url), "utf8");
const sectionStart = style.indexOf("Rà lỗi nhỏ (26): rà");
const section = style.slice(sectionStart);
const require = createRequire(import.meta.url);

describe("Rà lỗi nhỏ (26)", () => {
  it("keeps the section at the end of order-preview.scss", () => {
    expect(section.length).toBeGreaterThan(2000);
    expect(sectionStart).toBeGreaterThan(style.indexOf("Rà bản chưa đặt hàng (25)"));
  });

  it("lets sheets and dialogs cover the header (no lingering stacking context on <main>)", () => {
    expect(section).toMatch(/\.hn-content--fade\s*\{\s*animation-fill-mode:\s*backwards;\s*\}/);
  });

  it("positions toasts from the measured bottom bars and no longer special-cases the cart", () => {
    expect(section).toContain("bottom: var(--hn-toast-bottom");
    expect(style).not.toContain("body:not(:has(.order-sticky-bar)) .zaui-snackbar");
  });

  it("uses one brand navy for every primary surface", () => {
    expect(section).toMatch(/--hn-primary:\s*#0b4f6e/);
  });

  it("only applies :hover styles on devices that can hover", async () => {
    const config = require("../../postcss.config.js") as { plugins: postcss.AcceptedPlugin[] };
    const plugin = config.plugins.at(-1)!;
    const run = async (css: string) => (await postcss([plugin]).process(css, { from: undefined })).css.replace(/\s+/g, "");
    expect(await run(".a:hover { color: red }")).toBe("@media(hover:hover){.a:hover{color:red}}");
    expect(await run(".a:hover, .a:active { color: red }")).toBe(".a:active{color:red}@media(hover:hover){.a:hover{color:red}}");
    expect(await run("@media (hover: hover) { .a:hover { color: red } }")).toBe("@media(hover:hover){.a:hover{color:red}}");
    expect(await run(".a:focus { color: red }")).toBe(".a:focus{color:red}");
  });
});

describe("small copy helpers of this round", () => {
  it("writes a time slot one way", () => {
    expect(formatTimeRange("08:00 - 12:00")).toBe("08:00–12:00");
    expect(formatTimeRange("13:00-17:00")).toBe("13:00–17:00");
    expect(formatTimeRange("Buổi sáng")).toBe("Buổi sáng");
    expect(formatTimeRange(null)).toBe("");
  });

  it("labels a location with its kind instead of repeating the full name", () => {
    expect(locationKind("Thành phố Hà Nội")).toBe("Thành phố");
    expect(locationKind("Phường Ba Đình")).toBe("Phường");
    expect(locationKind("Hà Nội")).toBe("");
    expect(filterLocations([{ code: "01", name: "Thành phố Hà Nội" }], "ha noi")).toHaveLength(1);
  });
});
