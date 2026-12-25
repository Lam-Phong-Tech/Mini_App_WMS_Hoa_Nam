import {p08DetailSummary} from '../src/features/history/p08DetailSummary';
import type {P08Event} from '../src/services/wms/p08Types';

const record = 'DOCUMENT:00000000-0000-4000-8000-000000000001';
const event = (id: string, time: string | null, extra: Partial<P08Event> = {}) => ({
  activityId: id, recordId: record, time,
  timeStatus: time ? 'SOURCE_TIMESTAMP' : 'NOT_RECORDED', actorName: null, note: null,
  ...extra,
} as P08Event);

test('a complete dated event set selects the source latest time, without mutating the input', () => {
  const newest = event('DOCUMENT:new', '2026-11-28T02:05:32Z');
  const oldest = event('DOCUMENT:old', '2026-11-27T02:05:32Z');
  const rows = [oldest, newest]; const before = JSON.stringify(rows);
  expect(p08DetailSummary(record, rows, {total: 2, hasMore: false})).toEqual({event: newest, coverage: 'COMPLETE', loaded: 2});
  expect(JSON.stringify(rows)).toBe(before);
});
test('a paged subset never claims the complete parent latest activity', () => {
  expect(p08DetailSummary(record, [event('DOCUMENT:one', '2026-11-28T02:05:32Z')], {total: 20, hasMore: true}).coverage).toBe('LOADED_ONLY');
});
test('metadata without an explicit end-of-page proof stays loaded-only', () => {
  expect(p08DetailSummary(record, [event('DOCUMENT:one','2026-11-28T02:05:32Z')], {total: 1}).coverage).toBe('LOADED_ONLY');
});
test('missing or invalid time cannot establish a complete chronological latest event', () => {
  for (const time of [null, 'not-a-date', '2026-11-28T09:05:32', '2026-02-30T09:05:32Z']) {
    const row = event('DOCUMENT:one', time);
    expect(p08DetailSummary(record, [row], {total: 1, hasMore: false})).toMatchObject({event: row, coverage: 'LOADED_ONLY'});
  }
});
test('equal source timestamps do not invent a unique latest event from ID sort order', () => {
  const rows = [event('DOCUMENT:a','2026-11-28T02:05:32Z'),event('DOCUMENT:b','2026-11-28T02:05:32Z')];
  expect(p08DetailSummary(record, rows, {total: 2, hasMore: false}).coverage).toBe('LOADED_ONLY');
});
test('a foreign parent with a newer time cannot supply the displayed event or actor', () => {
  const own = event('DOCUMENT:own', '2026-11-27T02:05:32Z');
  const foreign = event('DOCUMENT:other', '2026-11-28T02:05:32Z', {recordId: 'DOCUMENT:other', actorName: 'Foreign actor'});
  const result = p08DetailSummary(record, [own, foreign], {total: 2, hasMore: false});
  expect(result).toMatchObject({event: own, coverage: 'LOADED_ONLY', loaded: 1});
  expect(result.event?.actorName).toBeNull();
});
test('duplicate observations do not turn an inconsistent total into complete coverage', () => {
  const row = event('DOCUMENT:one', '2026-11-28T02:05:32Z');
  expect(p08DetailSummary(record, [row, row], {total: 2, hasMore: false})).toMatchObject({loaded: 1, coverage: 'LOADED_ONLY'});
});
test('an empty page has no invented activity', () => {
  expect(p08DetailSummary(record, [], {total: 0, hasMore: false}).event).toBeNull();
});
test('the chosen event retains its own unknown actor and note, without borrowing an older event', () => {
  const older = event('DOCUMENT:old', '2026-11-27T02:05:32Z', {actorName: 'Recorded older actor', note: 'Older note'});
  const newer = event('DOCUMENT:new', '2026-11-28T02:05:32Z');
  expect(p08DetailSummary(record, [older, newer], {total: 2, hasMore: false}).event).toMatchObject({actorName: null, note: null});
});
