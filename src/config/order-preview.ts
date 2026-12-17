import { runtimeSettings } from "@/config/runtime";
import { orderPreviewAllowed } from "@/order-preview/order-model";

/** Explicit opt-in only. Never active in UAT/Production, including with the flag. */
export const isOrderPreviewEnabled = orderPreviewAllowed(runtimeSettings.environment, import.meta.env.VITE_ENABLE_ORDER_PREVIEW);
