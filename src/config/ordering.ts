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
