import { RECORD_TIME_DISPLAY_REFERENCE } from '../../theme/reference/recordTimeDisplay';
import { serverNow } from '../../auth/serverClock';
import { parseVietnamTimestamp, vietnamDateKey, vietnamTimeParts } from '../../time/vietnamTime';
import type {
  P08Event,
  P08Filters,
  P08HistoryService,
  P08PageMeta,
} from '../../services/wms/p08Types';
import { p08MoveDay, p08QuickDate, p08ValidDate } from './p08Dates';

const MAX_PAGES_PER_DAY = 10;
const MAX_DATES_PER_BATCH = 20;

export interface P08DayProgress {
  offset: number;
  nextCursor: string | null;
  done: boolean;
}

export interface P08RankCache {
  scopeKey: string;
  masterSource: 'ALL' | 'DOCUMENT';
  baselineHeadId: string | null;
  ranks: Map<string, number>;
  newerCounts: Map<string, number>;
  dayProgress: Map<string, P08DayProgress>;
  unresolvable: Set<string>;
}

export function createP08RankCache(
  scopeKey = '',
  masterSource: 'ALL' | 'DOCUMENT' = 'ALL',
): P08RankCache {
  return {
    scopeKey,
    masterSource,
    baselineHeadId: null,
    ranks: new Map(),
    newerCounts: new Map(),
    dayProgress: new Map(),
    unresolvable: new Set(),
  };
}

export function resetP08RankCache(
  cache: P08RankCache,
  scopeKey = cache.scopeKey,
  masterSource = cache.masterSource,
): void {
  cache.scopeKey = scopeKey;
  cache.masterSource = masterSource;
  cache.baselineHeadId = null;
  cache.ranks.clear();
  cache.newerCounts.clear();
  cache.dayProgress.clear();
  cache.unresolvable.clear();
}

export interface P08FormattedCode {
  code: string;
  timeSuffix: string;
  fullCode?: string;
}

/**
 * Định dạng mã lịch sử theo quy ước:
 * - `code`: hiển thị đến hết YYYYMMDD (ví dụ: LS-20261113), đã ẩn 6 số cuối
 * - `timeSuffix`: `#HHmmss` (6 số cuối của mã là giờ phút giây) hiển thị ở dòng bên dưới
 * - `fullCode`: `LS-YYYYMMDDHHmmss`
 */
export function formatP08HistoryTimestampCode(
  rawTime: unknown,
  fallbackLabel?: string | null,
): P08FormattedCode {
  if (fallbackLabel && /^LS-(\d{8})(\d{6})$/i.test(fallbackLabel.trim())) {
    const m = /^LS-(\d{8})(\d{6})$/i.exec(fallbackLabel.trim())!;
    return {
      code: `LS-${m[1]}`,
      timeSuffix: `#${m[2]}`,
      fullCode: fallbackLabel.trim().toUpperCase(),
    };
  }

  const p = vietnamTimeParts(rawTime);
  if (p) {
    const ymd = `${p.year}${p.month}${p.day}`;
    const hms = `${p.hour}${p.minute}${p.second}`;
    return {
      code: `LS-${ymd}`,
      timeSuffix: `#${hms}`,
      fullCode: `LS-${ymd}${hms}`,
    };
  }

  if (fallbackLabel) {
    const m14 = fallbackLabel.match(/(\d{8})(\d{6})/);
    if (m14) {
      return {
        code: `LS-${m14[1]}`,
        timeSuffix: `#${m14[2]}`,
        fullCode: `LS-${m14[1]}${m14[2]}`,
      };
    }
  }

  const nowParts = vietnamTimeParts(Date.now());
  if (nowParts) {
    const ymd = `${nowParts.year}${nowParts.month}${nowParts.day}`;
    const hms = `${nowParts.hour}${nowParts.minute}${nowParts.second}`;
    return {
      code: `LS-${ymd}`,
      timeSuffix: `#${hms}`,
      fullCode: `LS-${ymd}${hms}`,
    };
  }

  return {
    code: 'LS-00000000',
    timeSuffix: RECORD_TIME_DISPLAY_REFERENCE.unavailableSuffix,
    fullCode: 'LS-00000000000000',
  };
}

