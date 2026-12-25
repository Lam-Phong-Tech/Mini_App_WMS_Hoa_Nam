import { DOMAIN_PRESENTATION } from "@/catalogue/category-presentation";
import { createNoNetworkState, getBootstrapSystemState, SafeSystemState } from "@/state/system-state";
import { ApiEnvelope, DomainCode, HomeDto, PublicConfigDto, isApiSuccess } from "@/types/public-api";

export interface BootstrapState {
  phase: "loading" | "ready";
  config: PublicConfigDto | null;
  home: HomeDto | null;
  systemState: SafeSystemState | null;
  usingDevMock: boolean;
  /** Riêng `/home` lỗi còn cấu hình thì về rồi: mạng và máy chủ vẫn chạy, mọi màn khác có API của mình. */
  homeOnly?: boolean;
  /** Lần xin cấu hình gần nhất bị lỗi: app tự xin lại (xem app-context). */
  configFailed?: boolean;
}

/** Marks the connection as lost. What is already on screen stays (see `offline` in app-context); a cold start shows the full panel. */
export const markBootstrapOffline = (current: BootstrapState): BootstrapState => ({
  ...current,
  phase: "ready",
  systemState: createNoNetworkState(),
  homeOnly: false,
});

/**
 * A last-good Home may speed up a revisit, but it must not suppress a failed
 * revalidation. Config failures remain independent from usable Home data.
 */
export const resolveBootstrapState = (
  current: BootstrapState,
  configResult: ApiEnvelope<PublicConfigDto>,
  homeResult: ApiEnvelope<HomeDto>,
  appVersion: string,
  online: boolean,
): BootstrapState => {
  const config = isApiSuccess(configResult) ? configResult.data : current.config;
  const home = isApiSuccess(homeResult) ? homeResult.data : current.home;
  const failure = isApiSuccess(homeResult) ? null : homeResult;
  const systemState = online ? getBootstrapSystemState(config, failure, appVersion) : createNoNetworkState();

  return {
    ...current,
    phase: "ready",
    config,
    home,
    systemState,
    homeOnly: online && isApiSuccess(configResult) && failure !== null && systemState !== null && !blocksEverything(systemState),
    configFailed: !isApiSuccess(configResult),
  };
};

/** Cấu hình xin lại được sau khi app đã mở: bảo trì hay phiên bản quá cũ vẫn phải chặn như lúc mở app. */
export const applyConfig = (current: BootstrapState, config: PublicConfigDto, appVersion: string): BootstrapState => {
  const blocked = getBootstrapSystemState(config, null, appVersion);
  return {
    ...current,
    config,
    configFailed: false,
    systemState: blocked ?? current.systemState,
    // Máy chủ đã trả lời: chỉ còn riêng `/home` là chưa về.
    homeOnly: blocked === null && current.systemState !== null && current.systemState.kind !== "no-network",
  };
};

const blocksEverything = (state: SafeSystemState): boolean => state.kind === "maintenance" || state.kind === "update-required";

/** `/home` chưa về thì vẫn có ba nhóm hàng cố định của cửa hàng; danh mục và sản phẩm trong nhóm có API riêng. */
const FALLBACK_HOME: HomeDto = {
  domains: (Object.keys(DOMAIN_PRESENTATION) as DomainCode[]).map((code) => ({ code, display_name: DOMAIN_PRESENTATION[code].tabLabel })),
  sections: [],
};

/** `offline`: mất mạng. `stale`: máy chủ lỗi lúc tải lại, thứ đang hiện là bản cũ. */
export type BootstrapNotice = "offline" | "stale" | null;

/**
 * Tấm báo lỗi chỉ được chiếm cả màn khi app chưa có gì để hiện, hoặc khi cửa hàng báo bảo trì / cần cập nhật. Giỏ hàng,
 * form đang điền, danh sách đã tải không cần `/home` để xem tiếp: giữ nguyên, chỉ báo một dòng trên thanh menu.
 */
export const getShownBootstrap = (state: BootstrapState): { home: HomeDto | null; systemState: SafeSystemState | null; notice: BootstrapNotice } => {
  const { home, systemState } = state;
  if (!systemState || blocksEverything(systemState)) return { home, systemState, notice: null };
  if (state.homeOnly) return { home: home ?? FALLBACK_HOME, systemState: null, notice: null };
  const notice = systemState.kind === "no-network" ? "offline" : "stale";
  return { home, systemState: home ? null : systemState, notice };
};
