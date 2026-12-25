import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Trình duyệt giả: một chồng lịch sử và các sự kiện popstate, keydown. */
const createBrowser = (first: unknown = { idx: 3 }) => {
  const stack: unknown[] = [first];
  let index = 0;
  const listeners = new Map<string, Set<(event: unknown) => void>>();
  const emit = (type: string, event: unknown = {}) => listeners.get(type)?.forEach((listener) => listener(event));
  return {
    window: {
      history: {
        get state() { return stack[index]; },
        pushState: (state: unknown) => { stack.splice(index + 1); stack.push(state); index += 1; },
        // Trình duyệt lùi xong mới báo, không báo ngay trong lời gọi.
        back: () => { setTimeout(() => { index = Math.max(0, index - 1); emit("popstate"); }, 5); },
      },
      setTimeout: (...args: Parameters<typeof setTimeout>) => setTimeout(...args),
      clearTimeout: (timer: Parameters<typeof clearTimeout>[0]) => clearTimeout(timer),
      addEventListener: (type: string, listener: (event: unknown) => void) => { listeners.set(type, (listeners.get(type) ?? new Set()).add(listener)); },
      removeEventListener: (type: string, listener: (event: unknown) => void) => { listeners.get(type)?.delete(listener); },
    },
    /** Khách bấm nút Back của máy. */
    pressBack: () => { index -= 1; emit("popstate"); },
    pressKey: (key: string) => emit("keydown", { key }),
    get depth() { return index; },
  };
};

const load = async (browser: ReturnType<typeof createBrowser>) => {
  vi.resetModules();
  vi.stubGlobal("window", browser.window);
  return import("@/motion/back-guard");
};

describe("nút Back của máy khi đang mở tấm", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("đóng tấm và vẫn ở nguyên trang", async () => {
    const browser = createBrowser();
    const { addLayer } = await load(browser);
    const close = vi.fn();
    const remove = addLayer(close);
    expect(browser.depth).toBe(1);
    browser.pressBack();
    remove();
    vi.runAllTimers();
    expect(close).toHaveBeenCalledTimes(1);
    expect(browser.depth).toBe(0);
  });

  it("đóng bằng nút thì gỡ bước thừa, lần Back sau về đúng trang trước", async () => {
    const browser = createBrowser();
    const { addLayer } = await load(browser);
    const close = vi.fn();
    addLayer(close)();
    vi.runAllTimers();
    expect(browser.depth).toBe(0);
    expect(close).not.toHaveBeenCalled();
  });

  it("hai tấm chồng nhau: mỗi lần Back đóng một tấm trên cùng", async () => {
    const browser = createBrowser();
    const { addLayer } = await load(browser);
    const lower = vi.fn();
    const upper = vi.fn();
    addLayer(lower);
    addLayer(upper);
    browser.pressBack();
    expect(upper).toHaveBeenCalledTimes(1);
    expect(lower).not.toHaveBeenCalled();
    browser.pressBack();
    expect(lower).toHaveBeenCalledTimes(1);
    expect(browser.depth).toBe(0);
  });

  it("đang gửi dữ liệu thì chưa đóng, và lần Back sau vẫn bị chặn", async () => {
    const browser = createBrowser();
    const { addLayer } = await load(browser);
    let busy = true;
    const close = vi.fn(() => (busy ? false : undefined));
    addLayer(close);
    browser.pressBack();
    expect(browser.depth).toBe(1);
    busy = false;
    browser.pressBack();
    expect(close).toHaveBeenCalledTimes(2);
    expect(browser.depth).toBe(0);
  });

  it("mở trang mới từ trong tấm thì trang mới thay chỗ bước thừa; thay trang thì gỡ bước thừa trước", async () => {
    const browser = createBrowser();
    const { addLayer, runNavigation } = await load(browser);
    const remove = addLayer(vi.fn());
    const push = vi.fn();
    runNavigation("push", push);
    expect(push).toHaveBeenCalledWith(true);
    remove();
    vi.runAllTimers();

    const second = createBrowser();
    const guard = await load(second);
    guard.addLayer(vi.fn());
    const replace = vi.fn(() => expect(second.depth).toBe(0));
    guard.runNavigation("replace", replace);
    expect(replace).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(replace).toHaveBeenCalledWith(false);
  });

  it("phím Esc đóng tấm trên cùng; bản xem thử (router trong bộ nhớ) không đụng tới lịch sử", async () => {
    const browser = createBrowser(null);
    const { addLayer } = await load(browser);
    const close = vi.fn();
    addLayer(close);
    expect(browser.depth).toBe(0);
    browser.pressKey("Enter");
    expect(close).not.toHaveBeenCalled();
    browser.pressKey("Escape");
    expect(close).toHaveBeenCalledTimes(1);
  });
});
