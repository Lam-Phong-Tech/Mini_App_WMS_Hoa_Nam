import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {AppProviders} from '../src/app/App';
import {P19NativeFlow} from '../src/features/warranty/p19/P19NativeFlow';
import {P24QuantityPresentation} from '../src/features/scan/P24StatePresentation';
import {CodeInput} from '../src/ui/CodeInput';
import {P09CameraSurface} from '../src/features/warranty/P09ScanEntry';
import {P09NativeCamera} from '../src/features/warranty/P09NativeCamera';
import {P09Dialog} from '../src/features/warranty/P09Presentation';
import {createP19NativeController} from '../src/features/warranty/p19/p19NativeController';
import {p19LinkedJournal} from '../src/features/warranty/p19/p19LinkedJournal';
import {createStorage, createMemoryBackend} from '../src/storage/storage';
import type {P19Scope, P19VerifiedResult} from '../src/features/warranty/p19/p19Types';
import {linkedServer, scope, id} from './fixtures/p19LinkedServer';

jest.setTimeout(30000);
jest.mock('../src/features/warranty/P09NativeCamera', () => ({P09NativeCamera: ({renderSurface}: any) => renderSurface({})}));
let tree: Renderer.ReactTestRenderer | undefined;
afterEach(async () => {if (tree) await act(() => tree!.unmount()); tree = undefined; jest.restoreAllMocks();});

async function setup() {
  const store = createStorage(createMemoryBackend());
  const trusted = {...scope, permissions: [...scope.permissions]} as P19Scope;
  const server = linkedServer(), journal = p19LinkedJournal(trusted, id(4), store);
  const serverOptions = server.options as Omit<typeof server.options, 'contextPatch' | 'lose'> & {
    contextPatch: Record<string, unknown> | null;
    lose: 'SAVE' | 'RECORD' | null;
  };
  let sequence = 3000, rejectTransition = false, contextGate: Promise<void> | undefined;
  const uuid = jest.fn(() => id(++sequence));
  const write = jest.fn((checkpoint: any) => {
    if (rejectTransition && checkpoint.completed?.length) throw Error('mock journal unavailable');
    journal.write(checkpoint);
  });
  const request = async (descriptor: any) => {
    if (contextGate && descriptor.path.endsWith('/p03/context')) {const gate = contextGate; contextGate = undefined; await gate;}
    return server.request(descriptor);
  };
  const options = {getScope: () => trusted, caseId: id(4), presentation: {caseLabel: 'TEST-CASE', status: 'CHECKING'}, offlineRequest: request, journal: {write}, uuid};
  const controller = createP19NativeController(options);
  expect(await controller.initialize()).toBe(true);
  expect((await controller.flow.scan('BOX1', 'MANUAL')).kind).toBe('quantity');
  expect(controller.flow.quantity(1).kind).toBe('accepted');
  expect(await controller.flow.prepareReview()).toBe(true);
  expect((await controller.flow.post()).kind).toBe('posted');
  return {store, trusted, server, serverOptions, journal, controller, options, uuid, write,
    rejectTransition() {rejectTransition = true;},
    holdContext() {let release!: () => void; contextGate = new Promise<void>(resolve => {release = resolve;}); return release;},
  };
}
type Harness = Awaited<ReturnType<typeof setup>>;
const target = (h: Harness): P19VerifiedResult => {
  const r = h.controller.snapshot().receipt!;
  return {caseId: r.caseId, businessDocumentId: r.id, requestId: r.requestId};
};
function start(h: Harness, receipt = target(h)) {
  expect(typeof h.controller.startNewIssue).toBe('function');
  return h.controller.startNewIssue(receipt);
}
const bytes = (h: Harness) => h.store.getString(h.store.keys().find(k => k.startsWith('p19-linked-private/'))!)!;
function terminal(checkpoint: any) {const {completed: _history, ...original} = checkpoint; return original;}
const uiAction = (label: string) => tree!.root.findAllByProps({accessibilityLabel: label}).find(n => typeof n.props.onPress === 'function')!;
async function uiPress(label: string) {expect(uiAction(label)).toBeDefined(); await act(async () => {await uiAction(label).props.onPress();});}
async function mountFresh(h: Harness) {
  expect(await start(h)).toBe(true);
  await act(async () => {tree = Renderer.create(<AppProviders><P19NativeFlow controller={h.controller} scanAvailable onBack={jest.fn()}/></AppProviders>);});
}
async function addBox(h: Harness, raw = 'BOX2') {
  await act(async () => {expect((await h.controller.flow.scan(raw)).kind).toBe('quantity'); expect(h.controller.flow.quantity(1).kind).toBe('accepted');});
}
async function postCurrentUi() {
  await uiPress('Kiểm tra linh kiện →'); await uiPress('Xác nhận xuất linh kiện →'); await uiPress('Xác nhận giảm tồn');
}

