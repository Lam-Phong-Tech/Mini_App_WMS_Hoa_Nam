import { runtimeSettings } from "@/config/runtime";
import { PublicConfigDto } from "@/types/public-api";

/**
 * Build switch for the ordering UI (cart, checkout, order receipts).
 * - `VITE_ENABLE_ORDERS=true`: real ordering against P1/P2 in any environment.
 * - `VITE_ENABLE_ORDER_PREVIEW=true`: legacy DEV demo switch, DEV only.
 */
export const orderingBuildAllowed = (
  environment: string,
  ordersFlag: unknown,
  previewFlag: unknown,
): boolean => ordersFlag === "true" || (environment === "DEV" && previewFlag === "true");

export const isOrderingBuildEnabled = orderingBuildAllowed(
  runtimeSettings.environment,
  import.meta.env.VITE_ENABLE_ORDERS,
  import.meta.env.VITE_ENABLE_ORDER_PREVIEW,
);

/**
 * Runtime kill switch: even in an ordering build, customers can only order
 * while the public config explicitly reports `feature_flags.orders = true`.
 * Missing config (offline, loading, older backend) means "off".
 */
export const isOrderingLive = (config: PublicConfigDto | null | undefined, buildEnabled = isOrderingBuildEnabled): boolean =>
  buildEnabled && config?.feature_flags?.orders === true;

const ORDERING_HINT_KEY = "hn-ordering-live-v1";

/** Nhớ lần trước máy chủ bật hay tắt đặt hàng, chỉ để vẽ khung app. */
export const rememberOrdering = (live: boolean): void => {
  try { window.localStorage.setItem(ORDERING_HINT_KEY, live ? "1" : "0"); } catch { /* không nhớ được thì lần sau theo bản build */ }
};

/**
 * Cấu hình chưa về thì thanh menu vẽ theo lần trước (chưa biết thì theo bản build), để khách không thấy
 * ba tab đổi thành bốn tab mỗi lần mở app. Không mở khóa đặt hàng: việc đó vẫn chờ `isOrderingLive`.
 */
export const expectsOrdering = (buildEnabled = isOrderingBuildEnabled): boolean => {
  if (!buildEnabled) return false;
  try { return window.localStorage.getItem(ORDERING_HINT_KEY) !== "0"; } catch { return true; }
};
