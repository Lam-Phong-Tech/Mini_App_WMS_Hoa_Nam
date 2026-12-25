import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {AppProviders} from '../src/app/App';
import {Button} from '../src/ui/Button';
import {P12Screen} from '../src/features/documents/p12/P12Screen';
import {createP12Controller, initialFilters} from '../src/features/documents/p12/controller';
import {createP12Service, type P12Service} from '../src/features/documents/p12/service';
import {mixedQuery, parseMixed, type MixedPage} from '../src/features/documents/p12/mixed';
import {parseStockDetail, type Query} from '../src/features/documents/p12/contract';
import {documentPartnerLabel} from '../src/features/documents/p12/presentation';
import {clearSession, setSession} from '../src/auth/session';
import {createMemoryBackend, createStorage, setAppStorageForTesting} from '../src/storage/storage';
import * as m from './fixtures/p12Protocol';
import * as mixed from './fixtures/p12Mixed';

const recordedName = 'Nhà cung cấp đúng theo phiếu';
const cleanups: Array<() => void> = [];
let tree: Renderer.ReactTestRenderer | undefined;
function deferred<T>(fallback: T) {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => {resolve = done;});
  cleanups.push(() => resolve(fallback));
  return {promise, resolve};
}
const user = () => ({id: m.actor, auth_session_id: m.session, active_warehouse_id: m.warehouse,
  warehouse_context: {status: 'READY' as const},
  available_warehouses: [{warehouse_id: m.warehouse, status: 'ACTIVE', name: 'Kho kiểm thử'}],
  permissions: m.context().rights});
function missingPartner() {
  const row = mixed.row();
  row.partner = {...row.partner, display_name: null, availability: 'NOT_RECORDED'};
  return row;
}
function detailBody() {
  const body = m.detail();
  body.data.partner = {
    role: 'SUPPLIER', display_name: recordedName, redacted: false,
    availability: 'RECORDED', source: 'mini_app_inbound_record_metadata',
    supplier_snapshot: {status: 'SNAPSHOT_RECORDED', id: m.supplierId, name: recordedName,
      name_status: 'SNAPSHOT_RECORDED', version: 1, recorded_at: '2026-11-03T19:16:58Z',
      source: 'mini_app_inbound_record_metadata'},
    provenance: {contract: 'p12-partner-snapshot-v1', revision: 'p12-partner-snapshot-r1-20261104',
      document_id: m.business, warehouse_id: m.warehouse, document_version: 3,
      semantics: 'RECORD_SNAPSHOT_NOT_DOCUMENT_TITLE_OR_CURRENT_DIRECTORY'},
  };
  return body;
}
function serviceFixture(more = false, skipHydration = false) {
  const transport = m.mockTransport();
  const gate = deferred<void>(undefined);
  let details = 0;
  const rows = [missingPartner(), ...(more ? Array.from({length: 20}, (_, n) =>
    mixed.row('OUTBOUND', n + 100, '2026-10-09T00:00:00.000000Z')) : [])];
  const routes = transport.control.replace as Record<string, (query: Query) => unknown>;
  routes['/api/v1/mini-app/documents'] = (q: Query) =>
    m.response(mixed.response(q, rows), 200, {'X-Content-Type-Options': 'nosniff', Vary: 'Authorization'});
  routes['/api/v1/mini-app/inbound-documents/' + m.business] = async () => {
    if (++details === 1) await gate.promise;
    return m.response(detailBody());
  };
  const client = {async get(path: string, options: any = {}) {
    const response = await transport.request('https://p12.invalid' + path + '?' + new URLSearchParams(options.query ?? {}),
      {method: 'GET', headers: {Authorization: 'Bearer offline', ...options.headers}, signal: options.signal});
    return {status: response.status, data: await response.json(), header: (name: string) => response.headers.get(name)};
  }};
  const api = createP12Service(() => ({user: user()}), {client, origin: 'https://p12.invalid',
    skipMixedInboundPartnerHydration: skipHydration});
  return {api, transport, gate};
}
function basePage(): MixedPage {
  const q = mixedQuery({warehouse_id: m.warehouse});
  return parseMixed(mixed.response(q, [missingPartner()]), q, m.context(), 'https://p12.invalid');
}
function namedPage(base: MixedPage): MixedPage {
  return {...base, items: base.items.map(row => ({...row, source: {...row.source,
    partner: {display_name: recordedName, redacted: false, availability: 'RECORDED'}}}))};
}
function controllerFixture() {
  const {api: original} = serviceFixture();
  const base = basePage();
  let owner = 'owner';
  const calls: Array<{query: Query; signal?: AbortSignal; publish?: (page: MixedPage) => void;
    finish: ReturnType<typeof deferred<MixedPage>>}> = [];
  const api = {...original, scopeKey: () => owner,
    detail: jest.fn(async () => parseStockDetail(detailBody(), 'inbound', m.business, m.warehouse)),
    mixed: jest.fn((query: Query = {}, signal?: AbortSignal, publish?: (page: MixedPage) => void) => {
      const finish = deferred(base);
      calls.push({query, signal, publish, finish});
      return finish.promise;
    })} as P12Service;
  const controller = createP12Controller(api);
  cleanups.push(() => controller.dispose());
  return {api, controller, calls, base, changeOwner: () => {owner = 'other-owner';}};
}
beforeEach(() => {
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  clearSession();
  setSession({accessToken: 'offline', userId: m.actor, authSessionId: m.session, activeWarehouseId: m.warehouse});
});
afterEach(async () => {
  await act(async () => {
    tree?.unmount(); tree = undefined;
    for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  });
  clearSession();
});

