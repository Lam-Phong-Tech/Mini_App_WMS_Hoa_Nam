import { createP12Controller, initialFilters } from '../src/features/documents/p12/controller';
import { parseStockDetail } from '../src/features/documents/p12/contract';
import * as m from './fixtures/p12Protocol';

const document = (status = 'SCANNING', n = 10) => parseStockDetail(m.detail({ ...m.stock('inbound', n), status }), 'inbound', m.id(n), m.warehouse);
const page = (items, total = items.length, number = 1, perPage = 20) => ({
  items, meta: m.timestampMeta(), paging: { total, page: number, perPage, lastPage: Math.max(1, Math.ceil(total / perPage)), hasMore: number * perPage < total, mode: 'OFFSET' },
});
function fixture() {
  const api = {
    scopeKey: () => 'owner',
    mixed: jest.fn(async () => page([document()])),
    list: jest.fn(async () => page([document()])),
    normalize: (_type, value) => value,
    detail: jest.fn(async () => document()),
    files: jest.fn(async () => page([])),
    revalidateScope: async () => true,
  };
  const controller = createP12Controller(api);
  return { api, controller };
}

test('Web approval updates an open detail and its events without changing panel/tab/scroll', async () => {
  const { api, controller: c } = fixture();
  await c.open('inbound', m.business, 'events');
  c.scroll(m.business + ':events', 140);
  api.detail.mockResolvedValue(document('POSTED'));
  const statuses = [];
  c.subscribe(() => statuses.push(c.snapshot().detail.status));
  await c.refresh();
  expect(c.snapshot().detail.data.p12.status.canonical).toBe('POSTED');
  expect(c.snapshot()).toMatchObject({ panel: 2, tab: 'events', scroll: { [m.business + ':events']: 140 } });
  expect(statuses).not.toContain('loading');
  c.dispose();
});

test('refreshes all loaded pages atomically and removes a Web-processed queue row', async () => {
  const { api, controller: c } = fixture();
  const first = Array.from({ length: 20 }, (_, n) => document('SCANNING', n + 10));
  const second = Array.from({ length: 5 }, (_, n) => document('SCANNING', n + 30));
  api.list.mockImplementation(async (_source, q) => page(q.page === 1 ? first : second, 25, q.page));
  await c.stockQueue('inbound');
  await c.more();
  c.scroll('list', 800);
  api.list.mockImplementation(async (_source, q) => page(q.page === 1 ? [...first.slice(1), second[0]] : second.slice(1), 24, q.page));
  await c.refresh();
  const state = c.snapshot();
  expect(state.list.data.items).toHaveLength(24);
  expect(state.list.data.items.some(d => d.id === m.business)).toBe(false);
  expect(state.list.data.paging.page).toBe(2);
  expect(state.stockQueue).toBe('inbound');
  expect(state.scroll.list).toBe(800);
  expect(api.list.mock.calls.at(-1)[1]).toMatchObject({ status: 'WAITING_APPROVAL', page: 2 });
  c.dispose();
});

test('revalidates the retained list on return from detail, without clearing filters', async () => {
  const { api, controller: c } = fixture();
  await c.filters({ ...initialFilters(), source: 'inbound', q: 'PN' });
  await c.open('inbound', m.business);
  c.back();
  expect(c.snapshot().listNeedsRefresh).toBe(true);
  await c.resumeList();
  expect(api.list).toHaveBeenCalledTimes(2);
  expect(c.snapshot().filters.q).toBe('PN');
  c.dispose();
});

test('does not refresh a create form or an uncommitted search', async () => {
  const { api, controller: c } = fixture();
  await c.load();
  c.create();
  c.draft({ supplierId: 'supplier', supplierName: 'NCC', note: 'unsaved' });
  await c.refresh();
  expect(c.snapshot().createDraft.note).toBe('unsaved');
  expect(api.mixed).toHaveBeenCalledTimes(1);
  c.back();
  c.previewQuery('new query');
  await c.refresh();
  expect(api.mixed).toHaveBeenCalledTimes(1);
  c.dispose();
});

test('aborted background reads cannot publish a late reply', async () => {
  const { api, controller: c } = fixture();
  await c.open('inbound', m.business);
  let finish;
  api.detail.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  const abort = new AbortController();
  const pending = c.refresh(abort.signal);
  abort.abort();
  finish(document('POSTED'));
  await pending;
  expect(c.snapshot().detail.data.p12.status.canonical).toBe('SCANNING');
  c.dispose();
});

test('permission loss conceals previous detail; transient errors retain it with an error', async () => {
  const { api, controller: c } = fixture();
  await c.open('inbound', m.business);
  api.detail.mockRejectedValueOnce(new Error('Network unavailable'));
  await c.refresh();
  expect(c.snapshot().detail.data).toBeDefined();
  expect(c.snapshot().detail.error).toBe('Network unavailable');
  api.detail.mockRejectedValueOnce(Object.assign(new Error('Forbidden'), { status: 403 }));
  await c.refresh();
  expect(c.snapshot().detail.data).toBeUndefined();
  expect(c.snapshot().requiresScopeRevalidation).toBe(true);
  c.dispose();
});

test('changing scan filter cancels the old refresh before reading the new filter', async () => {
  const { api, controller: c } = fixture();
  api.scans = jest.fn(async (_type, _id, q) => page([{ id: q.status }]));
  await c.open('inbound', m.business, 'products');
  let finish;
  let oldSignal;
  api.scans.mockImplementationOnce((_type, _id, _query, signal) => {
    oldSignal = signal;
    return new Promise(resolve => { finish = resolve; });
  });
  const old = c.child('products');
  await c.scanFilter('REMOVED');
  finish(page([{ id: 'stale-ACTIVE' }]));
  await old;
  expect(oldSignal.aborted).toBe(true);
  expect(c.snapshot().scans.data.items).toEqual([{ id: 'REMOVED' }]);
  c.dispose();
});