test('generic leave/reentry and reload keep the same verified POSTED receipt without new IDs or writes', async () => {
  const h = await setup(), old = h.controller.checkpoint(), calls = h.uuid.mock.calls.length;
  h.controller.leave();
  expect(await h.controller.initialize()).toBe(true);
  expect(h.controller.checkpoint()).toEqual(old);
  const restored = createP19NativeController({...h.options, checkpoint: h.journal.load().checkpoint});
  expect(await restored.initialize()).toBe(true);
  expect(restored.snapshot().receipt).toEqual(h.controller.snapshot().receipt);
  expect(h.uuid).toHaveBeenCalledTimes(calls);
  expect(h.server.writes).toBe(2);
});

test('normal S04 explicit action starts a fresh scan surface, while ordinary receipt remains readable before that action', async () => {
  const h = await setup(), old = h.controller.checkpoint() as any;
  await act(async () => {tree = Renderer.create(<AppProviders><P19NativeFlow controller={h.controller} scanAvailable={false} onBack={jest.fn()}/></AppProviders>);});
  expect(JSON.stringify(tree!.toJSON())).toContain(old.result.document_no);
  const action = tree!.root.findAllByProps({accessibilityLabel: 'Tạo phiếu linh kiện mới'}).find(n => typeof n.props.onPress === 'function');
  expect(action).toBeDefined();
  expect(action!.props.disabled).not.toBe(true);
  await act(async () => {await action!.props.onPress();});
  expect(h.controller.snapshot().receipt).toBeNull();
  expect(tree!.root.findAllByProps({testID: 'P19.S01'}).length).toBeGreaterThan(0);
  expect((h.controller.checkpoint() as any).completed[0]).toEqual(terminal(old));
  expect(h.server.writes).toBe(2);
});

test('two explicit issues use distinct draft/scan/SAVE/RECORD IDs and preserve original terminal proof after reload', async () => {
  const h = await setup(), old = h.controller.checkpoint() as any;
  expect(await start(h)).toBe(true);
  const fresh = h.controller.checkpoint() as any;
  expect(fresh.phase).toBe('DRAFT'); expect(fresh.rows).toEqual([]);
  expect(fresh.result).toBeNull(); expect(fresh.pending).toBeNull(); expect(fresh.unknown).toBe(false);
  expect(fresh.draftVersion).toBe(0);
  expect(new Set([old.draftId, old.scanSessionId, fresh.draftId, fresh.scanSessionId]).size).toBe(4);
  expect(fresh.completed).toEqual([terminal(old)]);
  expect(h.server.writes).toBe(2);
  const restored = createP19NativeController({...h.options, checkpoint: h.journal.load().checkpoint});
  expect(await restored.initialize()).toBe(true);
  expect((restored.checkpoint() as any).draftId).toBe(fresh.draftId);
  expect((await restored.flow.scan('BOX1')).kind).toBe('quantity');
  expect(restored.flow.quantity(1).kind).toBe('accepted');
  expect(await restored.flow.prepareReview()).toBe(true);
  expect((await restored.flow.post()).kind).toBe('posted');
  const writes = h.server.calls.filter((c: any) => c.method === 'PUT' || c.path.endsWith('/record'));
  expect(writes).toHaveLength(4);
  expect(new Set(writes.map((c: any) => c.headers['Idempotency-Key'])).size).toBe(4);
  expect(restored.snapshot().receipt!.id).not.toBe(old.result.business_document_id);
  expect((restored.checkpoint() as any).completed).toEqual([terminal(old)]);
  expect(h.server.results.get(old.result.business_document_id)).toEqual(old.result);
  expect(h.server.balances.get(id(12))).toBe(18);
  const second = restored.checkpoint() as any;
  expect(await restored.startNewIssue({caseId: id(4), businessDocumentId: old.result.business_document_id, requestId: old.result.operation_key})).toBe(false);
  expect(restored.checkpoint()).toEqual(second);
  const latest = restored.snapshot().receipt!;
  expect(await restored.startNewIssue({caseId: latest.caseId, businessDocumentId: latest.id, requestId: latest.requestId})).toBe(true);
  const third = restored.checkpoint() as any;
  expect(third.completed).toEqual([terminal(old), terminal(second)]);
  expect(third.completed.every((c: any) => c.completed === undefined)).toBe(true);
  expect(h.server.writes).toBe(4);
});

