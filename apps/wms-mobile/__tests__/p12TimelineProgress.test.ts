import { timelineProgress, checkTimeReference, timelineEventTitle, stockMilestoneLabels, warrantyTimelineSteps } from '../src/features/documents/p12/timeline';

test('a draft highlights its recorded creation only', () => {
  expect(timelineProgress([true, false, false, false])).toEqual({ currentIndex: 0, connected: [false, false, false, false] });
});
test('consecutive recorded stages have coloured connectors', () => {
  expect(timelineProgress([true, true, true, true])).toEqual({ currentIndex: 3, connected: [true, true, true, false] });
});
test('the rail reaches the latest recorded step even when an event is missing', () => {
  expect(timelineProgress([true, false, false, true])).toEqual({ currentIndex: 3, connected: [true, true, true, false] });
  expect(timelineProgress([false, false, false, false]).currentIndex).toBe(-1);
});

test('uses the sent time as a labelled reference only when the check time is missing', () => {
  const sent = { availability: 'RECORDED', occurred_at: '2026-11-07T17:31:00+07:00', timestamp_source: 'event' };
  expect(checkTimeReference('inbound', 'NOT_RECORDED', sent)).toBe('07/11/2026 17:31');
  expect(checkTimeReference('outbound', 'NOT_RECORDED', sent)).toBe('07/11/2026 17:31');
  expect(checkTimeReference('warranty', 'NOT_RECORDED', sent)).toBeUndefined();
  expect(checkTimeReference('inbound', 'RECORDED', sent)).toBeUndefined();
  expect(checkTimeReference('inbound', 'SOURCE_MAPPING_PENDING', sent)).toBeUndefined();
  expect(checkTimeReference('inbound', 'NOT_RECORDED', { ...sent, timestamp_source: null })).toBeUndefined();
  expect(checkTimeReference('inbound', 'NOT_RECORDED', { ...sent, occurred_at: 'bad' })).toBeUndefined();
});

test('warranty events use warranty lifecycle labels instead of stock document steps', () => {
  expect(timelineEventTitle('RECEIVE', 'warranty')).toBe('Tiếp nhận bảo hành');
  expect(timelineEventTitle('CHECK', 'warranty')).toBe('Kiểm tra bảo hành');
  expect(timelineEventTitle('REPAIR', 'warranty')).toBe('Sửa chữa bảo hành');
  expect(timelineEventTitle('COMPLETE', 'warranty')).toBe('Hoàn tất sửa chữa');
  expect(timelineEventTitle('RETURN', 'warranty')).toBe('Bàn giao trả khách');
  expect(timelineEventTitle('CANCEL', 'warranty')).toBe('Hủy hồ sơ bảo hành');
});

test('inbound and outbound keep distinct owner-specific labels', () => {
  expect(stockMilestoneLabels('outbound').map(([, label]) => label)).toEqual(['Tạo phiếu xuất', 'Kiểm tra hàng xuất', 'Gửi phiếu xuất lên Web', 'Đã ghi sổ xuất kho']);
  expect(stockMilestoneLabels('inbound')[2][1]).toBe('Gửi phiếu lên Web');
});

test('warranty steps include pending stages and preserve unmatched or repeated events', () => {
  const first = {event_type: 'RECEIVE'};
  const note = {event_type: 'NOTE'};
  const repeated = {event_type: 'RECEIVE'};
  const result = warrantyTimelineSteps([first, note, repeated]);
  expect(result.steps.map(s => s.key)).toEqual(['RECEIVE', 'CHECK', 'REPAIR', 'COMPLETE', 'RETURN']);
  expect(result.steps[0].event).toBe(first);
  expect(result.steps.slice(1).every(s => s.event === undefined)).toBe(true);
  expect(result.otherEvents).toEqual([note, repeated]);
});
