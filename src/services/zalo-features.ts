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

/** Opens Zalo's camera scanner. Null when the customer closes it or outside Zalo. */
export const scanZaloCode = async (): Promise<string | null> => {
  try {
    const sdk = await loadNativeZaloSdk();
    if (!sdk) return null;
    const { content } = await sdk.scanQRCode({});
    return content?.trim() || null;
  } catch {
    return null;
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
