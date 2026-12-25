import { beforeEach, describe, expect, it, vi } from "vitest";

const { loadSdk } = vi.hoisted(() => ({ loadSdk: vi.fn() }));
vi.mock("@/services/zalo-runtime", () => ({ loadNativeZaloSdk: loadSdk, isZaloNativeHost: () => true }));

import { scanZaloCode } from "@/services/zalo-features";

const withScanner = (scanQRCode: () => Promise<{ content?: string }>) => loadSdk.mockResolvedValue({ scanQRCode });

describe("quét mã", () => {
  beforeEach(() => { loadSdk.mockReset(); });

  it("trả về mã đã quét", async () => {
    withScanner(async () => ({ content: " DCPL2045 " }));
    expect(await scanZaloCode()).toEqual({ kind: "code", content: "DCPL2045" });
  });

  it("khách tự đóng khung quét thì im lặng, không báo lỗi", async () => {
    withScanner(async () => ({ content: "" }));
    expect(await scanZaloCode()).toEqual({ kind: "closed" });
    vi.useFakeTimers();
    withScanner(() => new Promise((_, reject) => { setTimeout(() => reject({ code: -2000 }), 3_000); }));
    const result = scanZaloCode();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(await result).toEqual({ kind: "closed" });
    vi.useRealTimers();
  });

  it("chưa cho quyền camera, Zalo quá cũ hoặc không mở được thì phải báo cho khách", async () => {
    for (const code of [-201, -1401, -1404]) {
      withScanner(() => Promise.reject({ code }));
      expect(await scanZaloCode(), String(code)).toEqual({ kind: "failed" });
    }
    withScanner(() => Promise.reject(new Error("lỗi lạ, về ngay lập tức")));
    expect(await scanZaloCode()).toEqual({ kind: "failed" });
    loadSdk.mockResolvedValue(null);
    expect(await scanZaloCode()).toEqual({ kind: "failed" });
  });
});
