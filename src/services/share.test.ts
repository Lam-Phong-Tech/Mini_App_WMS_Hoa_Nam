import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { openShareSheet } = vi.hoisted(() => ({ openShareSheet: vi.fn() }));
const { loadNativeZaloSdk } = vi.hoisted(() => ({ loadNativeZaloSdk: vi.fn() }));
vi.mock("@/services/zalo-runtime", () => ({ loadNativeZaloSdk }));

import { buildProductDeepLink, copyText, getShareDescription, shareProduct } from "@/services/share";

describe("product share/deep link", () => {
  beforeEach(() => {
    openShareSheet.mockReset();
    openShareSheet.mockResolvedValue(undefined);
    loadNativeZaloSdk.mockResolvedValue({ openShareSheet });
  });

  it("builds a slug link and preserves the selected variant", () => {
    expect(buildProductDeepLink("may-khoan/20v", "solo-1", "https://mini.example")).toBe(
      "https://mini.example/products/may-khoan%2F20v?variant_id=solo-1",
    );
  });

  it("shares only the public product link through Zalo SDK", async () => {
    const result = await shareProduct({ slug: "may-khoan", name: "Máy khoan", variantId: "kit-1" });
    expect(result).toBe("shared");
    expect(openShareSheet).toHaveBeenCalledWith({
      type: "link",
      data: { link: expect.stringContaining("/products/may-khoan?variant_id=kit-1"), chatOnly: false },
    });
    expect(getShareDescription({ slug: "may-khoan", name: "Máy khoan", model: "M20" })).toBe("Máy khoan · M20");
  });
});

describe("nút sao chép", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it("chỉ báo đã chép khi máy chép được thật", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    expect(await copyText("PV-000001")).toBe(true);
    expect(writeText).toHaveBeenCalledWith("PV-000001");
  });

  it("trình duyệt trong Zalo chặn thì thử cách cũ, vẫn không được thì trả về false", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("bị chặn")) } });
    const field = { style: {}, select: vi.fn(), remove: vi.fn() } as Record<string, unknown>;
    const execCommand = vi.fn().mockReturnValueOnce(true).mockReturnValueOnce(false);
    vi.stubGlobal("document", { createElement: () => field, body: { append: vi.fn() }, execCommand });
    expect(await copyText("PV-000001")).toBe(true);
    expect(field.value).toBe("PV-000001");
    expect(await copyText("PV-000001")).toBe(false);
    expect(field.remove).toHaveBeenCalledTimes(2);
  });
});
