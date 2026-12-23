import { createElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import RequestReceiptsPage from "@/pages/request-receipts";

const { mockWorkflow, mockApp } = vi.hoisted(() => ({ mockWorkflow: vi.fn(), mockApp: vi.fn() }));
vi.mock("@/state/quote-workflow-context", () => ({ useQuoteWorkflow: mockWorkflow }));
vi.mock("@/state/app-context", () => ({ useAppContext: mockApp }));
vi.mock("@/components/app-shell", () => ({ AppShell: ({ title, titleId, children }: { title: string; titleId: string; children: ReactNode }) => createElement("main", null, createElement("h1", { id: titleId }, title), children) }));
vi.mock("zmp-ui", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/services/phone-dialer", () => ({ openDeviceDialer: vi.fn() }));

describe("sent request states", () => {
  beforeEach(() => {
    mockWorkflow.mockReturnValue({ receipts: [], removeReceipt: vi.fn() });
    mockApp.mockReturnValue({ config: { hotline: { display: "090 123 4567", tel: "090 123 4567" } } });
  });

  it("renders the zero-request state with the reference copy, paper plane and one selection action", () => {
    const html = renderToStaticMarkup(createElement(RequestReceiptsPage));
    expect(html).toContain('<h1 id="requests-screen-title">Yêu cầu đã gửi</h1>');
    expect(html).toContain('role="status">0 yêu cầu');
    expect(html).toContain("Chưa có yêu cầu để xem lại");
    expect(html).toContain("lucide-send");
    expect(html).toContain('href="tel:0901234567"');
    expect(html.match(/Chọn sản phẩm để gửi yêu cầu/g)).toHaveLength(1);
    expect(html).not.toContain("backend");
    expect(html).not.toContain("YÊU CẦU TƯ VẤN");
  });

  it("falls back to the deployment hotline when public config has no phone", () => {
    mockApp.mockReturnValue({ config: null });
    const html = renderToStaticMarkup(createElement(RequestReceiptsPage));
    expect(html).toContain('class="requests-screen__hotline" href="tel:0986366675"');
    expect(html).toContain("Gọi hotline 098 636 6675");
    expect(html).not.toContain("disabled");
  });

  it("shows received requests rather than the empty state when a receipt exists", () => {
    mockWorkflow.mockReturnValue({ receipts: [{ request_id: "REQ-TEST", products: [{ model: "DCZC02-26" }], items: [{ product_id: "test-product" }] }], removeReceipt: vi.fn() });
    const html = renderToStaticMarkup(createElement(RequestReceiptsPage));
    expect(html).toContain('role="status">1 yêu cầu');
    expect(html).toContain("REQ-TEST");
    expect(html).toContain("DCZC02-26");
    expect(html).toContain("Xóa khỏi màn hình");
    expect(html).not.toContain("Chưa có yêu cầu để xem lại");
    expect(html.match(/Chọn sản phẩm để gửi yêu cầu/g)).toHaveLength(1);
  });
});
