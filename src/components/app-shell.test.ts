import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const shell = readFileSync(new URL("./app-shell.tsx", import.meta.url), "utf8");

describe("app shell logo", () => {
  it("draws the brand as inline vector so it needs no image request in Zalo Device mode", () => {
    expect(shell).toContain('<BrandLogo className="hn-wordmark__lockup" decorative />');
    expect(shell).toContain('aria-label="Hoa Nam, về Trang chủ"');
    expect(shell).not.toContain("hoa-nam-logo.png");
  });
});
