/** R6 lifecycle reproduction: actual renderer and production decoder, fake GET only. */
import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Text as NativeText, View } from 'react-native';
import { ThemeProvider } from '../src/theme/ThemeProvider';
import { Page } from '../src/ui/Page';
import { P08HistoryScreen } from '../src/features/history/P08HistoryScreen';
import type { P08State } from '../src/features/history/p08HistoryController';
import type { P08Filters, P08HistoryService, P08Source } from '../src/services/wms/p08Types';
import { P08FilterDialog } from '../src/features/history/P08FilterDialog';
import { createP08MockHistory } from '../src/services/wms/p08History';
import type { ReadClient } from '../src/services/wms/readOnlyClient';
import type { ApiResponse, RequestOptions } from '../src/api/client';
import { event, harness, id } from './fixtures/p08Mock';

let tree: Renderer.ReactTestRenderer | undefined;
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
});

function fixture(source: P08Source, deferDetail = false) {
  const h = harness((body, url) => {
    if (url.pathname.endsWith('/records')) {
      body.data = [event(10, source, 9), event(12, source, 15)];
      body.meta.total = 2;
    }
  });
  const context = h.readContext();
  context.user = { ...context.user!, display_name: 'VIEWER_IS_NOT_THE_EVENT_ACTOR' };
  const retained: { current: P08State | undefined } = { current: undefined };
  const onBack = jest.fn(), onOpenDocument = jest.fn();
  let releaseDetail!: () => void;
  const detailReply = new Promise<void>(resolve => { releaseDetail = resolve; });
  const requests: { path: string; signal?: AbortSignal }[] = [];
  const client: ReadClient = {
    async get<T>(path: string, options?: Omit<RequestOptions, 'path' | 'method'>): Promise<ApiResponse<T>> {
      requests.push({ path, signal: options?.signal });
      if (deferDetail && new URL(path, 'https://mock.invalid').pathname.includes('/history/records/')) await detailReply;
      return h.client.get<T>(path, options);
    },
  };
  const api = createP08MockHistory(h.readContext, client);
  // Mirror AppShell: same API/retained ref, new equal initialFilters on each parent render.
  function Parent({ revision, recordId, entryKey, filters, mode, service }: {
    revision: number; recordId?: string; entryKey?: string;
    filters?: P08Filters; mode?: 'records' | 'summary'; service?: P08HistoryService;
  }) {
    return <ThemeProvider><View testID={'R6.parent.' + revision} style={{ flex: 1 }}>
      <P08HistoryScreen key={entryKey ?? 'general-history'} context={h.readContext()} service={service ?? api} retainedState={retained}
        initialMode={mode ?? 'records'} initialFilters={filters ?? { date_mode: 'ALL', source: 'ALL' }}
        initialRecordId={recordId}
        onBack={onBack} onOpenDocument={onOpenDocument} />
    </View></ThemeProvider>;
  }
  return { h, api, client, retained, onBack, onOpenDocument, Parent, releaseDetail, requests,
    details: () => requests.filter(call => new URL(call.path, 'https://mock.invalid').pathname.includes('/history/records/')) };
}

function rowTargets() {
  const nodes = tree!.root.findAll(node =>
    node.props.accessibilityLabel === 'Xem chi tiết' && typeof node.props.onPress === 'function');
  return nodes.filter((node, index) => nodes.findIndex(other => other.props.onPress === node.props.onPress) === index);
}
function expectReadyRows() {
  const messages = tree!.root.findAllByType(NativeText)
    .map(node => node.props.children).filter((value): value is string => typeof value === 'string');
  expect({ visibleRows: rowTargets().length,
    loading: messages.includes('Đang đọc lịch sử…'),
    errorText: messages.filter(value => /Không tải được|Dữ liệu lịch sử chưa|chưa hợp lệ|Cần xác nhận lại/.test(value)),
  }).toEqual({ visibleRows: 2, loading: false, errorText: [] });
}
async function tapRow(index: number) {
  const rows = rowTargets();
  expect(rows[index]).toBeDefined();
  await act(async () => rows[index].props.onPress());
}
const has = (testID: string) => tree!.root.findAll(node => node.props.testID === testID).length > 0;
const bodyText = () => JSON.stringify(tree!.toJSON());

