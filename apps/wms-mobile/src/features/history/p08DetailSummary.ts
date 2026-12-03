import type {P08Event, P08PageMeta} from '../../services/wms/p08Types';
import {parseVietnamTimestamp} from '../../time/vietnamTime';

/** A loaded history page is not automatically the parent's complete timeline. */
export function p08DetailSummary(
  recordId: string,
  events: readonly P08Event[],
  meta: (Pick<P08PageMeta, 'total'> & Partial<Pick<P08PageMeta, 'hasMore'>>) | null | undefined,
): {event: P08Event | null; coverage: 'COMPLETE' | 'LOADED_ONLY'; loaded: number} {
  const owned = events.filter(event => event.recordId === recordId);
  const unique = [...new Map(owned.map(event => [event.activityId, event])).values()];
  const instant = (event: P08Event) => {
    if (event.timeStatus !== 'SOURCE_TIMESTAMP') return NaN;
    const parsed = parseVietnamTimestamp(event.time);
    return parsed.status === 'RECORDED' ? parsed.epochMs : NaN;
  };
  const dated = unique.filter(event => Number.isFinite(instant(event)));
  const ordered = [...dated].sort((a, b) => instant(b) - instant(a) || b.activityId.localeCompare(a.activityId));
  const uniqueLatestTime = ordered.length > 0 && dated.filter(event => instant(event) === instant(ordered[0]!)).length === 1;
  const complete = uniqueLatestTime && events.length === owned.length && owned.length === unique.length &&
    dated.length === unique.length && meta?.hasMore === false && meta.total === unique.length;
  return {
    event: ordered[0] ?? unique[0] ?? null,
    coverage: complete ? 'COMPLETE' : 'LOADED_ONLY',
    loaded: unique.length,
  };
}
