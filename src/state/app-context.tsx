import { ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { runtimeSettings } from "@/config/runtime";
import { advanceCatalogueGeneration, getCatalogueGeneration } from "@/catalogue/catalogue-session";
import { createSafeFailure } from "@/services/api-client";
import { createPublicApiAdapter, PublicApiAdapter } from "@/services/public-api";
import { applyConfig, BootstrapNotice, BootstrapState, getShownBootstrap, markBootstrapOffline, resolveBootstrapState } from "@/state/bootstrap-state";
import { parseStoredConfig, serializeConfig, STORED_CONFIG_KEY } from "@/state/stored-config";
import { HomeDto, PublicConfigDto, isApiSuccess } from "@/types/public-api";

interface AppContextValue extends BootstrapState {
  api: PublicApiAdapter;
  /** Mất mạng hoặc máy chủ lỗi: thanh menu báo một dòng, màn khách đang xem giữ nguyên. */
  notice: BootstrapNotice;
  catalogueGeneration: number;
  refresh: () => Promise<void>;
  /** Cấu hình đang có; chưa có thì xin lại ngay. `null` là vẫn chưa lấy được. */
  loadConfig: () => Promise<PublicConfigDto | null>;
}

const initialState: BootstrapState = {
  phase: "loading",
  config: null,
  home: null,
  systemState: null,
  usingDevMock: runtimeSettings.useDevMock,
};

const BOOTSTRAP_CACHE_KEY = "hn-public-bootstrap-v1";
const BOOTSTRAP_CACHE_MAX_AGE_MS = 30_000;

interface CachedBootstrap {
  savedAt: number;
  config: PublicConfigDto | null;
  home: HomeDto;
}

/* Public config and catalogue previews contain no credentials, prices,
 * quantities or PII. A short session cache makes a revisit responsive while
 * the live request revalidates immediately in the background. */
const readBootstrapCache = (): BootstrapState | null => {
  if (runtimeSettings.useDevMock || typeof window === "undefined") return null;

  try {
    const raw = window.sessionStorage.getItem(BOOTSTRAP_CACHE_KEY);
    if (!raw) return null;
    const cached = JSON.parse(raw) as Partial<CachedBootstrap>;
    if (
      typeof cached.savedAt !== "number"
      || Date.now() - cached.savedAt > BOOTSTRAP_CACHE_MAX_AGE_MS
      || !cached.home
      || typeof cached.home !== "object"
    ) {
      return null;
    }

    return {
      phase: "ready",
      config: cached.config && typeof cached.config === "object" ? cached.config as PublicConfigDto : null,
      home: cached.home as HomeDto,
      systemState: null,
      usingDevMock: false,
    };
  } catch {
    return null;
  }
};

const writeBootstrapCache = (config: PublicConfigDto | null, home: HomeDto) => {
  if (runtimeSettings.useDevMock || typeof window === "undefined") return;

  try {
    const cached: CachedBootstrap = { savedAt: Date.now(), config, home };
    window.sessionStorage.setItem(BOOTSTRAP_CACHE_KEY, JSON.stringify(cached));
  } catch {
    // Storage can be unavailable in an embedded browser. Network data remains usable.
  }
};

/** Cấu hình lần trước, dùng tạm khi `/config` lỗi: khách không mất tab Giỏ hàng, số hotline và nút gửi yêu cầu vì một nhịp mạng. */
const readStoredConfig = (): PublicConfigDto | null => {
  if (runtimeSettings.useDevMock || typeof window === "undefined") return null;
  try { return parseStoredConfig(window.localStorage.getItem(STORED_CONFIG_KEY)); }
  catch { return null; }
};
const writeStoredConfig = (config: PublicConfigDto): void => {
  if (runtimeSettings.useDevMock || typeof window === "undefined") return;
  try { window.localStorage.setItem(STORED_CONFIG_KEY, serializeConfig(config)); }
  catch { /* không lưu được thì lần sau chờ máy chủ như thường */ }
};

/** Cấu hình lỗi thì tự xin lại, giãn dần. */
const CONFIG_RETRY_MS = [2_000, 5_000, 15_000, 45_000];

const AppContext = createContext<AppContextValue | null>(null);

const isBrowserOnline = () => typeof navigator === "undefined" || navigator.onLine !== false;

/** Chưa lấy được cấu hình thì dùng bản lần trước. */
const withKnownConfig = (current: BootstrapState): BootstrapState => current.config ? current : { ...current, config: readStoredConfig() };

interface AppProviderProps {
  children: ReactNode;
  adapter?: PublicApiAdapter;
}

export const AppProvider = ({ children, adapter }: AppProviderProps) => {
  const api = useMemo(() => adapter ?? createPublicApiAdapter(), [adapter]);
  const requestGeneration = useRef(0);
  const [catalogueGeneration, setCatalogueGeneration] = useState(getCatalogueGeneration);
  const [state, setState] = useState<BootstrapState>(() => {
    const cached = readBootstrapCache() ?? initialState;
    return isBrowserOnline() ? cached : markBootstrapOffline(withKnownConfig(cached));
  });

  const configRef = useRef(state.config);
  configRef.current = state.config;
  const configTries = useRef(0);

  const refresh = useCallback(async () => {
    const generation = ++requestGeneration.current;
    if (!isBrowserOnline()) {
      setState((current) => markBootstrapOffline(withKnownConfig(current)));
      return;
    }

    setState((current) => ({
      ...current,
      // Keep the error surface until revalidation succeeds. In particular,
      // Retry/online must not briefly reveal stale Home data while pending.
      phase: current.home || current.systemState ? "ready" : "loading",
    }));

    const transportFailure = () => createSafeFailure("UPSTREAM_UNAVAILABLE", { transport_error: true });
    const [configResult, homeResult] = await Promise.all([
      Promise.resolve().then(() => api.getConfig()).catch(transportFailure),
      Promise.resolve().then(() => api.getHome()).catch(transportFailure),
    ]);
    // Going offline, retrying, changing adapters or unmounting invalidates the
    // previous request; a late success must not restore old catalogue content.
    if (generation !== requestGeneration.current) return;
    if (isApiSuccess(configResult)) {
      configTries.current = 0;
      writeStoredConfig(configResult.data);
    }

    // A refresh/reconnect that reached the server publishes exactly one catalogue
    // refresh (lists keep what they show if their own reload fails). This state
    // is not a dependency of refresh, so it cannot start a loop.
    if ((isApiSuccess(homeResult) || isApiSuccess(configResult)) && isBrowserOnline()) {
      setCatalogueGeneration(advanceCatalogueGeneration());
    }

    setState((current) => {
      if (generation !== requestGeneration.current) return current;
      const next = resolveBootstrapState(
        isApiSuccess(configResult) ? current : withKnownConfig(current),
        configResult, homeResult, runtimeSettings.appVersion, isBrowserOnline(),
      );

      if (next.home && !next.systemState && isApiSuccess(homeResult)) {
        writeBootstrapCache(next.config, next.home);
      }

      return next;
    });
  }, [api]);

  const loadConfig = useCallback(async () => {
    if (configRef.current) return configRef.current;
    const response = await Promise.resolve().then(() => api.getConfig()).catch(() => null);
    if (!response || !isApiSuccess(response)) return null;
    writeStoredConfig(response.data);
    setState((current) => applyConfig(current, response.data, runtimeSettings.appVersion));
    return response.data;
  }, [api]);

  // Máy chủ lỗi thì app tự xin lại, không chờ khách bấm (riêng cấu hình lỗi thì màn nào cũng dùng được, không có nút để bấm).
  useEffect(() => {
    if (state.phase !== "ready" || !state.configFailed || !isBrowserOnline()) return undefined;
    let active = true;
    const timer = window.setTimeout(() => {
      configTries.current += 1;
      if (state.systemState) { void refresh(); return; }
      void Promise.resolve().then(() => api.getConfig()).catch(() => null).then((response) => {
        if (!active) return;
        // Đối tượng trạng thái mới khiến hiệu ứng này chạy lại và hẹn lần kế tiếp.
        if (!response || !isApiSuccess(response)) { setState((current) => ({ ...current })); return; }
        configTries.current = 0;
        writeStoredConfig(response.data);
        setState((current) => applyConfig(current, response.data, runtimeSettings.appVersion));
      });
    }, CONFIG_RETRY_MS[Math.min(configTries.current, CONFIG_RETRY_MS.length - 1)]);
    return () => { active = false; window.clearTimeout(timer); };
  }, [api, refresh, state]);

  // Khách quay lại app sau khi sang chỗ khác: lần trước tải lỗi thì tải lại, không bắt khách bấm.
  const troubled = Boolean(state.systemState) || Boolean(state.configFailed);
  useEffect(() => {
    if (!troubled) return undefined;
    const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh, troubled]);

  useEffect(() => {
    const onOffline = () => {
      requestGeneration.current += 1;
      setState((current) => markBootstrapOffline(withKnownConfig(current)));
    };
    const onOnline = () => { void refresh(); };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    void refresh();

    return () => {
      requestGeneration.current += 1;
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, [refresh]);

  const value = useMemo<AppContextValue>(
    () => ({ ...state, ...getShownBootstrap(state), api, catalogueGeneration, refresh, loadConfig }),
    [api, catalogueGeneration, loadConfig, refresh, state],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export const useAppContext = (): AppContextValue => {
  const context = useContext(AppContext);
  if (!context) throw new Error("useAppContext must be used within AppProvider");
  return context;
};
