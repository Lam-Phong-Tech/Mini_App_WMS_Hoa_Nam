import { toAllowedName } from "@/validation/text-input";
import { isZaloNativeHost, loadNativeZaloSdk } from "@/services/zalo-runtime";

/**
 * Zalo features that help a customer come back or order faster. Each one
 * asks Zalo for the customer's permission and resolves to null/false when
 * refused, unsupported or outside Zalo: the app always works without them.
 */

/** Display name from the Zalo profile, after the customer allows it. */
export const getZaloDisplayName = async (): Promise<string | null> => {
  try {
    const sdk = await loadNativeZaloSdk();
    if (!sdk) return null;
    const { userInfo } = await sdk.getUserInfo({ autoRequestPermission: true });
    const name = userInfo?.name?.trim();
    return toAllowedName(name);
  } catch {
    return null;
  }
};

/**
 * One-time phone token (valid 2 minutes, readable once). Only the backend can
 * exchange it for the number, with the app's secret key: see P8.
 */
export const getZaloPhoneToken = async (): Promise<string | null> => {
  try {
    const sdk = await loadNativeZaloSdk();
    if (!sdk) return null;
    const { token } = await sdk.getPhoneNumber();
    return token ?? null;
  } catch {
    return null;
  }
};

export type ScanResult = { kind: "code"; content: string } | { kind: "closed" } | { kind: "failed" };

/** Khách đã từ chối quyền camera, hoặc bản Zalo quá cũ: bấm lần nào cũng không mở được. */
const SCAN_BLOCKED_CODES = new Set([-201, -202, -1401, -1403, -1404, -2002]);
/** Zalo không có mã lỗi riêng cho việc khách tự đóng khung quét; không mở được thì lỗi về gần như ngay. */
const SCAN_FAILS_WITHIN_MS = 800;

/** Opens Zalo's camera scanner; tells a closed scanner (nothing to say) apart from one that never opened. */
export const scanZaloCode = async (): Promise<ScanResult> => {
  const startedAt = Date.now();
  try {
    const sdk = await loadNativeZaloSdk();
    if (!sdk) return { kind: "failed" };
    const { content } = await sdk.scanQRCode({});
    const code = content?.trim();
    return code ? { kind: "code", content: code } : { kind: "closed" };
  } catch (error) {
    const code = Number((error as { code?: unknown } | null)?.code);
    return { kind: SCAN_BLOCKED_CODES.has(code) || Date.now() - startedAt < SCAN_FAILS_WITHIN_MS ? "failed" : "closed" };
  }
};

/** "Quan tâm" the Hoa Nam Official Account, so order updates can reach Zalo. */
export const followZaloOa = async (oaId: string): Promise<boolean> => {
  try {
    const sdk = await loadNativeZaloSdk();
    if (!sdk) return false;
    await sdk.followOA({ id: oaId });
    return true;
  } catch {
    return false;
  }
};

/** Adds the mini app to the phone's home screen (Android; Zalo shows its own prompt). */
export const createZaloShortcut = async (): Promise<boolean> => {
  try {
    const sdk = await loadNativeZaloSdk();
    if (!sdk) return false;
    await sdk.createShortcut({ params: { utm_source: "shortcut" } });
    return true;
  } catch {
    return false;
  }
};

export const canUseZaloFeatures = isZaloNativeHost;
