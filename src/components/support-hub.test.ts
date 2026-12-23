import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { SupportHub } from "@/components/support-hub";
import { mapBackendConfig } from "@/services/backend-public-mappers";

vi.mock("@/motion/nav", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/services/phone-dialer", () => ({ openDeviceDialer: vi.fn() }));

const layout = readFileSync(new URL("./layout.tsx", import.meta.url), "utf8");
const contact = readFileSync(new URL("../pages/foundation-screen.tsx", import.meta.url), "utf8");

describe("support entry after the floating button was removed", () => {
  it("no longer mounts the floating support button in the app", () => {
    expect(layout).not.toContain("<FloatingSupportWidget");
    expect(layout).not.toContain('from "@/components/floating-support-widget"');
  });

  it("offers the three floating-support channels on the support tab, in the locked order, with the deployment fallbacks", () => {
    const html = renderToStaticMarkup(createElement(SupportHub, { config: null }));
    const order = ["Chat Zalo", "Gọi hotline", "Gửi yêu cầu tư vấn"].map((title) => html.indexOf(title));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html).toContain("098 636 6675");
    expect(html).toContain("Đơn hàng của tôi");
    expect(html).toContain("Hướng dẫn &amp; câu hỏi thường gặp");
    expect(html).toContain("Yêu cầu đã gửi");
    expect(html).not.toContain("Giờ hỗ trợ");
  });

  it("shows the public configuration hotline and support hours when the API supplies them", () => {
    const config = mapBackendConfig({ zalo_oa: { id: "5678", chat_url: "https://zalo.me/5678" }, hotline: { display: "1800 0000", tel: "18000000" } });
    const html = renderToStaticMarkup(createElement(SupportHub, { config: { ...config, support_hours: { intervals: [{ days: ["MON", "TUE", "WED", "THU", "FRI"], opens_at: "08:00", closes_at: "17:30" }] } } as typeof config }));
    expect(html).toContain("1800 0000");
    expect(html).not.toContain("098 636 6675");
    expect(html).toContain("Giờ hỗ trợ");
    expect(html).toContain("Thứ Hai – Thứ Sáu");
  });

  it("keeps the same channels on the contact page of the catalogue-only app", () => {
    expect(contact).toContain("getSupportHotline(config)");
    expect(contact).toContain('find((action) => action.id === "zalo")');
    expect(contact).toContain("<h2>Chat Zalo</h2>");
    expect(contact).toContain('navigate("/quote?source=contact", { animate: false })');
  });
});