test.each(['RETURNED', 'READY', 'RECEIVED'])('fresh case status %s blocks new issue without discarding the terminal receipt', async status => {
  const h = await setup(), old = bytes(h), calls = h.uuid.mock.calls.length;
  h.server.options.caseStatus = status;
  expect(await start(h)).toBe(false);
  expect(bytes(h)).toBe(old); expect(h.controller.snapshot().receipt).not.toBeNull();
  expect(h.uuid).toHaveBeenCalledTimes(calls); expect(h.server.writes).toBe(2);
});

test.each(['read', 'save'])('fresh context %s right is rechecked before any fresh identity is allocated', async right => {
  const h = await setup(), old = bytes(h), calls = h.uuid.mock.calls.length;
  h.serverOptions.contextPatch = {permissions: {COMPONENT_ISSUE: {read: right !== 'read', save: right !== 'save', cancel: false}}};
  expect(await start(h)).toBe(false);
  expect(bytes(h)).toBe(old); expect(h.uuid).toHaveBeenCalledTimes(calls);
  expect(h.server.writes).toBe(2);
});

test('silent storage write loss cannot replace the terminal receipt with an unpersisted new draft', async () => {
  const h = await setup(), old = bytes(h), oldResult = h.controller.snapshot().receipt;
  jest.spyOn(h.store, 'setString').mockImplementation(() => {});
  expect(await start(h)).toBe(false);
  expect(bytes(h)).toBe(old); expect(h.controller.snapshot().receipt).toEqual(oldResult);
  expect(h.server.writes).toBe(2);
});

test('a restored terminal operation cannot reuse its original RECORD key as a new draft identity', async () => {
  const h = await setup(), old = h.controller.checkpoint() as any;
  const restored = createP19NativeController({...h.options, checkpoint: old});
  expect(await restored.initialize()).toBe(true);
  h.uuid.mockReturnValueOnce(old.recordRequest.key);
  expect(await restored.startNewIssue(target(h))).toBe(false);
  expect(restored.checkpoint()).toEqual(old); expect(h.server.writes).toBe(2);
});

test('a dispatched UNKNOWN RECORD is check-only and is never turned into a new issue', async () => {
  const h = await setup(), originalTarget = target(h); expect(await start(h)).toBe(true);
  const c = createP19NativeController({...h.options, checkpoint: h.journal.load().checkpoint});
  expect(await c.initialize()).toBe(true);
  expect((await c.flow.scan('BOX2')).kind).toBe('quantity'); c.flow.quantity(1);
  expect(await c.flow.prepareReview()).toBe(true); h.serverOptions.lose = 'RECORD';
  expect((await c.flow.post()).kind).toBe('unknown');
  const old = c.checkpoint(), persisted = bytes(h);
  expect(await c.startNewIssue(originalTarget)).toBe(false);
  expect(c.checkpoint()).toEqual(old); expect(bytes(h)).toBe(persisted);
  expect((c.checkpoint() as any).pending.command).toBe('RECORD');
});

test('double press is serialized and a stale old receipt cannot start a third operation', async () => {
  const h = await setup(), oldTarget = target(h), release = h.holdContext();
  const first = start(h, oldTarget);
  expect(h.controller.snapshot().busy).toBe(true);
  expect(await start(h, oldTarget)).toBe(false);
  release(); expect(await first).toBe(true);
  const fresh = h.controller.checkpoint();
  expect(await start(h, oldTarget)).toBe(false);
  expect(h.controller.checkpoint()).toEqual(fresh); expect(h.server.writes).toBe(2);
});

test.each(['authSessionId', 'warehouseId', 'actorId'])('changed %s during revalidation cannot replace the old journal', async field => {
  const h = await setup(), old = bytes(h), oldTarget = target(h), release = h.holdContext();
  const pending = start(h, oldTarget);
  (h.trusted as any)[field] = id(99);
  release(); expect(await pending).toBe(false);
  expect(bytes(h)).toBe(old); expect(h.server.writes).toBe(2);
});

