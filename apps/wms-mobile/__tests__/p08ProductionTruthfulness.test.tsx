/** Component/mock HTTP regression checks only; never live web/USB acceptance. */
import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {P08HistoryScreen} from '../src/features/history/P08HistoryScreen';
import {ThemeProvider} from '../src/theme/ThemeProvider';
import {Button} from '../src/ui/Button';
import {FilterChipRow} from '../src/ui/FilterChipRow';
import {AppError} from '../src/errors/AppError';
import {context, event, harness, id} from './fixtures/p08Mock';

let tree: Renderer.ReactTestRenderer | undefined;
const textOf = (node: any): string =>
  typeof node === 'string' || typeof node === 'number'
    ? String(node)
    : Array.isArray(node)
    ? node.map(textOf).join('|')
    : textOf(node?.children ?? '');
const text = () => textOf(tree!.toJSON());
const section = (testID: string) => {
  const node = tree!.root.findAll(n => n.props.testID === testID)[0];
  expect(node).toBeDefined();
  return textOf(node);
};
async function press(label: string) {
  await act(async () => {
    const button = tree!.root.findAllByType(Button).find(n => n.props.label === label) ??
      tree!.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function')[0];
    expect(button).toBeDefined();
    button.props.onPress();
  });
}
async function timeline() {
  await act(async () => tree!.root.findAllByType(FilterChipRow)
    .find(n => n.props.chips[0]?.key === 'info')!.props.onSelect('timeline'));
}
async function mount(h = harness(), token = 'ordinary-test-token-not-a-credential', initialRecordId?: string) {
  const c = context();
  c.session = {...c.session!, accessToken: token};
  c.user = {...c.user!, display_name: 'VIEWER_NOT_EVENT_ACTOR', name: 'VIEWER_ALIAS'};
  h.setContext(c);
  await act(async () => {
    tree = Renderer.create(<ThemeProvider><P08HistoryScreen context={c} service={h.api}
      initialRecordId={initialRecordId} onBack={() => {}} onOpenDocument={() => {}} /></ThemeProvider>);
  });
  if (!initialRecordId) await press('Xem chi tiết');
  return h;
}
afterEach(async () => {
  await act(async () => tree?.unmount());
  tree = undefined;
});

test.each(['ordinary-test-token-not-a-credential', 'mock-http-access-not-a-credential'])(
  'missing actor stays unknown for token %s in info and timeline', async token => {
    await mount(harness(), token);
    expect(section('P08.detail.info')).toContain('Người thao tác|—');
    await timeline();
    expect(text()).not.toMatch(/VIEWER_NOT_EVENT_ACTOR|VIEWER_ALIAS|Minh Anh|Quản trị viên/);
    expect(text()).not.toMatch(/Tạo phiếu|Quét mã sản phẩm|Kiểm tra phiếu|Gửi phiếu lên Web|Đã ghi sổ/);
  },
);

test('selected actor and each timeline actor remain attached to their own events', async () => {
  await mount(harness((body, url) => {
    if (/\/records\//.test(url.pathname)) {
      body.data.selectedActivity.actorName = 'Selected operator';
      body.data.events = [
        {...event(10), actorName: 'First operator', action: 'CREATE'},
        {...event(11), actorName: null, action: 'CHECK', time: null, timeStatus: 'NOT_RECORDED'},
        {...event(12), actorName: 'Last operator', action: 'POST'},
      ];
    }
  }));
  expect(section('P08.detail.info')).toContain('Selected operator');
  await timeline();
  const value = text();
  expect(value).toContain('First operator');
  expect(value).toContain('Last operator');
  expect(value).not.toContain('Selected operator');
  expect(value).not.toContain('VIEWER_NOT_EVENT_ACTOR');
  expect(value).toContain('Chưa ghi nhận');
});

test.each(['   ', {display_name: 'UNVERIFIED_OBJECT_ACTOR'}])(
  'malformed or blank actor does not become a display name: %p', async actorName => {
    await mount(harness((body, url) => {
      if (/\/records\//.test(url.pathname)) body.data.selectedActivity.actorName = actorName;
    }));
    expect(section('P08.detail.info')).toContain('Người thao tác|—');
    expect(text()).not.toContain('UNVERIFIED_OBJECT_ACTOR');
  },
);

test('unselected parent does not borrow actor, time, note, status or session from a paged event', async () => {
  await mount(harness((body, url) => {
    if (/\/records\//.test(url.pathname)) body.data.events = [{
      ...event(10), actorName: 'PAGED_ACTOR', note: 'PAGED_NOTE', scanSessionId: id(44),
    }];
  }), undefined, 'DOCUMENT:' + id(9));
  expect(section('P08.detail.info')).toContain('Người thao tác|—');
  expect(section('P08.detail.info')).toContain('Chưa ghi nhận');
  expect(text()).not.toMatch(/PAGED_ACTOR|PAGED_NOTE|Phiếu đã gửi/);
  expect(tree!.root.findAllByType(Button).some(n => n.props.label === 'Xem phiên quét')).toBe(false);
});

