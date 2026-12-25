import { formatShiftStart } from '../src/features/home/VietnamClock';

test('a confirmed start is shown in Vietnam time and remains independent of the current clock', () => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-11-11T03:00:00Z'));
  expect(formatShiftStart('2026-11-11T01:23:41Z')).toBe('08:23:41');
  jest.advanceTimersByTime(30 * 60 * 1000);
  expect(formatShiftStart('2026-11-11T01:23:41Z')).toBe('08:23:41');
  jest.useRealTimers();
});

test('missing or invalid start remains unconfirmed', () => {
  expect(formatShiftStart()).toBe('—');
  expect(formatShiftStart('invalid')).toBe('—');
});