test('leaving during revalidation cancels only the new intent, preserving the completed receipt', async () => {
  const h = await setup(), old = bytes(h), release = h.holdContext(), pending = start(h);
  h.controller.leave(); release(); expect(await pending).toBe(false);
  expect(bytes(h)).toBe(old); expect(h.controller.snapshot().receipt).not.toBeNull();
});

test('journal transition failure leaves the existing terminal visible and performs no new write', async () => {
  const h = await setup(), old = bytes(h), oldResult = h.controller.snapshot().receipt;
  h.rejectTransition(); expect(await start(h)).toBe(false);
  expect(bytes(h)).toBe(old); expect(h.controller.snapshot().receipt).toEqual(oldResult);
  expect(h.server.writes).toBe(2);
});

test('UNKNOWN after a new SAVE preserves both original terminal history and the new original key; no restart is allowed', async () => {
  const h = await setup(), first = h.controller.checkpoint() as any;
  expect(await start(h)).toBe(true);
  expect((await h.controller.flow.scan('BOX2')).kind).toBe('quantity');
  h.controller.flow.quantity(1); h.serverOptions.lose = 'SAVE';
  expect(await h.controller.flow.prepareReview()).toBe(false);
  const unknown = h.controller.checkpoint() as any, stored = bytes(h);
  expect(unknown.unknown).toBe(true); expect(unknown.pending.command).toBe('SAVE');
  expect(unknown.completed).toEqual([terminal(first)]);
  expect(await start(h, {caseId: id(4), businessDocumentId: first.result.business_document_id, requestId: first.result.operation_key})).toBe(false);
  expect(bytes(h)).toBe(stored); expect(h.controller.checkpoint()).toEqual(unknown);
});

test('restoring a forged or foreign archived terminal fails closed instead of admitting a fresh draft', async () => {
  const h = await setup(); expect(await start(h)).toBe(true);
  const c = h.journal.load().checkpoint as any;
  c.completed[0].recordEnvelope.data.p19_result.auth_session_id = id(99);
  const restored = createP19NativeController({...h.options, checkpoint: c});
  expect(await restored.initialize()).toBe(false);
  expect(restored.snapshot().canPost).toBe(false); expect(h.server.writes).toBe(2);
});


test('independent stale confirmation cannot POST a later fresh issue', async () => {
  const h = await setup();
  expect(await start(h)).toBe(true);
  await act(async () => {tree = Renderer.create(<AppProviders><P19NativeFlow controller={h.controller} scanAvailable={false} onBack={jest.fn()}/></AppProviders>);});
  const click = async (label: string) => {
    const action = tree!.root.findAllByProps({accessibilityLabel: label}).find(n => typeof n.props.onPress === 'function');
    expect(action).toBeDefined();
    await act(async () => {await action!.props.onPress();});
  };
  await act(async () => {expect((await h.controller.flow.scan('BOX2')).kind).toBe('quantity'); h.controller.flow.quantity(1);});
  await click('Kiểm tra linh kiện →');
  await click('Xác nhận xuất linh kiện →');
  const oldConfirm = tree!.root.findAllByProps({accessibilityLabel:'Xác nhận giảm tồn'}).find(n => typeof n.props.onPress === 'function')!.props.onPress;
  const oldDraft = h.controller.snapshot().document.documentId;
  await act(async () => {await oldConfirm();});
  expect(h.controller.snapshot().receipt).not.toBeNull();
  await click('Tạo phiếu linh kiện mới');
  expect(h.controller.snapshot().document.documentId).not.toBe(oldDraft);
  await act(async () => {expect((await h.controller.flow.scan('BOX3')).kind).toBe('quantity'); h.controller.flow.quantity(1);});
  await click('Kiểm tra linh kiện →');
  expect(h.controller.snapshot().canPost).toBe(true);
  expect(tree!.root.findAllByProps({accessibilityLabel:'Xác nhận giảm tồn'})).toHaveLength(0);
  const writesBefore = h.server.writes;
  await act(async () => {await oldConfirm();});
  expect(h.server.writes).toBe(writesBefore);
  expect(h.controller.snapshot().receipt).toBeNull();
});

