import { beforeEach, describe, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({ openOutApp: vi.fn(), openWebview: vi.fn() }));
const runtime = vi.hoisted(() => ({ loadNativeZaloSdk: vi.fn() }));
vi.mock("@/services/zalo-runtime", () => runtime);

import { getStoreMap, openInMapsApp } from "@/services/store-map";

describe("bản đồ cửa hàng", () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it("tìm đúng địa chỉ khi cửa hàng chưa đặt link", () => {
    const map = getStoreMap({ address: " 12 Lê Lợi, Quận 1 ", maps_url: null });
    expect(map?.openUrl).toBe("https://www.google.com/maps/search/?api=1&query=12%20L%C3%AA%20L%E1%BB%A3i%2C%20Qu%E1%BA%ADn%201");
    expect(map?.embedUrl).toContain("q=12%20L%C3%AA%20L%E1%BB%A3i%2C%20Qu%E1%BA%ADn%201");
    expect(map?.embedUrl).toContain("output=embed");
  });

  it("dùng link đặt sẵn để mở, và địa điểm trong link để vẽ", () => {
    const url = "https://www.google.com/maps/search/?api=1&query=10.77,106.69";
    expect(getStoreMap({ address: "Cửa hàng", maps_url: url })).toMatchObject({ openUrl: url, embedUrl: expect.stringContaining("q=10.77%2C106.69") });
    const short = "https://maps.app.goo.gl/abc";
    expect(getStoreMap({ address: "12 Lê Lợi", maps_url: short })).toMatchObject({ openUrl: short, embedUrl: expect.stringContaining("q=12%20") });
  });

  it("bỏ link không an toàn và không vẽ bản đồ khi chưa có địa chỉ", () => {
    expect(getStoreMap({ address: "12 Lê Lợi", maps_url: "javascript:alert(1)" })?.openUrl).toContain("https://www.google.com/maps/search/");
    expect(getStoreMap({ address: " ", maps_url: null })).toBeNull();
  });

  it("mở ứng dụng ngoài trong Zalo, chưa có quyền thì mở trong Zalo", async () => {
    runtime.loadNativeZaloSdk.mockResolvedValue(sdk);
    await openInMapsApp("https://maps.example");
    expect(sdk.openOutApp).toHaveBeenCalledWith({ url: "https://maps.example" });
    expect(sdk.openWebview).not.toHaveBeenCalled();
    sdk.openOutApp.mockRejectedValue(new Error("-203"));
    await openInMapsApp("https://maps.example");
    expect(sdk.openWebview).toHaveBeenCalledWith({ url: "https://maps.example" });
  });
});
