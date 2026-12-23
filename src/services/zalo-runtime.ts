/**
 * The Zalo SDK starts its native login bootstrap as soon as its module is
 * evaluated. Browser previews do not have the bridge, so a static import
 * produces an unhandled `login` rejection even when no native feature is
 * used. Keep the bridge check and the lazy import in one place.
 */
export const isZaloNativeHost = (): boolean => {
  if (typeof window === "undefined") return false;
  const bridge = (window as Window & {
    ZJSBridge?: { callCustomAction?: unknown };
  }).ZJSBridge;
  return typeof bridge?.callCustomAction === "function";
};

export const loadNativeZaloSdk = async (): Promise<typeof import("zmp-sdk") | null> => (
  isZaloNativeHost() ? import("zmp-sdk") : null
);

export type HeaderTone = "light" | "dark";

/** Màu thanh trạng thái theo từng kiểu đầu trang; khớp với nền đầu trang trong order-preview.scss. */
export const NATIVE_HEADER_TONES: Record<HeaderTone, { headerColor: string; headerTextColor: "white" | "black" }> = {
  light: { headerColor: "#FFFFFF", headerTextColor: "black" },
  dark: { headerColor: "#062C3D", headerTextColor: "white" },
};

// Chưa biết máy đang ở tông nào (app-config mở bằng nền tối) nên lần gọi đầu luôn được gửi đi.
let currentTone: HeaderTone | null = null;
export const setNativeHeaderTone = (tone: HeaderTone): void => {
  if (tone === currentTone || !isZaloNativeHost()) return;
  currentTone = tone;
  void loadNativeZaloSdk().then((sdk) => sdk?.configAppView(NATIVE_HEADER_TONES[tone])).catch(() => {
    // Zalo bản cũ giữ màu mặc định trong app-config; nội dung trang không bị ảnh hưởng.
  });
};