test.each(['manual', 'native'] as const)('retained previous %s scan cannot resolve into a fresh issue', async source => {
  const h = await setup(); await mountFresh(h);
  let oldScan: () => unknown;
  if (source === 'manual') {
    await act(() => tree!.root.findByType(P09CameraSurface).props.onManual());
    await act(() => tree!.root.findByType(CodeInput).props.onChangeText('BOX2'));
    oldScan = uiAction('Kiểm tra mã').props.onPress;
  } else {
    const onRead = tree!.root.findByType(P09NativeCamera).props.onRead;
    oldScan = () => onRead('BOX2');
  }
  await addBox(h); await postCurrentUi(); await uiPress('Tạo phiếu linh kiện mới');
  const before = h.controller.checkpoint(), resolves = h.server.calls.filter((c: any) => c.path.endsWith('/resolve-code')).length;
  await act(async () => {await oldScan();});
  expect(h.controller.checkpoint()).toEqual(before);
  expect(h.server.calls.filter((c: any) => c.path.endsWith('/resolve-code'))).toHaveLength(resolves);
});

test.each(['confirm', 'cancel'] as const)('retained previous quantity %s cannot alter the new pending quantity', async mode => {
  const h = await setup(); await mountFresh(h);
  await act(async () => {await h.controller.flow.scan('BOX2');});
  const old = mode === 'confirm' ? uiAction('Xác nhận số lượng').props.onPress
    : tree!.root.findAllByType(P09Dialog).find(n => n.props.title === 'Hộp linh kiện')!.props.onDismiss;
  await act(() => {h.controller.flow.quantity(1);});
  await postCurrentUi(); await uiPress('Tạo phiếu linh kiện mới');
  await act(async () => {await h.controller.flow.scan('BOX2');});
  const before = h.controller.checkpoint();
  await act(async () => {await old();});
  expect(h.controller.checkpoint()).toEqual(before);
  expect(h.controller.snapshot().pending?.code).toBe('BOX2');
});

test('retained previous remove confirmation cannot remove a new operation row with the same code', async () => {
  const h = await setup(); await mountFresh(h); await addBox(h);
  await uiPress('Kiểm tra linh kiện →');
  await uiPress('Xóa BOX2'); const old = uiAction('Bỏ linh kiện').props.onPress;
  await uiPress('Hủy'); await uiPress('Quay lại quét'); await postCurrentUi(); await uiPress('Tạo phiếu linh kiện mới'); await addBox(h);
  const before = h.controller.checkpoint();
  await act(async () => {await old();});
  expect(h.controller.checkpoint()).toEqual(before); expect(h.controller.snapshot().lines).toHaveLength(1);
});

test('retained previous review cannot SAVE a fresh operation without its own review action', async () => {
  const h = await setup(); await mountFresh(h); await addBox(h);
  const old = uiAction('Kiểm tra linh kiện →').props.onPress;
  await postCurrentUi(); await uiPress('Tạo phiếu linh kiện mới'); await addBox(h);
  const before = h.controller.checkpoint(), writes = h.server.writes;
  await act(async () => {await old();});
  expect(h.server.writes).toBe(writes); expect(h.controller.checkpoint()).toEqual(before);
});

test('cancelled confirmation cannot consume the reopened current dialog and fresh confirmation still posts once', async () => {
  const h = await setup(); await mountFresh(h); await addBox(h);
  await uiPress('Kiểm tra linh kiện →'); await uiPress('Xác nhận xuất linh kiện →');
  const old = uiAction('Xác nhận giảm tồn').props.onPress;
  await uiPress('Hủy'); await uiPress('Xác nhận xuất linh kiện →');
  const writes = h.server.writes;
  await act(async () => {await old();});
  expect(h.server.writes).toBe(writes); expect(uiAction('Xác nhận giảm tồn')).toBeDefined();
  const current = uiAction('Xác nhận giảm tồn').props.onPress;
  await act(async () => {await current(); await current();});
  expect(h.server.writes).toBe(writes + 1); expect(h.controller.snapshot().receipt).not.toBeNull();
});

test('a changed saved version rejects the previous confirmation intent', async () => {
  const h = await setup(); await mountFresh(h); await addBox(h);
  await uiPress('Kiểm tra linh kiện →'); await uiPress('Xác nhận xuất linh kiện →');
  const old = uiAction('Xác nhận giảm tồn').props.onPress;
  await act(async () => {h.controller.owner.metadata({note: 'Current saved content'}); await h.controller.flow.prepareReview();});
  expect(h.controller.snapshot().canPost).toBe(true);
  const before = h.controller.checkpoint(), writes = h.server.writes;
  await act(async () => {await old();});
  expect(h.server.writes).toBe(writes); expect(h.controller.checkpoint()).toEqual(before);
});

