import { describe, expect, it } from "vitest";

import { createSafeFailure } from "@/services/api-client";
import { applyConfig, BootstrapState, getShownBootstrap, markBootstrapOffline, resolveBootstrapState } from "@/state/bootstrap-state";
import { parseStoredConfig, serializeConfig } from "@/state/stored-config";
import { ApiSuccess, HomeDto, PublicConfigDto } from "@/types/public-api";

const publicConfig: PublicConfigDto = {
  config_version: "test",
  hotline: { display: "090 123 4567", tel: "0901234567" },
  zalo_oa: null,
  support_hours: null,
  privacy_policy_url: null,
  privacy_version: null,
  maintenance: { enabled: false, message: null, estimated_end_at: null },
  min_supported_app_version: null,
  feature_flags: {},
};
const previousHome: HomeDto = { domains: [{ code: "POWER_TOOLS", display_name: "Máy công cụ" }], sections: [] };
const freshHome: HomeDto = { domains: [{ code: "HAND_TOOLS", display_name: "Dụng cụ cầm tay" }], sections: [] };
const loadedState: BootstrapState = {
  phase: "ready",
  config: publicConfig,
  home: previousHome,
  systemState: null,
  usingDevMock: false,
};
const success = <T>(data: T): ApiSuccess<T> => ({ success: true, message: "", data, meta: {}, error_code: null, errors: null });
const networkFailure = () => createSafeFailure("UPSTREAM_UNAVAILABLE", { transport_error: true });

describe("bootstrap connectivity and revalidation", () => {
  it("replaces an already-loaded catalogue with the offline surface without losing contact config", () => {
    const offline = markBootstrapOffline(loadedState);
    expect(offline.phase).toBe("ready");
    expect(offline.systemState).toEqual({
      kind: "no-network",
      title: "Chưa tải được nội dung",
      message: "Vui lòng kiểm tra kết nối và thử lại.",
    });
    expect(offline.config).toBe(publicConfig);
    expect(loadedState.systemState).toBeNull();
  });

  it("does not suppress a failed Home refresh when last-good Home is cached", () => {
    const result = resolveBootstrapState(loadedState, success(publicConfig), networkFailure(), "1.0.0", true);
    expect(result.home).toBe(previousHome);
    expect(result.systemState?.kind).toBe("no-network");
  });

  it("does not treat a received API failure as a disconnected device", () => {
    const failure = createSafeFailure("UPSTREAM_UNAVAILABLE", { transport_error: false });
    const result = resolveBootstrapState(loadedState, success(publicConfig), failure, "1.0.0", true);
    expect(result.systemState?.kind).toBe("api-error");
  });

  it("keeps config independent from a successful Home response", () => {
    const result = resolveBootstrapState(loadedState, networkFailure(), success(freshHome), "1.0.0", true);
    expect(result.home).toBe(freshHome);
    expect(result.config).toBe(publicConfig);
    expect(result.systemState).toBeNull();
  });

  it("does not clear offline when a previously started request succeeds after disconnect", () => {
    const result = resolveBootstrapState(markBootstrapOffline(loadedState), success(publicConfig), success(freshHome), "1.0.0", false);
    expect(result.systemState?.kind).toBe("no-network");
  });

  it("keeps offline visible when retry cannot revalidate and restores fresh data after reconnect", () => {
    const offline = markBootstrapOffline(loadedState);
    const stillUnavailable = resolveBootstrapState(offline, networkFailure(), networkFailure(), "1.0.0", true);
    expect(stillUnavailable.systemState?.kind).toBe("no-network");
    expect(stillUnavailable.config).toBe(publicConfig);

    const recovered = resolveBootstrapState(stillUnavailable, success(publicConfig), success(freshHome), "1.0.0", true);
    expect(recovered.systemState).toBeNull();
    expect(recovered.home).toBe(freshHome);
    expect(recovered.phase).toBe("ready");
  });

  it("shows a safe cold-load failure when neither cache nor config is available", () => {
    const cold: BootstrapState = { ...loadedState, phase: "loading", home: null, config: null };
    const result = resolveBootstrapState(cold, networkFailure(), networkFailure(), "1.0.0", true);
    expect(result.phase).toBe("ready");
    expect(result.home).toBeNull();
    expect(result.systemState?.kind).toBe("no-network");
  });

  it("retains maintenance and minimum-version rules after network recovery", () => {
    const maintenanceConfig = { ...publicConfig, maintenance: { enabled: true, message: "Đang bảo trì", estimated_end_at: null } };
    const result = resolveBootstrapState(markBootstrapOffline(loadedState), success(maintenanceConfig), success(freshHome), "1.0.0", true);
    expect(result.systemState?.kind).toBe("maintenance");
  });
});

