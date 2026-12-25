/** Real Shell/P05 JSX navigation boundary; isolated owner/transport fixtures, no live receipt. */
jest.mock('../src/auth/session', () => {
  const actual = jest.requireActual('../src/auth/session');
  return {...actual, hydrateSession: jest.fn(async () => actual.getSession())};
});
jest.mock('../src/auth/tokenRefresh', () => ({...jest.requireActual('../src/auth/tokenRefresh'), recoverAfterRestart: () => ({outcome: 'clean'})}));
jest.mock('../src/auth/useForegroundSessionCheck', () => ({useForegroundSessionCheck: () => {}}));
jest.mock('../src/features/notifications/delivery/useNotificationDelivery', () => ({useNotificationDelivery: () => ({})}));
jest.mock('../src/features/home/HomeScreen', () => ({HomeScreen: () => null}));
jest.mock('../src/features/auth/SessionConfirmationScreen', () => ({SessionConfirmationScreen: () => null}));
jest.mock('../src/features/scan/ScanTaskPickerScreen', () => ({ScanTaskPickerScreen: () => null}));
jest.mock('../src/features/documents/p12/P12Screen', () => ({P12Screen: () => null}));
jest.mock('../src/features/history/P08HistoryScreen', () => ({P08HistoryScreen: () => null}));
jest.mock('../src/features/outbound/p05CreateOwner', () => ({
  ...jest.requireActual('../src/features/outbound/p05CreateOwner'), createP05CreateOwner: jest.fn(),
}));

import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {AppProviders} from '../src/app/App';
import {AppShell} from '../src/app/AppShell';
import {SessionConfirmationScreen} from '../src/features/auth/SessionConfirmationScreen';
import {ScanTaskPickerScreen} from '../src/features/scan/ScanTaskPickerScreen';
import {P12Screen} from '../src/features/documents/p12/P12Screen';
import {P08HistoryScreen} from '../src/features/history/P08HistoryScreen';
import {P05NativeFlow} from '../src/features/outbound/P05NativeFlow';
import {P05CreateNativeFlow} from '../src/features/outbound/P05CreateNativeFlow';
import {P05ResultContent} from '../src/features/outbound/P05ResultContent';
import {createP05CreateOwner, type P05CreateState} from '../src/features/outbound/p05CreateOwner';
import {createP05Journal} from '../src/features/outbound/linked/p05-journal';
import type {Context} from '../src/features/outbound/linked/types';
import {BottomNav} from '../src/ui/BottomNav';
import {Button} from '../src/ui/Button';
import {clearSession, setSession} from '../src/auth/session';
import {createMemoryBackend, createStorage, getAppStorage, setAppStorageForTesting} from '../src/storage/storage';
import {resetShiftState} from '../src/shift/shiftState';
import {setTierCheckForTesting, resetTierCheckForTesting} from '../src/services/wms/tierCheck';
import {context, id} from './fixtures/p08Mock';
import {seedInstallUpgradeJournals} from '../test-utils/installUpgradeJournals';

const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
const recordId = id(70), draftId = id(71);
let tree: Renderer.ReactTestRenderer | undefined;
let state: P05CreateState;
let emit: ((value: P05CreateState) => void) | undefined;
let initializers: jest.Mock[];
const read = jest.fn(async () => true), save = jest.fn(), send = jest.fn(), retrySame = jest.fn();
async function flush() { await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); }); }
function host(label: string) {
  const action = tree!.root.findAllByType(Button).find(n => n.props.label === label)!;
  expect(action).toBeDefined();
  return action.find(n => typeof n.type === 'string' && typeof n.props.onClick === 'function');
}
async function click(label: string) {
  await act(async () => host(label).props.onClick({nativeEvent: {}, currentTarget: 1, target: 1, stopPropagation: jest.fn()}));
}
beforeEach(async () => {
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  clearSession();resetShiftState();setSession(context().session!);
  setTierCheckForTesting({status: 'matched', expected: 'dev-test', reported: 'dev-test'});
  read.mockClear();save.mockClear();send.mockClear();retrySame.mockClear();initializers = [];emit = undefined;
  const actual = jest.requireActual('../src/features/outbound/p05CreateOwner') as typeof import('../src/features/outbound/p05CreateOwner');
  const base = actual.createP05CreateOwner({storage: getAppStorage()});
  const ownerContext: Context = {
    actor_id: id(1), auth_session_id: id(2), active_warehouse_id: id(3), warehouse_context: {status: 'READY'},
    available_warehouses: [{warehouse_id: id(3), name: 'Kho fixture', status: 'ACTIVE'}],
    permissions: {read: true, save: true, record: true, cancel: true}, record: {reconcile_mode: 'P03_LINKED'},
    address_contract: {format: 'TEXT', structured_codes_supported: false},
  };
  state = {...base.snapshot(), context: ownerContext, draftId, scanSessionId: id(72),
    documentId: recordId, documentNo: 'PX-R3-SHELL', form: {...base.snapshot().form, name: 'R3 isolated boundary', plannedInput: '1'}};
  (createP05CreateOwner as jest.Mock).mockImplementation((options: {onChange?: (value: P05CreateState) => void}) => {
    emit = options.onChange;
    const initialize = jest.fn(async () => { options.onChange?.(copy(state));return true; });
    initializers.push(initialize);
    return {...base, initialize, snapshot: () => copy(state), readCurrent: read, save, send, retrySame,
      leave: jest.fn(), dispose: jest.fn(), isDirty: () => false, errors: () => ({})};
  });
  await act(async () => { tree = Renderer.create(<AppProviders><AppShell/></AppProviders>); });
  await act(async () => {
    const confirmation = tree!.root.findByType(SessionConfirmationScreen);
    confirmation.props.onIdentityResolved(context().user);
    confirmation.props.onContinue({shift_id: id(8), actor_id: id(1), auth_session_id: id(2), warehouse_id: id(3),
      status: 'ACTIVE', version: 1, started_at: '2026-11-23T01:00:00Z', ended_at: null, preview_ready: true});
  });
});
afterEach(async () => {
  await act(async () => tree?.unmount());tree = undefined;
  clearSession();resetShiftState();resetTierCheckForTesting();jest.restoreAllMocks();
  (createP05CreateOwner as jest.Mock).mockReset();setAppStorageForTesting(undefined);
});

