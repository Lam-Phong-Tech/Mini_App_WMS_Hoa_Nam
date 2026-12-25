import {
  ApiFailure,
  ApiMeta,
  PublicConfigDto,
} from "@/types/public-api";

export type SystemStateKind =
  | "empty"
  | "no-network"
  | "api-error"
  | "rate-limited"
  | "maintenance"
  | "unavailable"
  | "update-required";

export interface SafeSystemState {
  kind: SystemStateKind;
  title: string;
  message: string;
  retryAfterSeconds?: number;
}

const compareVersions = (current: string, minimum: string): number => {
  const toParts = (value: string) =>
    value
      .split("-")[0]
      .split(".")
      .map((part) => Number.parseInt(part, 10) || 0);
  const currentParts = toParts(current);
  const minimumParts = toParts(minimum);
  const maxLength = Math.max(currentParts.length, minimumParts.length);

  for (let index = 0; index < maxLength; index += 1) {
    const difference = (currentParts[index] ?? 0) - (minimumParts[index] ?? 0);
    if (difference !== 0) return difference;
  }

  return 0;
};

export const isUpdateRequired = (
  appVersion: string,
  minimumVersion: string | null,
): boolean => Boolean(minimumVersion && compareVersions(appVersion, minimumVersion) < 0);

export const createNoNetworkState = (): SafeSystemState => ({
  kind: "no-network",
  title: "Chưa tải được nội dung",
  message: "Vui lòng kiểm tra kết nối và thử lại.",
});

/** Chưa lấy được cấu hình cửa hàng: chưa biết có mở đặt hàng hay không, không được nói là chưa mở. */
export const createConfigMissingState = (): SafeSystemState => ({
  kind: "api-error",
  title: "Chưa tải được nội dung",
  message: "Vui lòng thử lại sau ít phút.",
});

/** Lời gọi không tới được máy chủ (mất mạng, quá hạn chờ), khác với máy chủ có trả lời nhưng báo lỗi. */
export const isConnectionFailure = (failure: ApiFailure): boolean =>
  failure.error_code === "UPSTREAM_UNAVAILABLE" && failure.meta.transport_error !== false;

export const getSystemStateForFailure = (
  failure: ApiFailure,
): SafeSystemState => {
  const retryAfterSeconds = failure.meta.retry_after_seconds;

  switch (failure.error_code) {
    case "RATE_LIMITED":
    case "RATE_LIMIT_EXCEEDED":
      return {
        kind: "rate-limited",
        title: "Bạn thao tác hơi nhanh",
        message: "Vui lòng chờ một chút rồi thử lại.",
        retryAfterSeconds,
      };
    case "MAINTENANCE":
    case "SERVICE_UNAVAILABLE":
      return {
        kind: "maintenance",
        title: "Hệ thống đang bảo trì",
        message: "App sẽ mở lại sớm. Cần gấp, bạn gọi hotline để được phục vụ ngay.",
      };
    case "PRODUCT_NOT_FOUND":
    case "PRODUCT_NOT_AVAILABLE":
      return {
        kind: "unavailable",
        title: "Sản phẩm này đã ngừng bán",
        message: "Bạn có thể xem sản phẩm khác hoặc gọi Hoa\u00a0Nam để được tư vấn.",
      };
    case "UPSTREAM_UNAVAILABLE":
      // A server response is not proof that the device has lost connectivity.
      // Older adapters without this client marker keep the existing fallback.
      return failure.meta.transport_error === false ? {
        kind: "api-error",
        title: "Chưa tải được nội dung",
        message: "Máy chủ đang bận. Vui lòng thử lại sau ít phút.",
      } : createNoNetworkState();
    case "IDEMPOTENCY_CONFLICT":
      return {
        kind: "api-error",
        title: "Yêu cầu đã thay đổi",
        message: "Nội dung gửi lại không khớp lần trước. Vui lòng kiểm tra rồi gửi lại.",
      };
    case "VALIDATION_ERROR":
    case "VALIDATION_FAILED":
      return {
        kind: "api-error",
        title: "Thông tin chưa hợp lệ",
        message: "Vui lòng xem lại các trường báo đỏ rồi thử lại.",
      };
    default:
      return {
        kind: "api-error",
        title: "Chưa tải được nội dung",
        message: "Vui lòng thử lại sau ít phút.",
      };
  }
};

export const getBootstrapSystemState = (
  config: PublicConfigDto | null,
  failure: ApiFailure | null,
  appVersion: string,
): SafeSystemState | null => {
  if (config?.maintenance.enabled) {
    return {
      kind: "maintenance",
      title: "Hệ thống đang bảo trì",
      message: config.maintenance.message || "App sẽ mở lại sớm. Cần gấp, bạn gọi hotline để được phục vụ ngay.",
    };
  }

  if (isUpdateRequired(appVersion, config?.min_supported_app_version ?? null)) {
    return {
      kind: "update-required",
      title: "Cần cập nhật ứng dụng",
      message: "Vui lòng cập nhật Zalo Mini App để tiếp tục tra cứu sản phẩm.",
    };
  }

  return failure ? getSystemStateForFailure(failure) : null;
};

export const createEmptyState = (): SafeSystemState => ({
  kind: "empty",
  title: "Hiện chưa có sản phẩm phù hợp.",
  message: "Dữ liệu sản phẩm đang được cập nhật.",
});

export const createContactUnavailableState = (): SafeSystemState => ({
  kind: "empty",
  title: "Thông tin liên hệ đang được cập nhật",
  message: "Vui lòng thử lại sau. Các kênh hỗ trợ sẽ hiển thị khi được cấu hình.",
});

export const safeRetryMeta = (meta: ApiMeta): number | undefined =>
  meta.retry_after_seconds;
