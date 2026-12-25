import { isZaloNativeHost, loadNativeZaloSdk } from "@/services/zalo-runtime";

import { openDeviceDialer } from "@/services/phone-dialer";
import { SupportActionTarget } from "@/services/floating-support-config";

const hasNativeBridge = isZaloNativeHost;
const openUrl = (url: string) => window.open(url, "_blank", "noopener,noreferrer");

/** Temporary pre-permission behavior: open the configured link in Zalo's
 * browser sheet. Once openOutApp is approved, this function can be switched
 * back to the native external-app path. */
export const openExternal = async (url: string) => {
  if (!hasNativeBridge()) { openUrl(url); return; }
  const sdk = await loadNativeZaloSdk();
  if (sdk) await sdk.openWebview({ url });
  else openUrl(url);
};

/** No automatic message/call/submission: only open the appropriate existing
 * native screen. The customer still decides whether to send or call. */
export const executeSupportAction = async (target: SupportActionTarget, navigate: (route: string) => void): Promise<void> => {
  if (target.kind === "request") { navigate(target.route); return; }
  if (target.kind === "hotline") { openDeviceDialer(target.phone, target.href); return; }
  if (target.kind === "zalo") {
    if (hasNativeBridge() && target.oaId) {
      try { const sdk = await loadNativeZaloSdk(); if (sdk) { await sdk.openChat({ type: "oa", id: target.oaId }); return; } } catch { /* Fall back to the configured public OA URL. */ }
    }
    if (target.url) { await openExternal(target.url); return; }
    throw new Error("Zalo OA chưa có URL dự phòng");
  }
};
