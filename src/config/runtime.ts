export interface RuntimeEnvironment {
  DEV?: boolean;
  VITE_PUBLIC_API_BASE_URL?: string;
  VITE_APP_VERSION?: string;
  VITE_APP_ENV?: string;
  VITE_USE_DEV_MOCK?: string;
}

export interface RuntimeSettings {
  apiBaseUrl: string;
  appVersion: string;
  environment: "DEV" | "UAT" | "PRODUCTION";
  useDevMock: boolean;
}

export interface RuntimeSettingsOptions {
  /** Zalo Device serves the app from h5.zdn.vn, not from the Vite origin. */
  localDeviceMode?: boolean;
}

const normalizeEnvironment = (value?: string): RuntimeSettings["environment"] => {
  if (value === "UAT" || value === "PRODUCTION") {
    return value;
  }

  return "DEV";
};

const normalizeBoolean = (value?: string): boolean | undefined => {
  if (value === "true") return true;
  if (value === "false") return false;
  return undefined;
};

export const createRuntimeSettings = (
  environment: RuntimeEnvironment,
  options: RuntimeSettingsOptions = {},
): RuntimeSettings => {
  const appEnvironment = normalizeEnvironment(environment.VITE_APP_ENV);
  const configuredMock = normalizeBoolean(environment.VITE_USE_DEV_MOCK);
  const useDevMock =
    appEnvironment === "DEV" &&
    (configuredMock ?? Boolean(environment.DEV));
  const configuredApiBaseUrl = environment.VITE_PUBLIC_API_BASE_URL?.trim().replace(/\/$/, "") ?? "";
  const localDeviceMode = options.localDeviceMode ?? (
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("env") === "TESTING_LOCAL"
  );

  return {
    // Browser preview can use Vite's local proxy. Zalo Device, however,
    // executes under h5.zdn.vn: a relative /api URL points at that host and
    // returns 403. It must call the configured public API origin directly.
    apiBaseUrl: environment.DEV && !useDevMock && configuredApiBaseUrl && !localDeviceMode
      ? ""
      : configuredApiBaseUrl,
    appVersion: environment.VITE_APP_VERSION?.trim() || "0.0.0-dev",
    environment: appEnvironment,
    useDevMock,
  };
};

export const runtimeSettings = createRuntimeSettings(import.meta.env);
