import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loadPatiently, PartBoundary, preloadParts } from "./lazy-part";
import { runRetry } from "@/hooks/use-retry-feedback";
import { recallPlace, rememberPlace } from "@/motion/rail-memory";

const listeners = new Map<string, Set<() => void>>();
const fire = (type: string) => [...(listeners.get(type) ?? [])].forEach((listener) => listener());

beforeEach(() => {
  vi.useFakeTimers();
  listeners.clear();
  vi.stubGlobal("window", {
    setTimeout: (run: () => void, ms: number) => setTimeout(run, ms), clearTimeout: (id: number) => clearTimeout(id),
    addEventListener: (type: string, run: () => void) => { listeners.set(type, (listeners.get(type) ?? new Set()).add(run)); },
    removeEventListener: (type: string, run: () => void) => { listeners.get(type)?.delete(run); },
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("gói mã tải hỏng", () => {
  it("tự tải lại một lần trước khi báo khách", async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error("rớt")).mockResolvedValue("ok");
    const result = loadPatiently(load);
    await vi.advanceTimersByTimeAsync(1000);
    await expect(result).resolves.toBe("ok");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("hỏng cả hai lần thì mới báo lỗi", async () => {
    const result = loadPatiently(vi.fn().mockRejectedValue(new Error("rớt")));
    const seen = expect(result).rejects.toThrow("rớt");
    await vi.advanceTimersByTimeAsync(1000);
    await seen;
  });

  it("nạp sẵn hỏng thì nạp lại đúng gói đó ngay khi có mạng", async () => {
    const good = vi.fn().mockResolvedValue(1);
    const bad = vi.fn().mockRejectedValueOnce(new Error("rớt")).mockResolvedValue(2);
    preloadParts([good, bad]);
    await vi.advanceTimersByTimeAsync(10);
    fire("online");
    await vi.advanceTimersByTimeAsync(10);
    expect([good.mock.calls.length, bad.mock.calls.length]).toEqual([1, 2]);
  });

  it("phần hỏng thành lời báo, không gỡ cả app", () => {
    expect(PartBoundary.getDerivedStateFromError()).toEqual({ failed: true });
  });
});

describe("nút Thử lại", () => {
  it("chờ có kết quả thật, nhưng luôn thấy app đang làm việc", async () => {
    let done = false;
    void runRetry(() => new Promise<void>((resolve) => { setTimeout(resolve, 3000); }), 900).then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(1000);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(2100);
    expect(done).toBe(true);
  });
  it("việc thử lại ném lỗi cũng không treo nút", async () => {
    const result = runRetry(() => { throw new Error("x"); }, 10);
    await vi.advanceTimersByTimeAsync(20);
    await expect(result).resolves.toBeUndefined();
  });
});

describe("chỗ đang vuốt trong hàng ngang", () => {
  it("nhớ theo từng lượt mở màn và không phình mãi", () => {
    rememberPlace("/home#a|Bán chạy", 3);
    expect(recallPlace("/home#a|Bán chạy")).toBe(3);
    expect(recallPlace("/home#b|Bán chạy")).toBeUndefined();
    for (let index = 0; index < 200; index += 1) rememberPlace(`k${index}`, index);
    expect(recallPlace("/home#a|Bán chạy")).toBeUndefined();
    expect(recallPlace("k199")).toBe(199);
  });
});
