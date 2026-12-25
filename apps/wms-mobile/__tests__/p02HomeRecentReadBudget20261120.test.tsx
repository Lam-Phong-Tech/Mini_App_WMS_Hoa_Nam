/** Offline public transport fixtures. No runtime/API performance claims. */
import {apiClient, type ApiResponse, type RequestOptions} from '../src/api/client';
import {clearSession, setSession} from '../src/auth/session';
import {createP12Service} from '../src/features/documents/p12/service';
import {fetchHomeRecentDocuments} from '../src/features/home/homeDocuments';
import type {CurrentUser} from '../src/services/wms/types';
import {createMemoryBackend, createStorage, setAppStorageForTesting} from '../src/storage/storage';
import * as protocol from './fixtures/p12Protocol';
import * as mixed from './fixtures/p12Mixed';

type Options = Omit<RequestOptions, 'path' | 'method'>;
const path = '/api/v1/mini-app/documents';
const detailPath = '/api/v1/mini-app/inbound-documents/' + protocol.business;
const supplierPath = '/api/v1/mini-app/inbound/suppliers';
const origin = 'https://p12.invalid';
const user = (): CurrentUser => ({id: protocol.actor, auth_session_id: protocol.session,
  active_warehouse_id: protocol.warehouse, warehouse_scope_ids: [protocol.warehouse],
  warehouse_context: {status: 'READY'},
  available_warehouses: [{warehouse_id: protocol.warehouse, status: 'ACTIVE'}],
  permissions: protocol.context().rights,
});
function rows() {
  const inbound = mixed.row('INBOUND', 10, '2026-10-10T00:00:00.000000Z');
  // A legacy list lacks an owner supplier label. Default P12 must still hydrate it.
  inbound.partner.display_name = inbound.document_no;
  return [mixed.row('OUTBOUND', 11, '2026-10-11T00:00:00.000000Z'), inbound,
    mixed.row('WARRANTY', 12, '2026-10-09T00:00:00.000000Z')];
}
function harness() {
  const calls: {path: string; options?: Options}[] = [];
  let account = user();
  let cacheControl = 'private, no-store';
  let bodyOverride: ((body: ReturnType<typeof mixed.response>) => unknown) | undefined;
  let beforeReply: (() => void | Promise<void>) | undefined;
  const client = {async get<T>(requested: string, options?: Options): Promise<ApiResponse<T>> {
    calls.push({path: requested, options});
    let body: unknown;
    if (requested === path) {
      const aggregate = mixed.response(options?.query, rows());
      body = bodyOverride ? bodyOverride(aggregate) : aggregate;
      await beforeReply?.();
    } else if (requested === detailPath) {
      body = protocol.detail({...protocol.stock(), supplier_id: protocol.supplierId});
    } else if (requested === supplierPath) {
      body = protocol.suppliers(options?.query);
    } else throw new Error('Unexpected fixture GET: ' + requested);
    const headers: Record<string, string> = {
      'Cache-Control': cacheControl, 'Content-Type': 'application/json',
      'X-Content-Type-Options': 'nosniff', Vary: 'Authorization',
    };
    return {status: 200, data: body as T, header: key => headers[key] ?? null};
  }};
  return {client, calls, context: () => ({user: account}),
    account: (value: CurrentUser) => {account = value;},
    cache: (value: string) => {cacheControl = value;},
    body: (value: typeof bodyOverride) => {bodyOverride = value;},
    beforeReply: (value: typeof beforeReply) => {beforeReply = value;},
  };
}
beforeEach(() => {
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  setSession({accessToken: 'offline-fixture-only', userId: protocol.actor,
    authSessionId: protocol.session, activeWarehouseId: protocol.warehouse});
});
afterEach(() => {jest.restoreAllMocks(); clearSession();});

test('Home factory opts out of unused partner hydration: one scoped mixed GET, same canonical order/status/time', async () => {
  const h = harness();
  jest.spyOn(apiClient, 'get').mockImplementation(h.client.get);
  const result = await fetchHomeRecentDocuments(user());
  expect(h.calls.map(call => call.path)).toEqual([path]);
  expect(h.calls[0].options).toMatchObject({p12Read: true, query: {
    warehouse_id: protocol.warehouse, source: 'ALL', status: 'ALL',
    sort: 'created_at_desc', per_page: 3,
  }});
  expect(h.calls[0].options).not.toHaveProperty('body');
  expect(result.map(row => [row.id, row.type, row.number, row.status, row.createdAt])).toEqual([
    [protocol.outbound, 'outbound', 'PX-MOCK-11', 'SCANNING', '2026-10-11T00:00:00.000000Z'],
    [protocol.business, 'inbound', 'PN-MOCK-10', 'SCANNING', '2026-10-10T00:00:00.000000Z'],
    [protocol.caseId, 'warranty', 'BH-MOCK', 'COMPLETED', '2026-10-09T00:00:00.000000Z'],
  ]);
  expect(result.every(row => row.timestamp?.status === 'RECORDED')).toBe(true);
});

