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

/** Khung Zalo quanh app, gửi một lần lúc mở. Thanh trạng thái "normal" tự chừa chỗ nên đầu trang không chui xuống dưới giờ và pin. */
const NATIVE_CHROME = {
  statusBarType: "normal",
  actionBar: { hide: true },
  hideIOSSafeAreaBottom: false,
  hideAndroidBottomNavigationBar: false,
} as const;
/** Lời gọi không trả lời sau chừng này thì coi như mất, để lời gọi sau không bị kẹt lại. */
const NATIVE_CALL_TIMEOUT_MS = 1200;
/** iPhone có lúc bỏ qua lời gọi đầu khi màn còn đang mở: nhắc lại vài nhịp, trùng màu thì không thấy gì đổi. */
const REPEAT_AFTER_MS = [400, 1500];

let wantedTone: HeaderTone | null = null;
let chromeSent = false;
let sending = false;
let sendAgain = false;
let repeatTimers: ReturnType<typeof setTimeout>[] = [];

/** Các lời gọi đi lần lượt, tông mới nhất luôn là lời gọi sau cùng: hai lời gọi song song có thể tới máy sai thứ tự. */
const sendTone = async (): Promise<void> => {
  if (sending) { sendAgain = true; return; }
  sending = true;
  do {
    sendAgain = false;
    const tone = wantedTone ?? "dark";
    try {
      const sdk = await loadNativeZaloSdk();
      if (sdk) {
        await Promise.race([
          sdk.configAppView({ ...(chromeSent ? {} : NATIVE_CHROME), ...NATIVE_HEADER_TONES[tone] }),
          new Promise((_, reject) => { setTimeout(() => reject(new Error("configAppView timeout")), NATIVE_CALL_TIMEOUT_MS); }),
        ]);
        chromeSent = true;
      }
    } catch {
      // Zalo bản cũ giữ màu mặc định trong app-config; các nhịp nhắc lại ở dưới sẽ thử lần nữa.
    }
  } while (sendAgain);
  sending = false;
};

const sendWithRepeats = (): void => {
  repeatTimers.forEach(clearTimeout);
  void sendTone();
  repeatTimers = REPEAT_AFTER_MS.map((delay) => setTimeout(() => void sendTone(), delay));
};

export const setNativeHeaderTone = (tone: HeaderTone): void => {
  if (tone === wantedTone || !isZaloNativeHost()) return;
  wantedTone = tone;
  sendWithRepeats();
};

/** Gọi một lần lúc mở app: dựng khung Zalo, và gửi lại màu mỗi khi khách quay lại app (Zalo có thể đã đặt màu khác). */
export const startNativeChrome = (): void => {
  if (!isZaloNativeHost()) return;
  sendWithRepeats();
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") sendWithRepeats(); });
  window.addEventListener("pageshow", (event) => { if (event.persisted) sendWithRepeats(); });
};