test('service publishes parsed owned base rows before the unchanged metadata chain finishes', async () => {
  const {api, transport, gate} = serviceFixture();
  let preview: MixedPage | undefined;
  let settled = false;
  const read = (api.mixed as (q?: Query, signal?: AbortSignal, publish?: (page: MixedPage) => void) => Promise<MixedPage>)(
    {}, undefined, page => {preview = page;});
  void read.then(() => {settled = true;}, () => undefined);
  await act(async () => {});
  expect(preview?.items[0]).toMatchObject({id: m.business, warehouseId: m.warehouse, type: 'inbound'});
  expect(settled).toBe(false);
  expect(documentPartnerLabel(preview!.items[0])).not.toBe(recordedName);
  expect(transport.calls.some((call: any) => call.path.endsWith('/inbound-documents/' + m.business))).toBe(true);
  gate.resolve();
  const final = await read;
  expect(documentPartnerLabel(final.items[0])).toBe(recordedName);
  expect(final.paging).toEqual(preview!.paging);
  expect(transport.calls.every((call: any) => call.method === 'GET')).toBe(true);
});

test('default service callers still await enrichment and Home opt-out still performs only the aggregate read', async () => {
  const normal = serviceFixture();
  let settled = false;
  const read = normal.api.mixed();
  void read.then(() => {settled = true;}, () => undefined);
  await act(async () => {});
  expect(settled).toBe(false);
  normal.gate.resolve();
  expect(documentPartnerLabel((await read).items[0])).toBe(recordedName);
  const home = serviceFixture(false, true);
  expect((await home.api.mixed()).items[0].id).toBe(m.business);
  expect(home.transport.calls.map((call: any) => call.path)).toEqual(['/api/v1/mini-app/documents']);
});

test('initial base rows render with truthful pending metadata and disabled pagination, then retain final partner names', async () => {
  const {api, gate} = serviceFixture(true);
  await act(async () => {tree = Renderer.create(<AppProviders><P12Screen user={user()} service={api}
    onBack={() => {}} onOwnerIntent={() => {}}/></AppProviders>);});
  expect(tree!.root.findAllByProps({testID: 'P12.document-row'}).length).toBeGreaterThan(0);
  expect(JSON.stringify(tree!.toJSON())).toContain('Đang cập nhật thông tin đối tác…');
  expect(JSON.stringify(tree!.toJSON())).not.toContain(recordedName);
  const more = () => tree!.root.findAllByType(Button).find(node => node.props.accessibilityLabel === 'Tải thêm chứng từ');
  expect(more()?.props.disabled).toBe(true);
  await act(async () => gate.resolve());
  expect(JSON.stringify(tree!.toJSON())).toContain(recordedName);
  expect(JSON.stringify(tree!.toJSON())).not.toContain('Đang cập nhật thông tin đối tác…');
  expect(more()?.props.disabled).toBe(false);
});

test('a base-row open uses the canonical owner detail GET while list enrichment is still pending', async () => {
  const {api, transport} = serviceFixture();
  await act(async () => {tree = Renderer.create(<AppProviders><P12Screen user={user()} service={api}
    onBack={() => {}} onOwnerIntent={() => {}}/></AppProviders>);});
  const row = tree!.root.findAll(node => node.props.testID === 'P12.document-row' && typeof node.props.onPress === 'function')[0];
  expect(row).toBeDefined();
  await act(async () => row.props.onPress());
  const ownerReads = transport.calls.filter((call: any) => call.path === '/api/v1/mini-app/inbound-documents/' + m.business);
  expect(ownerReads).toHaveLength(2);
  expect(ownerReads[1]).toMatchObject({method: 'GET', query: {}, hasBearer: true});
  expect(ownerReads[1].signal.aborted).toBe(false);
  expect(JSON.stringify(tree!.toJSON())).toContain(recordedName);
});

