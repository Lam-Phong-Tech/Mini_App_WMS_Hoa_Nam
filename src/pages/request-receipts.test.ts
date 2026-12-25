import { createElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import RequestReceiptsPage from "@/pages/request-receipts";

const { mockWorkflow, mockApp } = vi.hoisted(() => ({ mockWorkflow: vi.fn(), mockApp: vi.fn() }));
vi.mock("@/state/quote-workflow-context", () => ({ useQuoteWorkflow: mockWorkflow }));
vi.mock("@/state/app-context", () => ({ useAppContext: mockApp }));
vi.mock("@/components/app-shell", () => ({ AppShell: ({ title, titleId, children }: { title: string; titleId: string; children: ReactNode }) => createElement("main", null, createElement("h1", { id: titleId }, title), children) }));
vi.mock("zmp-ui", () => ({ useNavigate: () => vi.fn(), useSnackbar: () => ({ openSnackbar: vi.fn() }) }));
vi.mock("@/services/phone-dialer", () => ({ openDeviceDialer: vi.fn() }));

describe("sent request states", () => {
  beforeEach(() => {
    mockWorkflow.mockReturnValue({ receipts: [], removeReceipt: vi.fn() });
    mockApp.mockReturnValue({ config: { hotline: { display: "090 123 4567", tel: "090 123 4567" } } });
  });

  it("renders the zero-request state with the reference copy, paper plane and one selection action", () => {
    const html = renderToStaticMarkup(createElement(RequestReceiptsPage));
    expect(html).toContain('<h1 id="requests-screen-title">Yêu cầu đã gửi</h1>');
    expect(html).toContain("Chưa có yêu\u00a0cầu để xem\u00a0lại");
    expect(html).toContain("lucide-send");
    expect(html).toContain('href="tel:0901234567"');
    expect(html.match(/Chọn sản phẩm/g)).toHaveLength(1);
    expect(html).not.toContain("backend");
    expect(html).not.toContain("YÊU CẦU TƯ VẤN");
  });

  it("falls back to the deployment hotline when public config has no phone", () => {
    mockApp.mockReturnValue({ config: null });
    const html = renderToStaticMarkup(createElement(RequestReceiptsPage));
    expect(html).toContain('class="hn-empty__link" href="tel:0986366675"');
    expect(html).toContain("Gọi hotline 098 636 6675");
    expect(html).not.toContain("disabled");
  });

  it("shows received requests rather than the empty state when a receipt exists", () => {
    mockWorkflow.mockReturnValue({ receipts: [{ request_id: "REQ-TEST", products: [{ name: "Máy khoan búa", model: "DCZC02-26" }], items: [{ product_id: "test-product" }] }], removeReceipt: vi.fn() });
    const html = renderToStaticMarkup(createElement(RequestReceiptsPage));
    expect(html).toContain("REQ-TEST");
    // Khách nhận ra yêu cầu nhờ tên sản phẩm; mã yêu cầu có nút sao chép riêng.
    expect(html).toContain("<b>Máy khoan búa</b>");
    expect(html).toContain("Xóa khỏi danh sách");
    expect(html).toContain("Sao chép");
    expect(html).not.toContain("Chưa có yêu\u00a0cầu để xem\u00a0lại");
    expect(html.match(/Gửi yêu cầu khác/g)).toHaveLength(1);
  });
});