export function formatP08HistoryCode(
  timeOrRank?: unknown,
  fallbackLabel?: string | null,
): string {
  if (typeof timeOrRank === 'number' && Number.isFinite(timeOrRank) && timeOrRank > 0) {
    return `LS-${String(timeOrRank).padStart(4, '0')}`;
  }
  if (typeof timeOrRank === 'string') {
    return formatP08HistoryTimestampCode(timeOrRank, fallbackLabel).code;
  }
  return formatP08HistoryTimestampCode(null, fallbackLabel).code;
}

export function isP08MasterBaseline(
  filters: P08Filters,
  masterSource: 'ALL' | 'DOCUMENT',
): boolean {
  return (
    (filters.source ?? 'ALL') === masterSource &&
    (filters.business ?? 'ALL') === 'ALL' &&
    filters.date_mode === 'ALL' &&
    !filters.status &&
    !filters.keyword
  );
}

/** Records ordered unfiltered ALL rows directly into the rank cache, clearing on head drift. */
export function syncP08MasterBaseline(
  cache: P08RankCache,
  rows: readonly P08Event[],
): void {
  if (!rows.length) return;
  const headId = rows[0].activityId;
  let drifted = cache.baselineHeadId !== null && cache.baselineHeadId !== headId;
  if (!drifted) {
    for (let i = 0; i < rows.length; i++) {
      const existing = cache.ranks.get(rows[i].activityId);
      if (existing !== undefined && existing !== i + 1) {
        drifted = true;
        break;
      }
    }
  }
  if (drifted) resetP08RankCache(cache);
  cache.baselineHeadId = headId;
  for (let i = 0; i < rows.length; i++) {
    cache.ranks.set(rows[i].activityId, i + 1);
  }
}

export function p08EventCalendarDay(
  isoTime: string | null | undefined,
  timezone = 'Asia/Ho_Chi_Minh',
): string | null {
  if (!isoTime) return null;
  const parsed = parseVietnamTimestamp(isoTime);
  if (parsed.status !== 'RECORDED') return null;
  try {
    const quick = p08QuickDate(1, timezone, parsed.epochMs);
    if (quick.date_mode === 'DATE' && p08ValidDate(quick.date)) return quick.date;
  } catch {
    /* Fall back to Vietnam calendar date when timezone is unavailable in tests. */
  }
  const vnDay = vietnamDateKey(isoTime);
  return vnDay && p08ValidDate(vnDay) ? vnDay : null;
}

function resolveAnchorToday(asOf: string | undefined, timezone: string): string {
  const parsed = asOf ? parseVietnamTimestamp(asOf) : null;
  const ms = parsed?.status === 'RECORDED' ? parsed.epochMs : serverNow();
  try {
    const quick = p08QuickDate(1, timezone, ms);
    if (quick.date_mode === 'DATE' && p08ValidDate(quick.date)) return quick.date;
  } catch {
    /* Fallback below. */
  }
  const fallback = p08QuickDate(1, 'Asia/Ho_Chi_Minh', ms);
  return fallback.date_mode === 'DATE'
    ? fallback.date
    : new Date(ms + 7 * 3600_000).toISOString().slice(0, 10);
}

/**
 * Resolves exact 1-based global indices in the master ("Tất cả") list for any
 * filtered/sorted S01 rows using per-day partitioning (1 summary + DATE pages),
 * keeping LS-xxxx consistent across Tất cả, Nhập kho, Xuất kho, Bảo hành, NFC.
 */
