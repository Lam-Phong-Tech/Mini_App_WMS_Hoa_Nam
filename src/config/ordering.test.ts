import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { expectsOrdering, isOrderingLive, orderingBuildAllowed, rememberOrdering } from "@/config/ordering";
import { PublicConfigDto } from "@/types/public-api";

const config = (orders?: boolean) => ({ feature_flags: orders === undefined ? {} : { orders } }) as PublicConfigDto;

describe("ordering switches", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", { localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); } } });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("opens ordering only when the build and the public config both say so", () => {
    expect(orderingBuildAllowed("PRODUCTION", "true", undefined)).toBe(true);
    expect(orderingBuildAllowed("PRODUCTION", undefined, "true")).toBe(false);
    expect(isOrderingLive(config(true), true)).toBe(true);
    expect(isOrderingLive(config(), true)).toBe(false);
    expect(isOrderingLive(null, true)).toBe(false);
  });

  it("draws the shell from the last known answer while the config is on its way", () => {
    expect(expectsOrdering(false)).toBe(false);
    expect(expectsOrdering(true)).toBe(true);
    rememberOrdering(false);
    expect(expectsOrdering(true)).toBe(false);
    rememberOrdering(true);
    expect(expectsOrdering(true)).toBe(true);
  });

  it("falls back to the build when storage is blocked", () => {
    vi.stubGlobal("window", { get localStorage(): Storage { throw new Error("chặn"); } });
    rememberOrdering(false);
    expect(expectsOrdering(true)).toBe(true);
  });
});