describe("tấm báo lỗi chỉ chiếm cả màn khi app không có gì để hiện", () => {
  const cold: BootstrapState = { ...loadedState, config: null, home: null };
  const maintenance: PublicConfigDto = { ...publicConfig, maintenance: { enabled: true, message: null, estimated_end_at: null } };

  it("riêng trang chủ lỗi thì các màn khác vẫn mở, có ba nhóm hàng cố định", () => {
    const shown = getShownBootstrap(resolveBootstrapState(cold, success(publicConfig), networkFailure(), "1.0.0", true));
    expect(shown.systemState).toBeNull();
    expect(shown.notice).toBeNull();
    expect(shown.home?.domains).toHaveLength(3);
  });

  it("mất mạng khi đã có nội dung thì giữ nội dung, chỉ báo một dòng", () => {
    expect(getShownBootstrap(markBootstrapOffline(loadedState))).toEqual({ home: previousHome, systemState: null, notice: "offline" });
    const busy = createSafeFailure("INTERNAL_ERROR", { transport_error: false });
    expect(getShownBootstrap(resolveBootstrapState(loadedState, busy, busy, "1.0.0", true)).notice).toBe("stale");
  });

  it("mở app lần đầu mà không có mạng thì báo cả màn", () => {
    expect(getShownBootstrap(resolveBootstrapState(cold, networkFailure(), networkFailure(), "1.0.0", false)).systemState?.kind).toBe("no-network");
  });

  it("bảo trì luôn chặn cả app, kể cả khi cấu hình tới muộn", () => {
    expect(getShownBootstrap(resolveBootstrapState(loadedState, success(maintenance), success(freshHome), "1.0.0", true)).systemState?.kind).toBe("maintenance");
    expect(getShownBootstrap(applyConfig(loadedState, maintenance, "1.0.0")).systemState?.kind).toBe("maintenance");
  });

  it("cấu hình tới muộn thì xóa cờ lỗi để thôi xin lại", () => {
    const failed = resolveBootstrapState(cold, networkFailure(), success(freshHome), "1.0.0", true);
    expect(failed.configFailed).toBe(true);
    expect(applyConfig(failed, publicConfig, "1.0.0")).toMatchObject({ config: publicConfig, configFailed: false, home: freshHome });
  });
});

describe("cấu hình lần trước", () => {
  const now = Date.UTC(2026, 11, 25);
  it("dùng lại được trong 14 ngày, không mang theo bảo trì hay phiên bản tối thiểu", () => {
    const raw = serializeConfig({ ...publicConfig, maintenance: { enabled: true, message: "x", estimated_end_at: null }, min_supported_app_version: "9.0.0" }, now);
    expect(parseStoredConfig(raw, now + 86_400_000)).toEqual(publicConfig);
    expect(parseStoredConfig(raw, now + 15 * 86_400_000)).toBeNull();
  });
  it("dữ liệu hỏng thì bỏ qua", () => {
    [null, "", "{", "null", "[]", '{"version":1,"saved_at":1}', '{"version":2}'].forEach((raw) => expect(parseStoredConfig(raw, now)).toBeNull());
  });
});