export async function resolveMissingP08GlobalRanks(params: {
  rows: readonly P08Event[];
  cache: P08RankCache;
  api: P08HistoryService;
  timezone?: string;
  asOf?: string;
  signal?: AbortSignal;
  onProgress?: () => void;
}): Promise<boolean> {
  const { rows, cache, api, signal, onProgress } = params;
  const timezone = params.timezone || 'Asia/Ho_Chi_Minh';
  const missing = rows.filter(
    row => !cache.ranks.has(row.activityId) && !cache.unresolvable.has(row.activityId),
  );
  if (!missing.length) return false;

  const byDay = new Map<string, P08Event[]>();
  let changed = false;
  for (const row of missing) {
    const day = p08EventCalendarDay(row.time, timezone);
    if (!day) {
      cache.unresolvable.add(row.activityId);
      changed = true;
      continue;
    }
    const list = byDay.get(day);
    if (list) list.push(row);
    else byDay.set(day, [row]);
  }

  const today = resolveAnchorToday(params.asOf, timezone);
  const days = [...byDay.keys()].sort((a, b) => (a > b ? -1 : a < b ? 1 : 0)).slice(0, MAX_DATES_PER_BATCH);

  for (const day of days) {
    if (signal?.aborted) break;
    const targets = byDay.get(day)!;
    const unresolvedIds = new Set(
      targets.filter(t => !cache.ranks.has(t.activityId)).map(t => t.activityId),
    );
    if (!unresolvedIds.size) continue;

    try {
      let newerDaysCount = 0;
      const anchorToday = day > today ? day : today;
      if (day < anchorToday) {
        const cachedNewer = cache.newerCounts.get(day);
        if (cachedNewer !== undefined) {
          newerDaysCount = cachedNewer;
        } else {
          const sum = await api.summary(
            {
              date_mode: 'RANGE',
              from: p08MoveDay(day, 1),
              to: anchorToday,
              source: cache.masterSource,
              business: 'ALL',
            },
            signal,
          );
          if (signal?.aborted) break;
          newerDaysCount = sum.data.availableTotal;
          cache.newerCounts.set(day, newerDaysCount);
        }
      }

      let progress = cache.dayProgress.get(day) ?? {
        offset: 0,
        nextCursor: null,
        done: false,
      };
      let pagesFetched = 0;

      while (!progress.done && pagesFetched < MAX_PAGES_PER_DAY) {
        const stillMissing = [...unresolvedIds].some(id => !cache.ranks.has(id));
        if (!stillMissing || signal?.aborted) break;

        const page = await api.records(
          {
            date_mode: 'DATE',
            date: day,
            source: cache.masterSource,
            business: 'ALL',
          },
          {
            limit: 100,
            ...(progress.nextCursor ? { cursor: progress.nextCursor } : {}),
          },
          signal,
        );
        if (signal?.aborted) break;

        // If newest day head shifted after an earlier Tất cả load, drop stale cache before updating.
        if (
          day === today &&
          progress.offset === 0 &&
          page.data.length > 0 &&
          cache.baselineHeadId !== null &&
          cache.baselineHeadId !== page.data[0].activityId
        ) {
          resetP08RankCache(cache);
          cache.baselineHeadId = page.data[0].activityId;
          progress = { offset: 0, nextCursor: null, done: false };
        } else if (day === today && progress.offset === 0 && page.data.length > 0 && cache.baselineHeadId === null) {
          cache.baselineHeadId = page.data[0].activityId;
        }

        for (let i = 0; i < page.data.length; i++) {
          cache.ranks.set(page.data[i].activityId, newerDaysCount + progress.offset + i + 1);
        }
        const pageMeta = page.meta as P08PageMeta;
        progress = {
          offset: progress.offset + page.data.length,
          nextCursor: pageMeta.hasMore ? pageMeta.nextCursor : null,
          done: !pageMeta.hasMore || !pageMeta.nextCursor || page.data.length === 0,
        };
        cache.dayProgress.set(day, progress);
        pagesFetched++;
        changed = true;
        onProgress?.();
      }

      for (const id of unresolvedIds) {
        if (!cache.ranks.has(id)) {
          cache.unresolvable.add(id);
          changed = true;
        }
      }
    } catch {
      if (signal?.aborted) break;
      for (const id of unresolvedIds) {
        if (!cache.ranks.has(id)) {
          cache.unresolvable.add(id);
          changed = true;
        }
      }
      onProgress?.();
    }
  }

  return changed;
}