test('skip is opt-in for mixed only; ordinary P12 mixed still reads the exact inbound owner and directory', async () => {
  const h = harness(), api = createP12Service(h.context, {client: h.client, origin});
  const page = await api.mixed({per_page: 3});
  expect(h.calls.map(call => call.path)).toEqual([path, detailPath, supplierPath]);
  const inbound = page.items.find(row => row.id === protocol.business)!;
  expect(inbound.partnerSnapshot?.displayName).toBe('Danh mục GLOBAL mock');
  expect(inbound.source.supplier_id).toBe(protocol.supplierId);
});

test('explicit list-only mixed preserves parsed rows/private headers and keeps direct detail hydration intact', async () => {
  const h = harness(), api = createP12Service(h.context, {client: h.client, origin,
    skipMixedInboundPartnerHydration: true});
  const page = await api.mixed({per_page: 3});
  expect(h.calls.map(call => call.path)).toEqual([path]);
  expect(page.items.map(row => row.id)).toEqual([protocol.outbound, protocol.business, protocol.caseId]);
  expect(page.items.find(row => row.id === protocol.business)?.source.partner)
    .toMatchObject({display_name: 'PN-MOCK-10', redacted: false});
  const detail = await api.detail('inbound', protocol.business);
  expect(detail.partnerSnapshot?.displayName).toBe('Danh mục GLOBAL mock');
  expect(h.calls.map(call => call.path)).toEqual([path, detailPath, supplierPath]);
});

test.each(['account', 'warehouse', 'permission'] as const)('list-only retains %s admission and performs no GET when invalid', async kind => {
  const h = harness();
  h.account(kind === 'account' ? {...user(), id: protocol.id(99)} : kind === 'warehouse'
    ? {...user(), active_warehouse_id: protocol.id(99)} : {...user(), permissions: []});
  const api = createP12Service(h.context, {client: h.client, origin, skipMixedInboundPartnerHydration: true});
  await expect(api.mixed({per_page: 3})).rejects.toMatchObject({code: kind === 'permission' ? 'READ_FORBIDDEN' : 'P12_CONTEXT_REQUIRED'});
  expect(h.calls).toHaveLength(0);
});

test.each(['warehouse', 'contract', 'sourceTarget'] as const)('list-only rejects malformed %s aggregate instead of a fixture fallback', async kind => {
  const h = harness();
  h.body(body => {
    if (kind === 'warehouse') body.meta.warehouse_id = protocol.id(99);
    else if (kind === 'contract') body.meta.contract = 'unverified-contract';
    else body.data[0].read_target.path = '/api/v1/mini-app/outbound-documents/' + protocol.id(99);
    return body;
  });
  jest.spyOn(apiClient, 'get').mockImplementation(h.client.get);
  await expect(fetchHomeRecentDocuments(user())).rejects.toBeDefined();
  expect(h.calls.map(call => call.path)).toEqual([path]);
});

test('Home still rejects public-cache responses; skipping hydration does not skip private response admission', async () => {
  const h = harness(); h.cache('public, max-age=300');
  jest.spyOn(apiClient, 'get').mockImplementation(h.client.get);
  await expect(fetchHomeRecentDocuments(user())).rejects.toMatchObject({code: 'PRIVATE_CACHE_REQUIRED'});
  expect(h.calls.map(call => call.path)).toEqual([path]);
});

test('Home forwards cancellation and rejects the response without follow-up detail/directory reads', async () => {
  const h = harness(), controller = new AbortController();
  h.beforeReply(() => controller.abort());
  jest.spyOn(apiClient, 'get').mockImplementation(h.client.get);
  await expect(fetchHomeRecentDocuments(user(), {signal: controller.signal})).rejects.toBeDefined();
  expect(h.calls).toHaveLength(1);
  expect(h.calls[0].options?.signal?.aborted).toBe(true);
});

test('a family replaced while the mixed GET is in flight cannot publish cached or static recent rows', async () => {
  const h = harness();
  h.beforeReply(() => {setSession({accessToken: 'offline-fixture-replacement', userId: protocol.actor,
    authSessionId: protocol.id(99), activeWarehouseId: protocol.warehouse});});
  jest.spyOn(apiClient, 'get').mockImplementation(h.client.get);
  await expect(fetchHomeRecentDocuments(user())).rejects.toBeDefined();
  expect(h.calls.map(call => call.path)).toEqual([path]);
});

test('a failed mixed transport is surfaced without legacy-list or static-fixture fallback', async () => {
  const get = jest.spyOn(apiClient, 'get').mockRejectedValue(new Error('offline fixture unavailable'));
  await expect(fetchHomeRecentDocuments(user())).rejects.toThrow('offline fixture unavailable');
  expect(get).toHaveBeenCalledTimes(1);
  expect(get.mock.calls[0][0]).toBe(path);
});
