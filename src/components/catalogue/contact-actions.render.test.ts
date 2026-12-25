import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ContactActions } from "@/components/catalogue/contact-actions";
import { mapBackendConfig } from "@/services/backend-public-mappers";

vi.mock("zmp-ui", () => ({ useSnackbar: () => ({ openSnackbar: vi.fn() }) }));
vi.mock("@/services/phone-dialer", () => ({ openDeviceDialer: vi.fn() }));

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("call and chat buttons of the product detail bar", () => {
  it("always offers a working hotline and Zalo button, using the confirmed deployment contacts when the public config has none", () => {
    const html = renderToStaticMarkup(createElement(ContactActions, { config: null, compact: true, showUnavailable: true }));
    expect(html).toContain('href="tel:0986366675"');
    expect(html).toContain('aria-label="Gọi 098 636 6675"');
    expect(html).toContain('aria-label="Chat Zalo với Hoa Nam"');
    expect(html).not.toContain("disabled");
    expect(html).not.toContain("chưa sẵn sàng");
  });

  it("shows the number and the Zalo label outside the compact bar", () => {
    const html = renderToStaticMarkup(createElement(ContactActions, { config: null }));
    expect(html).toContain("098 636 6675");
    expect(html).toContain("Chat Zalo");
  });

  it("prefers the hotline and Zalo OA link of the public configuration", () => {
    const config = mapBackendConfig({ zalo_oa: { id: "5678", chat_url: "https://zalo.me/5678" }, hotline: { display: "1800 0000", tel: "18000000" } });
    const html = renderToStaticMarkup(createElement(ContactActions, { config, compact: true }));
    expect(html).toContain('href="tel:18000000"');
    expect(html).toContain('href="https://zalo.me/5678"');
    expect(html).not.toContain("0986366675");
  });
});

describe("catalogue-only build (ordering off)", () => {
  it("gives the closed order pages the same exits as the closed cart", () => {
    const closed = read("../ordering-unavailable.tsx");
    ["../../pages/orders.tsx", "../../pages/order.tsx"].forEach((page) => expect(read(page)).toContain("<OrderingUnavailable route={route}"));
    expect(closed).toContain('useBack("/home")');
    expect(closed).toContain("Gửi yêu cầu tư vấn</button>");
    expect(closed).toContain("Xem sản phẩm");
  });

  it("lets the comparison notice close by itself", () => {
    const shell = read("../app-shell.tsx");
    // Nay là thông báo ngắn chung của app: tự đóng theo thời lượng, đứng trên thanh đáy đang hiện.
    const notice = shell.slice(shell.indexOf("if (!compareNotice) return;"), shell.indexOf("[announcesCompare, compareNotice"));
    expect(notice).toContain("dismissNotice();");
    expect(notice).toContain("openSnackbar({");
    expect(notice).toMatch(/duration: long \? 6000 : 3500/);
  });

  it("does not talk about shopping or show internal wording when ordering is off", () => {
    expect(read("../../pages/quote-request.tsx")).toContain('{ordering ? "Tiếp tục mua sắm" : "Xem thêm sản phẩm"}');
    const selection = read("../../pages/product-selection.tsx");
    expect(selection).toContain("usesHomeFallback && visibleProducts.length");
    expect(selection).not.toContain("Catalogue công khai");
  });
});