test.each([
  {entry: 'new' as const, child: 'document' as const},
  {entry: 'new' as const, child: 'history' as const},
  {entry: 'resume' as const, child: 'document' as const},
  {entry: 'resume' as const, child: 'history' as const},
])('Shell $entry outbound intent is consumed by verified result→$child→Back', async ({entry, child}) => {
  await act(async () => tree!.root.findAllByType(BottomNav).at(-1)!.props.onSelect('scan'));
  await flush();
  const picker = tree!.root.findByType(ScanTaskPickerScreen);
  await act(async () => {
    if (entry === 'new') picker.props.onStartNewDraft('outbound');
    else picker.props.onResumeDraft({document_id: draftId, document_kind: 'STAGING_DRAFT', scan_session_id: id(72),
      operation: 'OUTBOUND', status: 'DRAFT', form: {}, codes: [], version: 1, auth_session_id: id(2), warehouse_id: id(3),
      codes_validated: false, business_document_id: null, business_status: null, last_request_id: null, stock_effect: 'NONE'});
  });
  await flush();
  const entryOwner = tree!.root.findByType(P05CreateNativeFlow);
  expect(entryOwner.props.startNewDraft).toBe(entry === 'new');
  expect(entryOwner.props.resumeDraftId).toBe(entry === 'resume' ? draftId : undefined);
  expect(initializers[0].mock.calls[0]).toEqual([undefined, false, entry === 'resume' ? draftId : undefined, entry === 'new']);

  // A transport/owner fixture publishes an already verified pending-Web result.
  // No Send is clicked, no destructive initializer behavior is imitated, and no
  // live/private journal or real receipt is created by this routing test.
  state = {...state, step: 4, outcome: 'recorded', committedAt: '2026-11-23T08:00:00Z',
    accepted: [{raw: 'R3-ISOLATED', source: 'MANUAL', itemId: id(73), skuId: id(74), sku: 'SKU', quantity: 1}]};
  await act(async () => emit?.(copy(state)));
  expect(tree!.root.findByType(P05ResultContent).props.documentNo).toBe('PX-R3-SHELL');
  const store = getAppStorage(), scope = {actorId: id(1), authSessionId: id(2), warehouseId: id(3)};
  seedInstallUpgradeJournals({userId: id(1), authSessionId: id(2), activeWarehouseId: id(3)});
  const journal = createP05Journal({getItem: key => store.getString(key) ?? null, setItem: (key, value) => store.setString(key, value),
    removeItem: key => store.remove(key)}, scope, 'isolated-r3', 'hn-p05-create-v1:');
  journal.write(copy(state));
  const keys = store.keys().sort(), bytes = Object.fromEntries(keys.map(key => [key, store.getString(key)]));
  const recordedState = JSON.stringify(state);
  const label = child === 'document' ? 'Xem phiếu PX-R3-SHELL' : 'Xem lịch sử';
  expect(host(label).props.accessibilityState.disabled).toBe(true);
  await click(label);expect(read).not.toHaveBeenCalled();
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 370)); });
  await click(label);await flush();
  expect(read).toHaveBeenCalledTimes(1);
  if (child === 'document') {
    const detail = tree!.root.findByType(P12Screen);
    expect(detail.props.initialDocument).toMatchObject({type: 'outbound', id: recordId});
    await act(async () => detail.props.onBack());
  } else {
    const history = tree!.root.findByType(P08HistoryScreen);
    await act(async () => history.props.onBack());
  }
  await flush();
  const returned = tree!.root.findByType(P05CreateNativeFlow);
  expect(tree!.root.findByType(P05NativeFlow).props.returnDocumentId).toBe(recordId);
  expect(returned.props.returnDocumentId).toBe(recordId);
  // This is the actual argument boundary that caused the native blank PX:
  // returnDocumentId must never coexist with the consumed new/resume intent.
  expect({startNew: returned.props.startNewDraft, resume: returned.props.resumeDraftId,
    initialize: initializers.at(-1)!.mock.calls.at(-1)}).toEqual({startNew: false, resume: undefined,
    initialize: [recordId, true, undefined, false]});
  expect(tree!.root.findByType(P05ResultContent).props.documentNo).toBe('PX-R3-SHELL');
  expect(store.keys().sort()).toEqual(keys);
  for (const [key, original] of Object.entries(bytes)) expect(store.getString(key)).toBe(original);
  expect(JSON.stringify(state)).toBe(recordedState);expect(journal.read()).toEqual(state);
  expect(save).not.toHaveBeenCalled();expect(send).not.toHaveBeenCalled();expect(retrySame).not.toHaveBeenCalled();
});
