import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync(new URL("../pages/help.tsx", import.meta.url), "utf8");
const faq = readFileSync(new URL("../components/faq-list.tsx", import.meta.url), "utf8");
const style = readFileSync(new URL("./uat-dev8-tc-ui11.scss", import.meta.url), "utf8");

describe("UAT_Dev_v8 TC_UI_11 Help and FAQ", () => {
  it("uses the approved Home return, help steps, FAQ accordion, and support card", () => {
    expect(page).toContain('useBack(ordering ? "/contact" : "/home")');
    expect(page).toContain('Ba bước gửi yêu cầu tư vấn');
    expect(page).toContain('<FaqList');
    expect(faq).toContain('details key={title}');
    expect(page).toContain('Bạn cần hỗ trợ thêm?');
    expect(page).toContain('navigate("/selection", { animate: false })');
  });

  it("keeps FAQ states as separate rounded panels with the reference colors", () => {
    expect(style).toMatch(/\.faq-list\s*\{[\s\S]*?display: grid;[\s\S]*?gap: 12px;/);
    expect(style).toMatch(/\.faq-list details\s*\{[\s\S]*?border-radius: 16px;/);
    expect(style).toMatch(/\.help-steps span\s*\{[\s\S]*?background: var\(--hn-surface\);/);
    expect(style).toMatch(/\.help-support__select\s*\{[\s\S]*?background: var\(--hn-gradient-primary\);/);
  });
});
