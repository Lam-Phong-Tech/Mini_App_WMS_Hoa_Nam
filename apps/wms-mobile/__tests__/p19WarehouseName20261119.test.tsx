import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {AppProviders} from '../src/app/App';
import {createP19NativeController} from '../src/features/warranty/p19/p19NativeController';
import {P19NativeFlow} from '../src/features/warranty/p19/P19NativeFlow';
import type {P19OfflineRequest, P19Scope} from '../src/features/warranty/p19/p19Types';
import {linkedServer, scope, id} from './fixtures/p19LinkedServer';

jest.mock('../src/features/warranty/P09NativeCamera', () => ({P09NativeCamera: () => null}));
const warehouseName = 'Kho tổng Hoa Nam';
const namedRow = () => ({warehouse_id: scope.warehouseId, status: 'ACTIVE', name: warehouseName});
let tree: Renderer.ReactTestRenderer | undefined;
const controllers: ReturnType<typeof createP19NativeController>[] = [];
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  controllers.splice(0).forEach(controller => controller.dispose());
  jest.restoreAllMocks();
  expect(global.fetch).not.toHaveBeenCalled();
});

function setup(contextPatch: Record<string, unknown> = {}, explicit?: string | null) {
  const server = linkedServer();
  const trusted = {...scope, permissions: [...scope.permissions]} as P19Scope;
  let scopeUnavailable = false, sequence = 6000;
  const request: P19OfflineRequest = async descriptor => {
    const response = await server.request(descriptor);
    if (descriptor.path.endsWith('/p03/context')) return {...response, body: {
      success: true,
      data: {...server.context(), available_warehouses: [namedRow()], ...contextPatch},
      meta: {contract: 'mini-app-p03-v1', request_id: id(90)},
    }};
    return response;
  };
  const uuid = jest.fn(() => id(++sequence));
  const write = jest.fn();
  const presentation = {caseLabel: 'CASE-UNIT', status: 'CHECKING', warehouseName: explicit};
  const controller = createP19NativeController({
    getScope: () => {if (scopeUnavailable) throw Error('Unit scope unavailable'); return trusted;},
    caseId: id(4), presentation, offlineRequest: request, uuid, journal: {write},
  });
  controllers.push(controller);
  return {controller, server, trusted, uuid, write, presentation,
    loseScope: () => {scopeUnavailable = true;}};
}

test('verified named P03 context fills the controller warehouse label without changing caller options or business state', async () => {
  const h = setup();
  expect(h.controller.presentation.warehouseName).toBeUndefined();
  expect(await h.controller.initialize()).toBe(true);
  expect(h.controller.owner.snapshot().context).not.toHaveProperty('actor_id');
  const checkpoint = JSON.stringify(h.controller.checkpoint());
  const calls = h.server.calls.length, uuidCalls = h.uuid.mock.calls.length, journalWrites = h.write.mock.calls.length;
  for (let i = 0; i < 5; i++) expect(h.controller.presentation.warehouseName).toBe(warehouseName);
  expect(h.presentation.warehouseName).toBeUndefined();
  expect(JSON.stringify(h.controller.checkpoint())).toBe(checkpoint);
  expect(h.server.calls).toHaveLength(calls);expect(h.server.writes).toBe(0);
  expect(h.uuid).toHaveBeenCalledTimes(uuidCalls);expect(h.write).toHaveBeenCalledTimes(journalWrites);
});

test('a nonempty explicit trusted caller label retains precedence over context fallback', async () => {
  const h = setup({}, 'Tên kho đã được caller xác minh');await h.controller.initialize();
  expect(h.controller.presentation.warehouseName).toBe('Tên kho đã được caller xác minh');
});

test.each(['auth_session_id', 'active_warehouse_id', 'actor_id'] as const)('foreign context %s never supplies a warehouse name', async field => {
  const h = setup({[field]: id(98)});
  expect(await h.controller.initialize()).toBe(false);
  expect(h.controller.presentation.warehouseName).toBeUndefined();expect(h.server.writes).toBe(0);
});

