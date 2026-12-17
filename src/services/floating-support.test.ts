import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFloatingSupportActions } from "@/services/floating-support-config";
import { executeSupportAction } from "@/services/floating-support-actions";
import { mapBackendConfig } from "@/services/backend-public-mappers";

const { openChat, openWebview, dialer } = vi.hoisted(() => ({ openChat: vi.fn(), openWebview: vi.fn(), dialer: vi.fn() }));
vi.mock("zmp-sdk", () => ({ openChat, openWebview }));
vi.mock("@/services/phone-dialer", () => ({ openDeviceDialer: dialer }));

describe("floating support fixed business actions", () => {
  it("uses the cart only when the caller explicitly enables order preview", () => {
    const action = getFloatingSupportActions(null, true).find((item) => item.id === "request");
    expect(action?.target).toEqual({ kind: "request", route: "/cart" });
    expect(action?.label).toBe("Đặt hàng bản dev");
  });
  const open = vi.fn();
  const navigate = vi.fn();
  beforeEach(() => { vi.resetAllMocks(); vi.stubGlobal("window", { open }); vi.stubGlobal("navigator", { userAgent: "Android" }); });
  afterEach(() => vi.unstubAllGlobals());

  it("keeps the locked top-to-bottom order and only user-supplied contact fallbacks", () => {
    const actions = getFloatingSupportActions(null);
    expect(actions.map((action) => action.id)).toEqual(["zalo", "hotline", "request"]);
    expect(actions[0].target).toEqual({ kind: "zalo", url: "https://zalo.me/0983154255", oaId: null });
    expect(actions[1].target).toEqual({ kind: "hotline", phone: "0986366675", href: "tel:0986366675" });
  });

  it("maps and uses public API configuration without hardcoding a native OA ID", () => {
    const config = mapBackendConfig({ fanpage: { id: "1234", url: "https://www.facebook.com/1234" }, zalo_oa: { id: "5678", chat_url: "https://zalo.me/5678" }, hotline: { display: "1800 0000", tel: "18000000" } });
    const actions = getFloatingSupportActions(config);
    expect(actions.map((action) => action.id)).toEqual(["zalo", "hotline", "request"]);
    expect(actions[0].target).toEqual({ kind: "zalo", url: "https://zalo.me/5678", oaId: "5678" });
    expect(actions[1].subtitle).toBe("1800 0000");
    expect(JSON.stringify(actions)).not.toMatch(/facebook|fanpage/i);
  });

  it("opens the existing request form and native dialer, never submits or creates a new flow", async () => {
    await executeSupportAction({ kind: "request", route: "/quote?source=contact" }, navigate);
    expect(navigate).toHaveBeenCalledWith("/quote?source=contact");
    await executeSupportAction({ kind: "hotline", phone: "0986366675", href: "tel:0986366675" }, navigate);
    expect(dialer).toHaveBeenCalledWith("0986366675", "tel:0986366675");
    expect(open).not.toHaveBeenCalled();
  });

  it("does not treat a phone-based Zalo URL as a native OA ID", async () => {
    await executeSupportAction({ kind: "zalo", url: "https://zalo.me/0983154255", oaId: null }, navigate);
    expect(openChat).not.toHaveBeenCalled();
    expect(open).toHaveBeenCalledWith("https://zalo.me/0983154255", "_blank", "noopener,noreferrer");
  });

  it("prefers native OA chat and falls back to the configured URL on bridge failure", async () => {
    vi.stubGlobal("window", { open, ZJSBridge: { callCustomAction: vi.fn() } });
    openChat.mockResolvedValueOnce(undefined);
    await executeSupportAction({ kind: "zalo", url: "https://zalo.me/5678", oaId: "5678" }, navigate);
    expect(openChat).toHaveBeenCalledWith({ type: "oa", id: "5678" });
    expect(open).not.toHaveBeenCalled();
    openChat.mockRejectedValueOnce(new Error("unavailable"));
    await executeSupportAction({ kind: "zalo", url: "https://zalo.me/5678", oaId: "5678" }, navigate);
    expect(openWebview).toHaveBeenCalledWith({ url: "https://zalo.me/5678" });
  });

  it("does not restore the removed Facebook button when the API supplies a Fanpage", () => {
    const config = mapBackendConfig({ fanpage: { url: "https://web.facebook.com/DongChengSencanPage?_rdc=1&_rdr&typeInapp=1" } });
    expect(getFloatingSupportActions(config).map((action) => action.id)).toEqual(["zalo", "hotline", "request"]);
    expect(JSON.stringify(getFloatingSupportActions(config))).not.toMatch(/facebook|fanpage/i);
  });

});
