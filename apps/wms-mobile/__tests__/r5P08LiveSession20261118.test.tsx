/** Offline wire/component regressions; no live session or hardware operation. */
import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {P08HistoryScreen} from '../src/features/history/P08HistoryScreen';
import {ThemeProvider} from '../src/theme/ThemeProvider';
import {Button} from '../src/ui/Button';
import {RecordTimeBadge} from '../src/ui/RecordTimeBadge';
import {context, event, harness, id} from './fixtures/p08Mock';

let tree: Renderer.ReactTestRenderer | undefined;
const textOf = (node: any): string => typeof node === 'string' || typeof node === 'number'
  ? String(node) : Array.isArray(node) ? node.map(textOf).join('|') : textOf(node?.children ?? '');
function section(testID: string) {
  const found = tree!.root.findAll(n => n.props.testID === testID)[0];
  expect(found).toBeDefined();
  return found;
}
async function press(label: string) {
  const button = tree!.root.findAllByType(Button).find(n => n.props.label === label) ??
    tree!.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function')[0];
  expect(button).toBeDefined();
  await act(async () => button.props.onPress());
}
function liveFixture(status = 'VALID', total = 1, empty = false, edit?: (data: any) => void) {
  return harness((body, url) => {
    if (url.pathname.endsWith('/records')) body.data = [event(10, 'SCAN', 9)];
    if (url.pathname.includes('/scan-sessions/')) {
      Object.assign(body.data, {total: empty ? 0 : total, accepted: 0, duplicate: 0,
        other: empty ? 0 : total, statusTotals: empty ? {} : {[status]: total},
        events: empty ? [] : [{...event(10, 'SCAN', 9), status,
          time: '2026-11-18T10:23:40Z', actorName: null, label: 'ACTUAL_SOURCE_EVENT'}]});
      body.meta.total = empty ? 0 : total;
      edit?.(body.data);
    }
  });
}
async function mount(h = liveFixture()) {
  const c = context();
  Object.assign(c.user!, {display_name: 'VIEWER_NOT_SESSION_ACTOR', name: 'VIEWER_ALIAS'});
  h.setContext(c);
  await act(async () => {tree = Renderer.create(<ThemeProvider><P08HistoryScreen context={c}
    service={h.api} onBack={() => {}} onOpenDocument={() => {}} /></ThemeProvider>);});
  await press('Xem chi tiết');
  await press('Xem phiên quét');
  return h;
}
afterEach(async () => {await act(async () => tree?.unmount());tree = undefined;});

test('primary protocol keeps VALID outside ACCEPTED without changing its real source totals', async () => {
  const result = await liveFixture().api.session(id(9));
  expect(result.data.acceptedStatusValues).toEqual(['ACCEPTED']);
  expect(result.data.statusTotals).toEqual({VALID: 1});
  expect([result.data.total, result.data.accepted, result.data.duplicate, result.data.other])
    .toEqual([1, 0, 0, 1]);
});

test('live session uses source ID, compact metric cards and human source-availability copy instead of debug placeholders', async () => {
  await mount();
  const session = textOf(section('P08.session.detail'));
  expect(session).not.toContain('Người quét / bắt đầu / kết thúc / chứng từ: —');
  expect(session).not.toContain('Số lượng: —');
  expect(textOf(section('P08.session.id'))).toBe(id(9));
  expect(textOf(section('P08.session.metric.total'))).toContain('1|Tổng lượt quét');
  expect(textOf(section('P08.session.metric.accepted'))).toContain('0|Được chấp nhận');
  expect(textOf(section('P08.session.metadata'))).toContain('Chưa ghi nhận người thực hiện');
  expect(session).toContain('Nguồn chưa cung cấp mã phiên nghiệp vụ, người quét, thời điểm bắt đầu/kết thúc, trạng thái phiên hoặc chứng từ liên quan.');
  expect(session).toContain('Nguồn không ghi nhận số lượng hàng hóa cho phiên này.');
  expect(session).not.toMatch(/VIEWER_NOT_SESSION_ACTOR|VIEWER_ALIAS|Minh Anh|HN12345|09\/09\/2026/);
});

test('VALID breakdown is explicitly nested inside the other aggregate, not another additive metric', async () => {
  await mount();
  expect(textOf(section('P08.session.metric.other'))).toContain('Trạng thái khác|1');
  const breakdown = textOf(section('P08.session.otherBreakdown'));
  expect(breakdown).toContain('Đã nằm trong tổng phía trên, không cộng thêm.');
  expect(breakdown).toContain('Hợp lệ · VALID|1');
  expect(textOf(section('P08.session.metric.accepted'))).toContain('0');
});

