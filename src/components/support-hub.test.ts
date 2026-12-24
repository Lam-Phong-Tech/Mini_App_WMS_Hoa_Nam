import { existsSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { SupportBody, SupportHead } from "@/components/support-hub";
import { mapBackendConfig } from "@/services/backend-public-mappers";

vi.mock("@/motion/nav", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/services/phone-dialer", () => ({ openDeviceDialer: vi.fn() }));

const layout = readFileSync(new URL("./layout.tsx", import.meta.url), "utf8");
const contact = readFileSync(new URL("../pages/foundation-screen.tsx", import.meta.url), "utf8");
const app = readFileSync(new URL("../app.ts", import.meta.url), "utf8");
const orderCss = readFileSync(new URL("../css/order-preview.scss", import.meta.url), "utf8");

describe("support entry after the floating button was removed", () => {
  it("no longer ships the floating support button or its styles", () => {
    expect(layout).not.toContain("FloatingSupportWidget");
    expect(existsSync(new URL("./floating-support-widget.tsx", import.meta.url))).toBe(false);
    expect(app).not.toContain("floating-support.scss");
    expect(orderCss).not.toMatch(/\.floating-support/);
  });

  it("keeps the centred-brand header rules from the removed stylesheet ahead of every other order-preview rule", () => {
    const header = orderCss.indexOf(".hn-theme .hn-header.hn-header--centered-brand {");
    expect(header).toBeGreaterThan(-1);
    expect(header).toBeLessThan(orderCss.indexOf(".order-preview-banner {"));
    expect(orderCss).toContain("grid-template-columns: 48px minmax(0, 1fr) 48px;");
    expect(orderCss).toContain('[data-host="zalo"] .hn-theme .hn-header.hn-header--centered-brand {');
  });

  const render = (config: Parameters<typeof SupportHead>[0]["config"], now?: Date) =>
    renderToStaticMarkup(createElement("div", null, createElement(SupportHead, { config, now }), createElement(SupportBody, { config, now })));

  it("offers the three support channels on the support tab, in the locked order, with the deployment fallbacks", () => {
    const html = render(null);
    const order = ["Chat Zalo<", "Gọi hotline<", "Gửi yêu cầu<"].map((title) => html.indexOf(title));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html).toContain("098 636 6675");
    expect(html).toContain("Đơn hàng của tôi");
    expect(html).toContain("Hướng dẫn đặt hàng");
    expect(html).toContain("Yêu cầu đã gửi");
    expect(html).not.toContain("Giờ hỗ trợ");
    expect(html).not.toContain("Ngoài giờ");
  });

  it("shows the public hotline and hours, and swaps the main action outside working hours", () => {
    const base = mapBackendConfig({ zalo_oa: { id: "5678", chat_url: "https://zalo.me/5678" }, hotline: { display: "1800 0000", tel: "18000000" } });
    const config = { ...base, support_hours: { intervals: [{ days: ["MON", "TUE", "WED", "THU", "FRI"], opens_at: "08:00", closes_at: "17:30" }] } } as typeof base;
    const working = render(config, new Date("2026-12-23T03:00:00Z"));
    expect(working).toContain("1800 0000");
    expect(working).not.toContain("098 636 6675");
    expect(working).toContain("Giờ hỗ trợ");
    expect(working).toContain("Thứ Tư, hôm nay");
    expect(working).toContain("08:00 – 17:30");
    expect(working).toContain("Đang làm việc, còn hơn 7 giờ");
    expect(working).toContain("Đang làm việc, đến 17:30");
    expect(working).toContain("support-head__main--zalo");
    const evening = render(config, new Date("2026-12-23T13:15:00Z"));
    expect(evening).toContain("Ngoài giờ, mở lại 08:00 Thứ Năm");
    expect(evening).toContain("support-head__main--request");
    expect(evening).toContain("support-head__side--zalo");
    // Lịch bảy ngày: hôm nay được chọn sẵn, ngày nghỉ được nói bằng chữ chứ không chỉ bằng màu.
    expect(working.match(/aria-pressed="true"/g)?.length).toBe(1);
    expect(working).toContain("Chủ Nhật 27/12: nghỉ");
  });

  it("keeps the same channels on the contact page of the catalogue-only app", () => {
    expect(contact).toContain("getSupportHotline(config)");
    expect(contact).toContain('find((action) => action.id === "zalo")');
    expect(contact).toContain("<h2>Chat Zalo</h2>");
    expect(contact).toContain('navigate("/quote?source=contact", { animate: false })');
  });
});