test.each(['DOCUMENT', 'SCAN'] as const)(
  'R6 equal-filter parent rerender keeps the %s detail owner alive and dispatches both exact row reads', async source => {
    const f = fixture(source), Parent = f.Parent;
    await act(async () => { tree = Renderer.create(<Parent revision={0} />); });
    expectReadyRows();
    expect(tree!.root.findByType(Page).props.title).toBe('Lịch sử');
    expect(f.retained.current).toBeUndefined();
    expect(f.details()).toHaveLength(0);

    await act(async () => tree!.update(<Parent revision={1} />));
    expectReadyRows();
    await tapRow(0);
    // The regression was a still-visible S02 header, but no GET, content, spinner or error.
    expect({
      title: tree!.root.findByType(Page).props.title,
      dispatchedDetailReads: f.details().length,
      detailHero: has('P08.detail.hero'),
      detailInfo: has('P08.detail.info'),
    }).toEqual({ title: 'Chi tiết lịch sử', dispatchedDetailReads: 1, detailHero: true, detailInfo: true });
    const first = new URL(f.details()[0].path, 'https://mock.invalid');
    expect(decodeURIComponent(first.pathname)).toBe('/api/v1/mini-app/history/records/' + source + ':' + id(9));
    expect(first.searchParams.get('activityId')).toBe(source + ':' + id(10));
    expect(first.searchParams.get('warehouse_id')).toBe(id(3));
    expect(bodyText()).not.toContain('VIEWER_IS_NOT_THE_EVENT_ACTOR');
    expect(bodyText()).toContain('Thông tin ghi nhận');

    await act(async () => tree!.root.findByType(Page).props.onBack());
    expect(tree!.root.findByType(Page).props.title).toBe('Lịch sử');
    await tapRow(1);
    expect(f.details()).toHaveLength(2);
    const second = new URL(f.details()[1].path, 'https://mock.invalid');
    expect(decodeURIComponent(second.pathname)).toBe('/api/v1/mini-app/history/records/' + source + ':' + id(15));
    expect(second.searchParams.get('activityId')).toBe(source + ':' + id(12));
    expect(has('P08.detail.info')).toBe(true);
    expect(f.onOpenDocument).not.toHaveBeenCalled();
    expect(f.onBack).not.toHaveBeenCalled();
  },
);

test('R6 equal-filter rerenders during a pending detail read neither replace the owner nor reset it to the list', async () => {
  const f = fixture('DOCUMENT', true), Parent = f.Parent;
  await act(async () => { tree = Renderer.create(<Parent revision={0} />); });
  expectReadyRows();
  await act(async () => tree!.update(<Parent revision={1} />));
  expectReadyRows();
  await tapRow(0);
  expect(f.details()).toHaveLength(1);
  expect(bodyText()).toContain('Đang đọc lịch sử…');
  await act(async () => tree!.update(<Parent revision={2} />));
  expect(tree!.root.findByType(Page).props.title).toBe('Chi tiết lịch sử');
  expect(f.details()).toHaveLength(1);
  expect(f.details()[0].signal?.aborted).toBe(false);
  expect(bodyText()).toContain('Đang đọc lịch sử…');
  await act(async () => f.releaseDetail());
  expect(has('P08.detail.info')).toBe(true);
  await act(async () => tree!.update(<Parent revision={3} />));
  expect(has('P08.detail.info')).toBe(true);
  expect(f.details()).toHaveLength(1);
});

test('R6 a deliberate filter Apply still reads the new query and survives an equal entry-prop rerender', async () => {
  const f = fixture('DOCUMENT'), Parent = f.Parent;
  await act(async () => { tree = Renderer.create(<Parent revision={0} />); });
  expectReadyRows();
  await act(async () => tree!.update(<Parent revision={1} />));
  expectReadyRows();
  await act(async () => tree!.root.findByType(P08FilterDialog).props.onApply({
    date_mode: 'DATE', date: '2026-10-10', source: 'ALL', business: 'ALL',
  }));
  const lists = f.requests.filter(call => new URL(call.path, 'https://mock.invalid').pathname.endsWith('/records'));
  expect(lists).toHaveLength(2);
  const applied = new URL(lists[1].path, 'https://mock.invalid');
  expect(applied.searchParams.get('date_mode')).toBe('DATE');
  expect(applied.searchParams.get('date')).toBe('2026-10-10');
  expect(applied.searchParams.has('cursor')).toBe(false);
  expectReadyRows();
  await act(async () => tree!.update(<Parent revision={2} />));
  expect(tree!.root.findByType(P08FilterDialog).props.filters).toMatchObject({ date_mode: 'DATE', date: '2026-10-10' });
  await tapRow(0);
  expect(has('P08.detail.info')).toBe(true);
  const detail = new URL(f.details()[0].path, 'https://mock.invalid');
  expect(detail.searchParams.has('date')).toBe(false);
  expect(detail.searchParams.has('status')).toBe(false);
});