test('loaded activity count is separate from whole-batch metrics and is not a completed-session claim', async () => {
  await mount(liveFixture('VALID', 27));
  expect(textOf(section('P08.session.metric.total'))).toContain('27');
  expect(textOf(section('P08.session.loaded'))).toContain('Đã tải 1 / 27 hoạt động');
  expect(textOf(section('P08.session.loaded'))).not.toContain('Đã tải hết');
  expect(textOf(section('P08.session.detail'))).not.toMatch(/Hoàn thành|Phiên đã kết thúc/);
});

test('event actor/time stays with that event and never hydrates session-level missing metadata', async () => {
  const h = liveFixture('VALID', 1, false, data => {
    data.events[0].actorName = 'ONLY_THIS_EVENT_ACTOR';
    Object.assign(data, {actorName: 'UNVERIFIED_BATCH_ALIAS', startedAt: '2026-11-18T10:00:00Z'});
  });
  await mount(h);
  const metadata = textOf(section('P08.session.metadata'));
  expect(metadata).not.toMatch(/ONLY_THIS_EVENT_ACTOR|UNVERIFIED_BATCH_ALIAS|VIEWER_NOT_SESSION_ACTOR/);
  expect(textOf(section('P08.session.events'))).toContain('ONLY_THIS_EVENT_ACTOR');
  expect(textOf(section('P08.session.events'))).toContain('18/11/2026 17:23:40');
});

test('unrecognized protocol statuses retain their original code in the other breakdown', async () => {
  await mount(liveFixture('FUTURE_STAGE'));
  expect(textOf(section('P08.session.otherBreakdown'))).toContain('FUTURE_STAGE');
  expect(textOf(section('P08.session.metric.accepted'))).toContain('0');
});

test('a source-null status has an explicit availability label, not an empty breakdown value', async () => {
  const h = liveFixture('VALID', 1, false, data => {
    data.statusTotals = {'': 1};
    data.events[0].status = null;
  });
  await mount(h);
  expect(textOf(section('P08.session.otherBreakdown'))).toContain('Chưa ghi nhận kết quả');
  expect(textOf(section('P08.session.metric.accepted'))).toContain('0');
});

test('an authoritative empty batch keeps real zero metrics and unavailable quantity, without fake events', async () => {
  await mount(liveFixture('VALID', 0, true));
  expect(textOf(section('P08.session.metric.total'))).toContain('0|Tổng lượt quét');
  expect(textOf(section('P08.session.events'))).toContain('Chưa có hoạt động được ghi nhận.');
  expect(textOf(section('P08.session.sourceNotice'))).toContain('Nguồn không ghi nhận số lượng hàng hóa');
  expect(textOf(section('P08.session.events'))).not.toContain('ACTUAL_SOURCE_EVENT');
});

test.each([null, 'EXPLICIT_SOURCE_LABEL', 'PN-20261117141516'])(
  'missing S03 source time never becomes the viewer clock or a document-date badge (label=%s)', async label => {
    const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-19T01:02:03Z'));
    try {
      await mount(liveFixture('VALID', 1, false, data => {
        Object.assign(data.events[0], {time: null, timeStatus: 'NOT_RECORDED', label});
      }));
      const events = section('P08.session.events');
      const rendered = textOf(events);
      expect(rendered).toContain('Chưa ghi nhận');
      expect(events.findAllByType(RecordTimeBadge)).toHaveLength(0);
      expect(rendered).not.toMatch(/LS-20261119|#080203|#141516/);
      expect(rendered).toContain(label ?? 'Chưa ghi nhận mã hoạt động');
      expect(textOf(section('P08.session.metric.accepted'))).toContain('0');
      expect(textOf(section('P08.session.metric.other'))).toContain('1');
    } finally {clock.mockRestore();}
  },
);

test('recorded S03 source time retains its own date and badge even when the viewer clock differs', async () => {
  const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-19T01:02:03Z'));
  try {
    await mount(liveFixture('VALID', 1, false, data => {data.events[0].label = null;}));
    const rendered = textOf(section('P08.session.events'));
    expect(rendered).toContain('LS-20261118');
    expect(rendered).toContain('#172340');
    expect(rendered).toContain('18/11/2026 17:23:40');
    expect(rendered).not.toMatch(/LS-20261119|#080203/);
  } finally {clock.mockRestore();}
});