test('a selected activity is not represented as the latest activity of the parent', async () => {
  await mount(harness((body, url) => {
    if (/\/records\//.test(url.pathname)) body.data.selectedActivity.action = 'REPAIR';
  }));
  expect(section('P08.detail.latest')).not.toContain('Sửa chữa');
  expect(section('P08.detail.latest')).toContain('1');
  expect(section('P08.detail.latest')).toContain('hoạt động đã tải');
});

test('empty timeline does not synthesize completed milestones or current timestamps', async () => {
  await mount(harness((body, url) => {
    if (/\/records\//.test(url.pathname)) body.data.events = [];
  }));
  await timeline();
  expect(text()).toContain('Chưa có hoạt động được ghi nhận');
  expect(text()).not.toMatch(/Tạo phiếu|Quét mã sản phẩm|Kiểm tra phiếu|Gửi phiếu lên Web/);
});

test('a document UUID alone does not establish a scan session', async () => {
  const h = await mount();
  expect(tree!.root.findAllByType(Button).some(n => n.props.label === 'Xem phiên quét')).toBe(false);
  expect(h.calls.some(c => c.path.includes('/scan-sessions/'))).toBe(false);
});

test('explicit selected-event scan session uses its canonical ID and batch response', async () => {
  const h = await mount(harness((body, url) => {
    if (/\/records\//.test(url.pathname)) body.data.selectedActivity.scanSessionId = id(44);
    if (url.pathname.includes('/scan-sessions/')) {
      Object.assign(body.data, {total: 27, accepted: 21, duplicate: 4, other: 2,
        statusTotals: {ACCEPTED: 21, DUPLICATE: 4, REJECTED: 2}});
      body.meta.total = 27;
      body.data.events[0].actorName = 'Batch event operator';
    }
  }));
  await press('Xem phiên quét');
  expect(h.calls.filter(c => c.path.includes('/scan-sessions/')).map(c => new URL(c.path, 'https://test.invalid').pathname))
    .toEqual(['/api/v1/mini-app/history/scan-sessions/' + id(44)]);
  const batch = section('P08.session.detail');
  expect(batch).toContain('27');
  expect(batch).toContain('21');
  expect(batch).toContain('4');
  expect(batch).toContain('2');
  expect(batch).toContain('Batch event operator');
  expect(text()).not.toMatch(/Minh Anh|HN12345|XP-420B|09\/09\/2026|Hoàn thành|VIEWER_NOT_EVENT_ACTOR|Kho Hoa Nam/);
});

test('an authoritative empty batch has zero counts and no fixture codes or completion claim', async () => {
  await mount(harness((body, url) => {
    if (url.pathname.endsWith('/records')) body.data = [event(10, 'SCAN', 9)];
    if (url.pathname.includes('/scan-sessions/')) {
      Object.assign(body.data, {total: 0, accepted: 0, duplicate: 0, other: 0, statusTotals: {}, events: []});
      body.meta.total = 0;
    }
  }));
  await press('Xem phiên quét');
  expect(section('P08.session.detail')).toContain('Chưa có hoạt động được ghi nhận');
  expect(text()).not.toMatch(/Minh Anh|HN12345|XP-420B|Hoàn thành|Kho Hoa Nam/);
});

test.each([404, 503])('S03 read %s is visible without static data and retry reads the same batch', async status => {
  let fail = true;
  const h = await mount(harness((body, url) => {
    if (url.pathname.endsWith('/records')) body.data = [event(10, 'SCAN', 9)];
    if (fail && url.pathname.includes('/scan-sessions/')) throw new AppError({kind: 'http', status, message: 'Batch unavailable'});
  }));
  await press('Xem phiên quét');
  expect(text()).toContain(status === 404 ? 'Không tìm thấy đúng định danh' : 'Không tải được lịch sử');
  expect(tree!.root.findAllByType(Button).some(n => n.props.label === 'Thử lại')).toBe(true);
  expect(text()).not.toMatch(/Minh Anh|HN12345|XP-420B|Hoàn thành/);
  expect(tree!.root.findAll(n => n.props.testID === 'P08.session.detail')).toHaveLength(0);
  fail = false;
  await press('Thử lại');
  expect(section('P08.session.detail')).toContain('Tổng lượt quét|3');
  expect(text()).not.toContain('Không tải được lịch sử');
  expect(h.calls.filter(call => call.path.includes('/scan-sessions/')).map(call => new URL(call.path, 'https://test.invalid').pathname))
    .toEqual(Array(2).fill('/api/v1/mini-app/history/scan-sessions/' + id(9)));
});

test('S02 read 503 shows failure instead of invented actor/event and retry opens the selected event', async () => {
  let fail = true;
  await mount(harness((_body, url) => {
    if (fail && /\/records\//.test(url.pathname)) throw new AppError({kind: 'http', status: 503, message: 'Detail unavailable'});
  }));
  expect(text()).toContain('Không tải được lịch sử');
  expect(tree!.root.findAll(n => n.props.testID === 'P08.detail.info')).toHaveLength(0);
  expect(text()).not.toMatch(/Minh Anh|VIEWER_NOT_EVENT_ACTOR/);
  fail = false;
  await press('Thử lại');
  expect(section('P08.detail.info')).toContain('Người thao tác|—');
  expect(text()).not.toContain('Không tải được lịch sử');
});