test.each(['filter', 'scope'] as const)('a late base callback cannot restore the old %s preview', async reason => {
  const {controller, calls, base, changeOwner} = controllerFixture();
  const first = controller.load();
  calls[0].publish?.(base);
  expect(controller.snapshot().list).toMatchObject({status: 'loading', hydrating: true});
  if (reason === 'filter') void controller.filters({...initialFilters(), q: 'new query'});
  else {changeOwner(); controller.invalidate();}
  calls[0].publish?.(base);
  calls[0].finish.resolve(namedPage(base));
  await first;
  expect(controller.snapshot().list.data).toBeUndefined();
});

test.each(['rows-exceed-total', 'empty-with-positive-total'] as const)('invalid initial base count %s is rejected before presentation', async reason => {
  const {api, controller, base} = controllerFixture();
  const invalid = {...base, items: reason === 'empty-with-positive-total' ? [] : base.items,
    paging: {...base.paging, total: reason === 'rows-exceed-total' ? 0 : 2}};
  const seen: unknown[] = [];
  controller.subscribe(() => {seen.push(controller.snapshot().list.data);});
  (api.mixed as jest.Mock).mockImplementation(async (_q, _signal, publish) => {publish?.(invalid); return base;});
  expect(await controller.load()).toBe(false);
  expect(controller.snapshot().list).toMatchObject({status: 'error', code: 'P12_LIST_COUNT_MISMATCH'});
  expect(seen.every(value => value === undefined)).toBe(true);
});

test('append has no preview publisher and preserves the normal cursor merge until final metadata arrives', async () => {
  const {controller, calls, base} = controllerFixture();
  const first = {...base, paging: {...base.paging, total: 2, hasMore: true, nextCursor: 'next-page'}};
  const initial = controller.load(); calls[0].publish?.(first); calls[0].finish.resolve(first); await initial;
  const pending = controller.more();
  expect(calls[1].publish).toBeUndefined();
  expect(controller.snapshot().list.data?.items).toEqual(first.items);
  expect(controller.snapshot().list.hydrating).toBeUndefined();
  const next = {...base, items: [{...base.items[0], id: m.id(13), rowKey: 'INBOUND:' + m.id(13),
    createdAt: '2026-10-09T00:00:00.000000Z'}], paging: {...base.paging, total: 2}};
  calls[1].finish.resolve(next); expect(await pending).toBe(true);
  expect(controller.snapshot().list.data?.items).toHaveLength(2);
});

test('background refresh never publishes a base page while metadata is pending', async () => {
  const {controller, calls, base} = controllerFixture();
  const initial = controller.load(); calls[0].finish.resolve(base); await initial;
  const pending = controller.refresh();
  expect(calls[1].publish).toBeUndefined();
  expect(controller.snapshot().list).toMatchObject({status: 'ready', data: base});
  calls[1].finish.resolve(namedPage(base)); expect(await pending).toBe(true);
  expect(documentPartnerLabel(controller.snapshot().list.data!.items[0])).toBe(recordedName);
});

test('opening detail cancels a base preview and back restarts its metadata without leaving loading or enabling pagination', async () => {
  const {controller, calls, base} = controllerFixture();
  const initial = controller.load(); calls[0].publish?.(base);
  expect(controller.snapshot().list).toMatchObject({status: 'loading', hydrating: true});
  await controller.open('inbound', m.business);
  expect(calls[0].signal?.aborted).toBe(true);
  expect(controller.snapshot().detail.status).toBe('ready');
  controller.back();
  const resumed = controller.resumeList();
  expect(calls).toHaveLength(2);
  expect(calls[1].publish).toBeUndefined();
  expect(controller.snapshot().list.hydrating).toBe(true);
  expect(await controller.more()).toBe(false);
  calls[1].finish.resolve(namedPage(base)); expect(await resumed).toBe(true);
  calls[0].finish.resolve(base); await initial;
  expect(controller.snapshot().list.status).toBe('ready');
  expect(controller.snapshot().list.hydrating).toBeUndefined();
  expect(documentPartnerLabel(controller.snapshot().list.data!.items[0])).toBe(recordedName);
});