// Reopening the same code in the same draft must still create a new quantity intent.
test.each(['confirm', 'cancel'] as const)('closed same-draft quantity %s is inert after the same code reopens', async mode => {
  const h = await setup(); await mountFresh(h);
  await act(async () => {await h.controller.flow.scan('BOX2');});
  const old = mode === 'confirm' ? uiAction('Xác nhận số lượng').props.onPress
    : tree!.root.findAllByType(P09Dialog).find(n => n.props.title === 'Hộp linh kiện')!.props.onDismiss;
  await uiPress('Hủy'); await act(async () => {await h.controller.flow.scan('BOX2');});
  const before = h.controller.checkpoint();
  await act(async () => {await old();});
  expect(h.controller.checkpoint()).toEqual(before); expect(h.controller.snapshot().pending?.code).toBe('BOX2');
  await uiPress('Xác nhận số lượng'); expect(h.controller.snapshot().lines).toHaveLength(1);
});

test.each(['input', 'step'] as const)('retained quantity %s cannot change a later pending dialog value', async mode => {
  const h = await setup(); await mountFresh(h);
  await act(async () => {await h.controller.flow.scan('BOX2');});
  const old = mode === 'input'
    ? () => treeInputChange('9') : uiAction('Tăng số lượng').props.onPress;
  const treeInputChange = tree!.root.findByType(P24QuantityPresentation).props.onChangeText;
  await uiPress('Hủy'); await act(async () => {await h.controller.flow.scan('BOX2');});
  await act(() => tree!.root.findByType(P24QuantityPresentation).props.onChangeText('1'));
  await act(async () => {await old();});
  expect(tree!.root.findByType(P24QuantityPresentation).props.value).toBe('1');
  await uiPress('Xác nhận số lượng'); expect(h.controller.snapshot().lines[0].quantity).toBe(1);
});

test('retained edit-quantity action cannot reopen a same-code row of a new issue', async () => {
  const h = await setup(); await mountFresh(h); await addBox(h); await uiPress('Kiểm tra linh kiện →');
  const old = uiAction('Sửa số lượng BOX2').props.onPress;
  await uiPress('Xác nhận xuất linh kiện →'); await uiPress('Xác nhận giảm tồn');
  await uiPress('Tạo phiếu linh kiện mới'); await addBox(h);
  const before = h.controller.checkpoint(); await act(async () => {await old();});
  expect(h.controller.snapshot().pending).toBeNull(); expect(h.controller.checkpoint()).toEqual(before);
});

test('dismissal from a cancelled confirmation does not close a newly opened confirmation', async () => {
  const h = await setup(); await mountFresh(h); await addBox(h);
  await uiPress('Kiểm tra linh kiện →'); await uiPress('Xác nhận xuất linh kiện →');
  const oldDismiss = tree!.root.findAllByType(P09Dialog).find(n => n.props.title === 'Xác nhận xuất linh kiện')!.props.onDismiss;
  await uiPress('Hủy'); await uiPress('Xác nhận xuất linh kiện →');
  await act(async () => {await oldDismiss();});
  expect(uiAction('Xác nhận giảm tồn')).toBeDefined(); const writes = h.server.writes;
  await uiPress('Xác nhận giảm tồn'); expect(h.server.writes).toBe(writes + 1);
});

test.each(['actorId', 'authSessionId', 'warehouseId'] as const)('retained confirmation rejects a changed %s without a write', async field => {
  const h = await setup(); await mountFresh(h); await addBox(h);
  await uiPress('Kiểm tra linh kiện →'); await uiPress('Xác nhận xuất linh kiện →');
  const old = uiAction('Xác nhận giảm tồn').props.onPress, before = h.controller.checkpoint(), writes = h.server.writes;
  h.trusted[field] = id(88);
  await act(async () => {await old();});
  expect(h.server.writes).toBe(writes); expect(h.controller.checkpoint()).toEqual(before);
});

test('unmounted confirmation is inert and retains the saved operation', async () => {
  const h = await setup(); await mountFresh(h); await addBox(h);
  await uiPress('Kiểm tra linh kiện →'); await uiPress('Xác nhận xuất linh kiện →');
  const old = uiAction('Xác nhận giảm tồn').props.onPress, before = h.controller.checkpoint(), writes = h.server.writes;
  await act(() => tree!.unmount()); tree = undefined;
  await act(async () => {await old();});
  expect(h.server.writes).toBe(writes); expect(h.controller.checkpoint()).toEqual(before);
});