test('R6 a changed login family aborts and suppresses a late old detail without filling actor from the viewer', async () => {
  const f = fixture('SCAN', true), Parent = f.Parent;
  await act(async () => { tree = Renderer.create(<Parent revision={0} />); });
  expectReadyRows();
  await tapRow(0);
  expect(f.details()).toHaveLength(1);
  const current = f.h.readContext();
  f.h.setContext({ ...current,
    session: { ...current.session!, authSessionId: id(88) },
    user: { ...current.user!, auth_session_id: id(88) },
  });
  await act(async () => tree!.update(<Parent revision={1} />));
  expect(f.details()[0].signal?.aborted).toBe(true);
  await act(async () => f.releaseDetail());
  expect(has('P08.detail.info')).toBe(false);
  expect(bodyText()).not.toContain('VIEWER_IS_NOT_THE_EVENT_ACTOR');
  expect(f.onOpenDocument).not.toHaveBeenCalled();
});

test('R6 unmount aborts its detail and a late response cannot change the retained owner snapshot', async () => {
  const f = fixture('DOCUMENT', true), Parent = f.Parent;
  await act(async () => { tree = Renderer.create(<Parent revision={0} />); });
  expectReadyRows();
  await tapRow(0);
  expect(f.details()).toHaveLength(1);
  await act(async () => tree!.unmount()); tree = undefined;
  expect(f.details()[0].signal?.aborted).toBe(true);
  const saved = JSON.stringify(f.retained.current);
  await act(async () => f.releaseDetail());
  expect(JSON.stringify(f.retained.current)).toBe(saved);
  expect(f.onOpenDocument).not.toHaveBeenCalled();
});

test('R6 a true keyed parent-record intent replaces and aborts the old pending detail without guessing a selected activity', async () => {
  const f = fixture('DOCUMENT', true), Parent = f.Parent;
  await act(async () => { tree = Renderer.create(<Parent revision={0} />); });
  expectReadyRows();
  await tapRow(0);
  expect(f.details()).toHaveLength(1);
  const target = 'DOCUMENT:' + id(77);
  // AppShell keys genuine read-owner route changes; equivalent prop rerenders keep that key.
  await act(async () => tree!.update(<Parent revision={1} entryKey={target} recordId={target} />));
  expect(f.details()).toHaveLength(2);
  expect(f.details()[0].signal?.aborted).toBe(true);
  const next = new URL(f.details()[1].path, 'https://mock.invalid');
  expect(decodeURIComponent(next.pathname)).toBe('/api/v1/mini-app/history/records/' + target);
  expect(next.searchParams.has('activityId')).toBe(false);
  await act(async () => f.releaseDetail());
  expect(has('P08.detail.info')).toBe(true);
  expect(bodyText()).toContain('Chưa chọn hoạt động');
  expect(f.onOpenDocument).not.toHaveBeenCalled();
});

test('R6 a real initial filter intent reads the new query instead of restoring old seeded metadata', async () => {
  const f = fixture('DOCUMENT'), Parent = f.Parent;
  await act(async () => { tree = Renderer.create(<Parent revision={0} />); });
  expectReadyRows();
  await act(async () => tree!.root.findByType(Page).props.onScrollPositionChange(120));
  expect(f.retained.current?.current.meta).toBeDefined();
  await act(async () => tree!.update(<Parent revision={1}
    filters={{ date_mode: 'DATE', date: '2026-10-10', source: 'ALL', business: 'ALL', keyword: 'mock' }} />));
  const lists = f.requests.filter(call => new URL(call.path, 'https://mock.invalid').pathname.endsWith('/records'));
  expect(lists).toHaveLength(2);
  const query = new URL(lists[1].path, 'https://mock.invalid').searchParams;
  expect(query.get('date_mode')).toBe('DATE');
  expect(query.get('date')).toBe('2026-10-10');
  expect(query.get('keyword')).toBe('mock');
  expect(query.has('cursor')).toBe(false);
  expect(tree!.root.findByType(P08FilterDialog).props.filters).toMatchObject({ date_mode: 'DATE', date: '2026-10-10', keyword: 'mock' });
  expectReadyRows();
});

