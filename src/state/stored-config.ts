import { PublicConfigDto } from "@/types/public-api";

/** Bản cấu hình công khai lần trước (hotline, giờ làm việc, cờ bật đặt hàng). Không có thông tin nào về khách. */
export const STORED_CONFIG_KEY = "hn-public-config-v1";
/** Số điện thoại, giờ làm việc cũ hơn thế này thì không còn đáng tin. */
const KEEP_MS = 14 * 86_400_000;

export const serializeConfig = (config: PublicConfigDto, now = Date.now()): string => JSON.stringify({ version: 1, saved_at: now, config });

/**
 * Chỉ dùng khi máy chủ không trả cấu hình. Bảo trì và mức phiên bản tối thiểu là chuyện của lúc đó, không mang theo:
 * nếu không, một lần bảo trì tuần trước sẽ khóa app mỗi khi mạng chập chờn.
 */
export const parseStoredConfig = (raw: string | null, now = Date.now()): PublicConfigDto | null => {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as { version?: unknown; saved_at?: unknown; config?: PublicConfigDto } | null;
    if (value?.version !== 1 || typeof value.saved_at !== "number" || !(now - value.saved_at < KEEP_MS)) return null;
    if (!value.config || typeof value.config !== "object" || typeof value.config.feature_flags !== "object") return null;
    return { ...value.config, maintenance: { enabled: false, message: null, estimated_end_at: null }, min_supported_app_version: null };
  } catch { return null; }
};
