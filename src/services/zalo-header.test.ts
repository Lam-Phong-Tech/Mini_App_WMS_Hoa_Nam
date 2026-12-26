import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const configAppView = vi.fn<(params: Record<string, unknown>) => Promise<void>>();
vi.mock("zmp-sdk", () => ({ configAppView }));

type Runtime = typeof import("@/services/zalo-runtime");
const listeners = new Map<string, () => void>();
let runtime: Runtime;
const colors = () => configAppView.mock.calls.map(([params]) => params.headerColor);

describe("màu thanh trạng thái trong Zalo", () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.resetModules();
    configAppView.mockReset().mockResolvedValue(undefined);
    listeners.clear();
    vi.stubGlobal("window", { ZJSBridge: { callCustomAction: vi.fn() }, addEventListener: vi.fn() });
    vi.stubGlobal("document", { visibilityState: "visible", addEventListener: (name: string, run: () => void) => listeners.set(name, run) });
    runtime = await import("@/services/zalo-runtime");
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("nhắc lại sau lần gọi đầu, vì iPhone có lúc bỏ qua lời gọi khi màn còn đang mở", async () => {
    runtime.startNativeChrome();
    await vi.advanceTimersByTimeAsync(2000);
    expect(colors()).toEqual(["#062C3D", "#062C3D", "#062C3D"]);
    expect(configAppView.mock.calls[0][0]).toMatchObject({ statusBarType: "normal", actionBar: { hide: true } });
    expect(configAppView.mock.calls[1][0]).not.toHaveProperty("actionBar");
  });

  it("đổi tông trong lúc lời gọi trước chưa xong: tông mới nhất là lời gọi sau cùng", async () => {
    configAppView.mockImplementationOnce(() => new Promise((resolve) => { setTimeout(resolve, 300); }));
    runtime.setNativeHeaderTone("dark");
    await vi.advanceTimersByTimeAsync(50);
    runtime.setNativeHeaderTone("light");
    await vi.advanceTimersByTimeAsync(3000);
    expect(colors()[0]).toBe("#062C3D");
    expect(colors().slice(1).every((color) => color === "#FFFFFF")).toBe(true);
  });

  it("lời gọi lỗi hoặc không bao giờ trả lời thì lần sau vẫn gửi đủ", async () => {
    configAppView.mockRejectedValueOnce(new Error("busy")).mockImplementationOnce(() => new Promise(() => undefined));
    runtime.startNativeChrome();
    await vi.advanceTimersByTimeAsync(5000);
    expect(configAppView.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(configAppView.mock.calls[2][0]).toMatchObject({ headerColor: "#062C3D", actionBar: { hide: true } });
  });

  it("quay lại app thì gửi lại màu đang dùng", async () => {
    runtime.startNativeChrome();
    runtime.setNativeHeaderTone("light");
    await vi.advanceTimersByTimeAsync(3000);
    configAppView.mockClear();
    listeners.get("visibilitychange")?.();
    await vi.advanceTimersByTimeAsync(10);
    expect(colors()).toEqual(["#FFFFFF"]);
  });
});