test.each(['authSessionId', 'warehouseId', 'actorId', 'permissions'] as const)('cached context cannot supply a label after current scope %s changes', async field => {
  const h = setup();expect(await h.controller.initialize()).toBe(true);
  expect(h.controller.presentation.warehouseName).toBe(warehouseName);
  if (field === 'permissions') h.trusted.permissions = [];
  else h.trusted[field] = id(99);
  expect(h.controller.currentScope()).toBe(false);
  const calls = h.server.calls.length;
  expect(h.controller.presentation.warehouseName).toBeUndefined();expect(h.server.calls).toHaveLength(calls);
});

test.each([
  ['missing name', [{warehouse_id: scope.warehouseId, status: 'ACTIVE'}]],
  ['blank name', [{...namedRow(), name: '   '}]],
  ['null name', [{...namedRow(), name: null}]],
  ['object name', [{...namedRow(), name: {label: warehouseName}}]],
  ['two ACTIVE rows', [namedRow(), {...namedRow(), name: 'Tên mâu thuẫn'}]],
  ['conflicting status rows', [namedRow(), {...namedRow(), status: 'INACTIVE'}]],
])('unverified/ambiguous directory value %s stays unnamed', async (_reason, available_warehouses) => {
  const h = setup({available_warehouses});expect(await h.controller.initialize()).toBe(true);
  expect(h.controller.presentation.warehouseName).toBeUndefined();expect(h.server.writes).toBe(0);
});

test.each([
  {warehouse_context: {status: 'REQUIRED'}},
  {available_warehouses: [{...namedRow(), status: 'INACTIVE'}]},
  {available_warehouses: [{warehouse_id: id(88), status: 'ACTIVE', name: 'Kho khác'}]},
  {available_warehouses: []},
])('non READY/ACTIVE/exact warehouse context is not promoted to a name: %p', async patch => {
  const h = setup(patch);expect(await h.controller.initialize()).toBe(false);
  expect(h.controller.presentation.warehouseName).toBeUndefined();
});

test('the unique exact warehouse is selected instead of the first unrelated row', async () => {
  const h = setup({available_warehouses: [{warehouse_id: id(80), status: 'ACTIVE', name: 'Kho khác'}, namedRow()]});
  expect(await h.controller.initialize()).toBe(true);expect(h.controller.presentation.warehouseName).toBe(warehouseName);
});

test('scope-provider failure keeps the fallback honest and never throws or starts a request', async () => {
  const h = setup();await h.controller.initialize();h.loseScope();const calls = h.server.calls.length;
  expect(() => h.controller.presentation).not.toThrow();
  expect(h.controller.presentation.warehouseName).toBeUndefined();expect(h.server.calls).toHaveLength(calls);
});

test('the label does not change denied save/record permissions', async () => {
  const h = setup({permissions: {COMPONENT_ISSUE: {read: true, save: false, cancel: false}}});
  expect(await h.controller.initialize()).toBe(false);
  expect(h.controller.snapshot().error?.code).toBe('P19_WRITE_DENIED');
  const before = h.controller.snapshot();expect(before.canPost).toBe(false);
  expect(h.controller.presentation.warehouseName).toBe(warehouseName);
  expect(h.controller.snapshot()).toEqual(before);
  expect(await h.controller.flow.prepareReview()).toBe(false);expect(h.server.writes).toBe(0);
});

test('the actual P19 review renders the verified warehouse instead of the generic confirmed label', async () => {
  const h = setup();await h.controller.initialize();
  await act(async () => {tree = Renderer.create(<AppProviders><P19NativeFlow controller={h.controller}
    initialPanel={3} scanAvailable={false} onBack={jest.fn()}/></AppProviders>);});
  const rendered = JSON.stringify(tree!.toJSON());
  expect(rendered).toContain('Kho xuất');expect(rendered).toContain(warehouseName);
  expect(rendered).not.toContain('Kho đã xác nhận');expect(h.server.writes).toBe(0);
});
