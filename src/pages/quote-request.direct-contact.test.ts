import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const shell = readFileSync(new URL("../components/app-shell.tsx", import.meta.url), "utf8");
const contact = readFileSync(new URL("./foundation-screen.tsx", import.meta.url), "utf8");
const selection = readFileSync(new URL("./product-selection.tsx", import.meta.url), "utf8");
const quote = readFileSync(new URL("./quote-request.tsx", import.meta.url), "utf8");

describe("direct contact quote routing exceptions", () => {
  it("opens the contact CTA and header plane directly on the quote form", () => {
    expect(shell).toContain('navigate("/quote?source=contact", { animate: false })');
    expect(contact).toContain('navigate("/quote?source=contact", { animate: false })');
  });

  it("starts a direct contact request with no residual product selection", () => {
    expect(quote).toContain('get("source") === "contact"');
    expect(quote).toContain("const quoteItems = isDirectContactQuote ? [] : selectedItems;");
    expect(quote).toContain("if (isDirectContactQuote) setSelectedItems([]);");
  });

  it("continues from product selection to the form and returns to review", () => {
    expect(selection).toContain('navigate("/quote", { animate: false })');
    expect(quote).toContain('onClick={() => navigate("/selection", { animate: false })}');
  });
});
