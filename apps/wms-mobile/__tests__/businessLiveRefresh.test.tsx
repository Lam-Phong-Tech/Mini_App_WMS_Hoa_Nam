import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { useHomeSummary } from '../src/features/home/useHomeSummary';
import { useBeRead } from '../src/features/releasedReads/useBeRead';
import { AppError } from '../src/errors/AppError';
import { setSession, clearSession } from '../src/auth/session';
import { createMemoryBackend, createStorage, setAppStorageForTesting } from '../src/storage/storage';
import { HOME_CAPABILITIES, type HomeStockSummary } from '../src/services/wms/home';

const warehouse = '00000000-0000-4000-8000-000000000003';
const session = { accessToken: 'test-only', userId: 'actor', authSessionId: 'family', activeWarehouseId: warehouse };
const user = { id: 'actor', auth_session_id: 'family', active_warehouse_id: warehouse, warehouse_scope_ids: [warehouse], permissions: ['inbound.view', 'outbound.view', 'warehouse.view'] };
let tree: Renderer.ReactTestRenderer;
beforeEach(() => { setAppStorageForTesting(createStorage(createMemoryBackend())); setSession(session); });
afterEach(async () => { await act(async () => tree?.unmount()); clearSession(); });
async function mount(node: React.ReactElement) { await act(async () => { tree = Renderer.create(node); }); }

test('Home refresh updates the Web pending count without a loading sheet; network failure keeps the last summary', async () => {
  let pending = 2;
  const stock = jest.fn(async (): Promise<HomeStockSummary> => ({ warehouseId: warehouse, inbound: { pending, posted: 1 }, outbound: { pending: 1, posted: 0 }, warranty: null, authorizationScope: 'WAREHOUSE_SCOPED' }));
  const deps = {
    fetchUser: async () => user,
    fetchStockSummary: stock,
    fetchWarehouse: async () => ({ id: warehouse, name: 'Kho', status: 'ACTIVE' }),
    fetchShift: async () => null,
    fetchUnread: async () => 0,
    readSession: () => session,
    capabilities: { ...HOME_CAPABILITIES, stockSummary: true },
  };
  let model!: ReturnType<typeof useHomeSummary>;
  const phases: string[] = [];
  function Home() { model = useHomeSummary(deps); phases.push(model.phase); return null; }
  await mount(<Home />);
  expect(model.summary.pendingApproval).toBe(3);
  phases.length = 0;
  pending = 0;
  await act(async () => { await model.refresh(new AbortController().signal); });
  expect(model.summary.pendingApproval).toBe(1);
  expect(phases).not.toContain('loading');
  stock.mockRejectedValueOnce(new AppError({ kind: 'network', message: 'offline' }));
  await act(async () => { await model.refresh(new AbortController().signal); });
  expect(model.summary.pendingApproval).toBe(1);
  expect(model.phase).toBe('ready');
});

test('background queue read retains data on a transient failure and removes it on permission loss', async () => {
  let model!: ReturnType<typeof useBeRead<string[]>>;
  const service = { scopeKey: () => 'queue-owner' };
  function Queue() { model = useBeRead(service, async () => ['pending']); return null; }
  await mount(<Queue />);
  expect(model.data).toEqual(['pending']);
  await act(async () => { await model.run(async () => { throw new AppError({ kind: 'network', message: 'offline' }); }, { background: true }); });
  expect(model.data).toEqual(['pending']);
  await act(async () => { await model.run(async () => { throw new AppError({ kind: 'http', status: 403, message: 'forbidden' }); }, { background: true }); });
  expect(model.data).toBeUndefined();
});

test('Home keeps recent documents on a transient recent-only failure, but conceals them on permission failure', async () => {
  const recent = [{ id: 'document', type: 'inbound' as const, number: 'PN-1', createdAt: '2026-11-06T00:00:00Z' }];
  const fetchRecentDocuments = jest.fn(async () => recent);
  const fetchStockSummary = jest.fn(async (): Promise<HomeStockSummary> => ({ warehouseId: warehouse,
    inbound: { pending: 2, posted: 1 }, outbound: { pending: 1, posted: 0 }, warranty: null,
    authorizationScope: 'WAREHOUSE_SCOPED' }));
  const deps = {
    fetchUser: async () => user,
    fetchWarehouse: async () => ({ id: warehouse, name: 'Kho', status: 'ACTIVE' }),
    fetchShift: async () => null,
    fetchUnread: async () => 0,
    fetchRecentDocuments,
    fetchStockSummary,
    readSession: () => session,
    capabilities: { ...HOME_CAPABILITIES, stockSummary: true, recentAggregate: true },
  };
  let model!: ReturnType<typeof useHomeSummary>;
  function Home() { model = useHomeSummary(deps); return null; }
  await mount(<Home />);
  expect(model.summary.recent).toEqual(recent);
  fetchRecentDocuments.mockRejectedValueOnce(new AppError({ kind: 'network', message: 'offline' }));
  await act(async () => { await model.refresh(new AbortController().signal); });
  expect(model.summary.recent).toEqual(recent);
  expect(model.recentVerified).toBe(true);
  fetchRecentDocuments.mockRejectedValueOnce(new AppError({ kind: 'http', status: 403, message: 'forbidden' }));
  await act(async () => { await model.refresh(new AbortController().signal); });
  expect(model.summary.recent).toEqual([]);
  expect(model.recentVerified).toBe(false);
  await act(async () => { await model.refresh(new AbortController().signal); });
  expect(model.summary.recent).toEqual(recent);
  fetchStockSummary.mockRejectedValueOnce(new AppError({ kind: 'network', message: 'offline' }));
  fetchRecentDocuments.mockRejectedValueOnce(new AppError({ kind: 'http', status: 403, message: 'forbidden' }));
  await act(async () => { await model.refresh(new AbortController().signal); });
  expect(model.summary.recent).toEqual([]);
  expect(model.recentVerified).toBe(false);
});

test('aborted queue refresh cannot replace current rows even when transport ignores abort', async () => {
  let model!: ReturnType<typeof useBeRead<string[]>>;
  const service = { scopeKey: () => 'queue-owner' };
  function Queue() { model = useBeRead(service, async () => ['pending']); return null; }
  await mount(<Queue />);
  let finish!: (rows: string[]) => void;
  let work!: Promise<void>;
  const abort = new AbortController();
  await act(async () => { work = model.run(() => new Promise(resolve => { finish = resolve; }), { background: true, signal: abort.signal }); });
  await act(async () => { abort.abort(); finish(['stale']); await work; });
  expect(model.data).toEqual(['pending']);
  expect(model.busy).toBe(false);
});