test('R6 a real initial mode intent opens summary even when an old list seed has metadata', async () => {
  const f = fixture('DOCUMENT'), Parent = f.Parent;
  await act(async () => { tree = Renderer.create(<Parent revision={0} />); });
  expectReadyRows();
  await act(async () => tree!.root.findByType(Page).props.onScrollPositionChange(120));
  await act(async () => tree!.update(<Parent revision={1} mode="summary" />));
  expect(f.requests.filter(call => new URL(call.path, 'https://mock.invalid').pathname.endsWith('/summary'))).toHaveLength(1);
  expect(tree!.root.findByType(Page).props.title).toBe('Hoạt động theo ngày');
  expect(tree!.root.findByType(P08FilterDialog).props.isSummary).toBe(true);
});

test('R6 a real initial parent ID intent cannot reuse a different seeded detail with metadata', async () => {
  const f = fixture('DOCUMENT'), Parent = f.Parent;
  const first = 'DOCUMENT:' + id(9), second = 'DOCUMENT:' + id(77);
  await act(async () => { tree = Renderer.create(<Parent revision={0} recordId={first} />); });
  expect(has('P08.detail.info')).toBe(true);
  await act(async () => tree!.root.findByType(Page).props.onScrollPositionChange(80));
  expect(f.retained.current?.current.recordId).toBe(first);
  await act(async () => tree!.update(<Parent revision={1} recordId={second} />));
  expect(f.details()).toHaveLength(2);
  const next = new URL(f.details()[1].path, 'https://mock.invalid');
  expect(decodeURIComponent(next.pathname)).toBe('/api/v1/mini-app/history/records/' + second);
  expect(next.searchParams.has('activityId')).toBe(false);
  expect(has('P08.detail.info')).toBe(true);
  await act(async () => tree!.root.findByType(Page).props.onScrollPositionChange(0));
  expect(f.retained.current?.current.recordId).toBe(second);
});

test('R6 a replacement controller publishes its valid seeded snapshot instead of leaving stale list React state', async () => {
  const f = fixture('DOCUMENT'), Parent = f.Parent;
  await act(async () => { tree = Renderer.create(<Parent revision={0} />); });
  expectReadyRows();
  await tapRow(0);
  expect(has('P08.detail.info')).toBe(true);
  await act(async () => tree!.root.findByType(Page).props.onScrollPositionChange(80));
  expect(f.retained.current?.current.panel).toBe('S02');
  await act(async () => tree!.root.findByType(Page).props.onBack());
  expectReadyRows();
  expect(f.retained.current?.current.panel).toBe('S02');
  expect(f.retained.current?.current.meta).toBeDefined();
  const replacement = createP08MockHistory(f.h.readContext, f.client);
  await act(async () => tree!.update(<Parent revision={1} service={replacement} />));
  expect(tree!.root.findByType(Page).props.title).toBe('Chi tiết lịch sử');
  expect(has('P08.detail.info')).toBe(true);
  expect(f.details()).toHaveLength(1);
  expect(f.onOpenDocument).not.toHaveBeenCalled();
});

test('R6 a loaded keyed old-record to new-target route does not let retained metadata ignore the requested parent', async () => {
  const f = fixture('DOCUMENT'), Parent = f.Parent;
  await act(async () => { tree = Renderer.create(<Parent revision={0} />); });
  expectReadyRows();
  await tapRow(0);
  expect(has('P08.detail.info')).toBe(true);
  await act(async () => tree!.root.findByType(Page).props.onScrollPositionChange(80));
  expect(f.retained.current?.current.recordId).toBe('DOCUMENT:' + id(9));
  const target = 'DOCUMENT:' + id(77);
  await act(async () => tree!.update(<Parent revision={1} entryKey={target} recordId={target} />));
  expect(f.details()).toHaveLength(2);
  const requested = new URL(f.details()[1].path, 'https://mock.invalid');
  expect(decodeURIComponent(requested.pathname)).toBe('/api/v1/mini-app/history/records/' + target);
  expect(requested.searchParams.has('activityId')).toBe(false);
  expect(has('P08.detail.info')).toBe(true);
  await act(async () => tree!.root.findByType(Page).props.onScrollPositionChange(0));
  expect(f.retained.current?.current.recordId).toBe(target);
  expect(f.onOpenDocument).not.toHaveBeenCalled();
});
