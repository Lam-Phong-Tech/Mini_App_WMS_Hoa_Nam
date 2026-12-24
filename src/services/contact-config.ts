import { ContactPhoneDto, PublicConfigDto, SupportHoursDto } from "@/types/public-api";

export const toTelHref = (tel: string): string => `tel:${tel.trim().replace(/[^0-9+]/g, "")}`;

export const getPublicHotline = (config: PublicConfigDto | null) => config?.hotline ?? config?.hotline_fallback ?? null;

// Public deployment/UAT hotline, bundled so the approved offline screen can
// still offer a call on a first visit when /config cannot be downloaded.
// This fallback is not used to enable other unconfigured contact channels.
const APPROVED_OFFLINE_HOTLINE: ContactPhoneDto = { display: "098 636 6675", tel: "0986366675" };

export const getOfflineHotline = (config: PublicConfigDto | null): ContactPhoneDto =>
  getPublicHotline(config) ?? APPROVED_OFFLINE_HOTLINE;

type SupportDay = NonNullable<SupportHoursDto["intervals"]>[number]["days"][number];

const SUPPORT_DAY_ORDER: SupportDay[] = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
const SUPPORT_DAY_LABELS: Record<SupportDay, string> = {
  MON: "Thứ Hai",
  TUE: "Thứ Ba",
  WED: "Thứ Tư",
  THU: "Thứ Năm",
  FRI: "Thứ Sáu",
  SAT: "Thứ Bảy",
  SUN: "Chủ Nhật",
};

/** Render API weekday codes as the compact Vietnamese ranges used by Contact. */
export const formatSupportDays = (days: SupportDay[]): string => {
  const selected = new Set(days);
  const ordered = SUPPORT_DAY_ORDER.filter((day) => selected.has(day));
  const ranges: SupportDay[][] = [];
  ordered.forEach((day) => {
    const current = ranges[ranges.length - 1];
    const previousIndex = SUPPORT_DAY_ORDER.indexOf(current?.[current.length - 1] ?? day);
    const dayIndex = SUPPORT_DAY_ORDER.indexOf(day);
    if (current && dayIndex === previousIndex + 1) current.push(day);
    else ranges.push([day]);
  });
  return ranges.map((range) => range.length > 1
    ? `${SUPPORT_DAY_LABELS[range[0]]} – ${SUPPORT_DAY_LABELS[range[range.length - 1]]}`
    : SUPPORT_DAY_LABELS[range[0]]).join(", ");
};

export const getContactTargets = (config: PublicConfigDto | null) => {
  const hotline = getPublicHotline(config);
  const oaCandidate = config?.zalo_oa?.chat_url?.trim() ?? "";
  let oaUrl: string | null = null;
  try {
    const parsed = new URL(oaCandidate);
    if (parsed.protocol === "https:") oaUrl = parsed.toString();
  } catch {
    // Public config may be absent or malformed. Keep OA unavailable instead of guessing a URL.
  }
  return {
    hotlineHref: hotline ? toTelHref(hotline.tel) : null,
    oaUrl,
  };
};

export type SupportStatus =
  | { open: true; until: string }
  /** `day` là null khi mở lại ngay trong hôm nay. */
  | { open: false; reopensAt: string; day: string | null };

type SupportInterval = NonNullable<SupportHoursDto["intervals"]>[number];

const toMinutes = (clock: string): number => {
  const [hours, minutes] = clock.split(":").map(Number);
  return hours * 60 + (minutes || 0);
};

/** Đang trong giờ hỗ trợ hay không, luôn tính theo giờ Việt Nam. Không có lịch thì trả null (không đoán). */
export const getSupportStatus = (intervals: SupportInterval[], now: Date): SupportStatus | null => {
  if (!intervals.length) return null;
  // Việt Nam cố định UTC+7, không có giờ mùa hè.
  const local = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const today = (local.getUTCDay() + 6) % 7;
  const minutes = local.getUTCHours() * 60 + local.getUTCMinutes();
  for (let offset = 0; offset <= 7; offset += 1) {
    const day = SUPPORT_DAY_ORDER[(today + offset) % 7];
    const shifts = intervals.filter((interval) => interval.days.includes(day)).sort((a, b) => toMinutes(a.opens_at) - toMinutes(b.opens_at));
    for (const shift of shifts) {
      if (offset === 0) {
        if (minutes >= toMinutes(shift.closes_at)) continue;
        if (minutes >= toMinutes(shift.opens_at)) return { open: true, until: shift.closes_at };
      }
      return { open: false, reopensAt: shift.opens_at, day: offset === 0 ? null : SUPPORT_DAY_LABELS[day] };
    }
  }
  return null;
};

export interface SupportDayPlan {
  /** YYYY-MM-DD theo giờ Việt Nam. */
  date: string;
  dayOfMonth: number;
  month: number;
  short: string;
  label: string;
  today: boolean;
  /** Các ca trong ngày, theo giờ mở. Rỗng là ngày nghỉ. */
  shifts: Array<{ opens_at: string; closes_at: string }>;
}

/** Bảy ngày tính từ hôm nay (giờ Việt Nam), kèm giờ làm việc từng ngày. */
export const getSupportDays = (intervals: SupportInterval[], now: Date): SupportDayPlan[] => Array.from({ length: 7 }, (_, offset) => {
  const date = new Date(now.getTime() + 7 * 3_600_000 + offset * 86_400_000);
  const index = (date.getUTCDay() + 6) % 7;
  const day = SUPPORT_DAY_ORDER[index];
  return {
    date: date.toISOString().slice(0, 10),
    dayOfMonth: date.getUTCDate(),
    month: date.getUTCMonth() + 1,
    short: day === "SUN" ? "CN" : `T${index + 2}`,
    label: SUPPORT_DAY_LABELS[day],
    today: offset === 0,
    shifts: intervals.filter((interval) => interval.days.includes(day))
      .sort((a, b) => toMinutes(a.opens_at) - toMinutes(b.opens_at))
      .map(({ opens_at, closes_at }) => ({ opens_at, closes_at })),
  };
});
