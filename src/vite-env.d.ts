/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_PUBLIC_API_BASE_URL?: string;
  readonly VITE_APP_VERSION?: string;
  readonly VITE_APP_ENV?: "DEV" | "UAT" | "PRODUCTION";
  readonly VITE_USE_DEV_MOCK?: "true" | "false";
  readonly VITE_ENABLE_ORDERS?: "true" | "false";
  readonly VITE_ENABLE_ORDER_PREVIEW?: "true" | "false";
  /** Web preview only: keep routes in memory instead of the address bar. */
  readonly VITE_MEMORY_ROUTER?: "true" | "false";
  /** Dev mock only: simulated network delay (ms) so loading states show. */
  readonly VITE_DEV_MOCK_LATENCY_MS?: string;
  /** AddressKit base URL (mặc định production.cas.so/address-kit); "off" để tắt. */
  readonly VITE_ADDRESS_KIT_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
