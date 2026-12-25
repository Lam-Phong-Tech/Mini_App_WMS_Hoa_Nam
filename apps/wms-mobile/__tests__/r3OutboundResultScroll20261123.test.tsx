/** Actual owner JSX/ref lifecycle; mocked native ScrollView, no pixel/receipt proof. */
import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {Platform, ScrollView} from 'react-native';
import {AppProviders} from '../src/app/App';
import {P04Frame} from '../src/features/inbound/P04Frame';
import {P05CreateNativeFlow} from '../src/features/outbound/P05CreateNativeFlow';
import {P05LinkedNativeFlow} from '../src/features/outbound/P05NativeFlow';
import {createP05CreateOwner, type P05CreateState} from '../src/features/outbound/p05CreateOwner';
import {createP05NativeOwner} from '../src/features/outbound/p05NativeOwner';
import type {Context, Snapshot} from '../src/features/outbound/linked/types';
import type {P04ViewState} from '../src/features/inbound/p04View';
import {createMemoryBackend, createStorage} from '../src/storage/storage';
import {Button} from '../src/ui/Button';

let tree: Renderer.ReactTestRenderer | undefined;
const id = (n: number) => `03000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const context: Context = {
  actor_id: id(1), auth_session_id: id(2), active_warehouse_id: id(3),
  warehouse_context: {status: 'READY'},
  available_warehouses: [{warehouse_id: id(3), name: 'Kho fixture', status: 'ACTIVE'}],
  permissions: {read: true, save: true, record: true, cancel: true},
  record: {reconcile_mode: 'P03_LINKED'},
  address_contract: {format: 'TEXT', structured_codes_supported: false},
};
beforeEach(() => {
  jest.useFakeTimers();
  jest.replaceProperty(Platform, 'OS', 'android');
  jest.spyOn(global, 'requestAnimationFrame').mockImplementation(callback => { callback(0); return 1; });
});
afterEach(async () => {
  await act(async () => tree?.unmount());
  tree = undefined;
  jest.clearAllTimers();jest.restoreAllMocks();jest.useRealTimers();
});
function frame() { return tree!.root.findByType(P04Frame); }
function scroller() { return frame().findByType(ScrollView); }
function actionHost(label: string) {
  const button = tree!.root.findAllByType(Button).find(n => n.props.label === label)!;
  expect(button).toBeDefined();
  return button.find(n => typeof n.type === 'string' && typeof n.props.onClick === 'function');
}
async function click(label: string) {
  await act(async () => actionHost(label).props.onClick({nativeEvent: {}, currentTarget: 1, target: 1, stopPropagation: jest.fn()}));
}

test.each([
  {kind: 'manual' as const, returnScroll: 0},
  {kind: 'linked' as const, returnScroll: 0},
  {kind: 'manual' as const, returnScroll: 170},
  {kind: 'linked' as const, returnScroll: 170},
])('$kind review→result creates fresh scroll refs, restores view4=$returnScroll and keeps them on reads', async ({kind, returnScroll}) => {
  const storage = createStorage(createMemoryBackend());
  const accepted = [{raw: 'R3-OFFLINE', source: 'MANUAL' as const, itemId: id(10), skuId: id(11), sku: 'SKU', quantity: 1 as const}];
  const manualBase = createP05CreateOwner({storage});
  const manualState: P05CreateState = {...manualBase.snapshot(), step: 3, context, accepted,
    documentId: id(4), documentNo: 'PX-R3-FIXTURE', view: {scroll: {3: 420, 4: returnScroll}}};
  const linkedBase = createP05NativeOwner({storage, onChange: () => {}});
  const linkedState: Snapshot = {...linkedBase.snapshot(), step: 3, context, accepted,
    nativeView: {scroll: {3: 420, 4: returnScroll}}, document: {
      documentId: id(4), actorId: id(1), authSessionId: id(2), warehouseId: id(3), scanSessionId: id(5),
      warehouseName: 'Kho fixture', number: 'PX-R3-FIXTURE', recipient: 'Người nhận fixture', phone: '', address: '', note: '', planned: 1, group: 'Nhóm fixture',
    }};
  const save = jest.fn(), send = jest.fn(), retrySame = jest.fn(), leave = jest.fn(), dispose = jest.fn();
  const initialize = jest.fn(async () => true);
  const read = jest.fn(async () => {
    const current = {status: 'SCANNING' as const, posted: false,
      document: {id: id(4), status: 'SCANNING' as const, src_warehouse_id: id(3), version: 4},
      observed_at: '2026-11-23T08:01:00Z', history: []};
    manualState.current = current;linkedState.current = current;
    return true;
  });
  const onViewDocument = jest.fn(), onHistory = jest.fn(), onExit = jest.fn();
  const common = {initialize, save, send, retrySame, leave, dispose, isDirty: () => false};
  const manualOwner = {...manualBase, ...common, snapshot: () => manualState, readCurrent: read,
    setView: jest.fn((patch: P04ViewState) => {
      manualState.view = {...manualState.view, ...patch, scroll: {...manualState.view.scroll, ...patch.scroll}};
    })};
  const linkedOwner = {...linkedBase, ...common, snapshot: () => linkedState, refreshCurrent: read, start: jest.fn(() => true),
    setViewState: jest.fn((patch: P04ViewState) => {
      const previous = linkedState.nativeView ?? {};
      linkedState.nativeView = {...previous, ...patch, scroll: {...previous.scroll, ...patch.scroll}};
    })};
  const ownerType = kind === 'manual' ? P05CreateNativeFlow : P05LinkedNativeFlow;
  const view = () => <AppProviders>{kind === 'manual'
    ? <P05CreateNativeFlow owner={manualOwner} returnDocumentId={id(4)} onViewDocument={onViewDocument} onHistory={onHistory} onExit={onExit}/>
    : <P05LinkedNativeFlow owner={linkedOwner} returnDocumentId={id(4)} onViewDocument={onViewDocument} onHistory={onHistory} onExit={onExit}/>
  }</AppProviders>;
  await act(async () => { tree = Renderer.create(view()); });
  const ownerInstance = tree!.root.findByType(ownerType);
  const reviewFrame = frame(), reviewScroll = scroller(), reviewNative = reviewScroll.instance;
  expect(reviewFrame.props.step).toBe(3);expect(reviewFrame.props.initialScrollY).toBe(420);
  // The reported review was user-scrolled; do not require the linked owner's
  // asynchronous initial view load to have restored its pre-mount position.
  await act(async () => reviewScroll.props.onScroll({nativeEvent: {contentOffset: {y: 420}}}));

  // Controlled owner completion, not a send command or fabricated live receipt.
  // The real owner component remains mounted and reconciles its actual JSX.
  manualState.step = 4;manualState.outcome = 'recorded';manualState.committedAt = '2026-11-23T08:00:00Z';
  linkedState.step = 4;linkedState.recorded = true;linkedState.outcome = 'recorded';linkedState.sentAt = '2026-11-23T08:00:00Z';
  await act(async () => tree!.update(view()));
  const resultFrame = frame(), resultScroll = scroller(), resultNative = resultScroll.instance;
  const resultScrollTo = jest.fn();resultNative.scrollTo = resultScrollTo;
  expect(resultFrame.props.appearance).toBe('outbound-result');
  expect(resultFrame.props.initialScrollY).toBe(returnScroll);
  await act(async () => resultScroll.props.onContentSizeChange(400, 2000));
  expect({frameReused: resultFrame === reviewFrame, scrollReused: resultNative === reviewNative,
    restoreCommands: resultScrollTo.mock.calls.map(call => call[0])}).toEqual({
    frameReused: false, scrollReused: false,
    restoreCommands: returnScroll > 0 ? [{y: returnScroll, animated: false}] : [],
  });
  await act(async () => resultScroll.props.onScroll({nativeEvent: {contentOffset: {y: returnScroll}}}));
  await act(async () => resultScroll.props.onScroll({nativeEvent: {contentOffset: {y: 230}}}));
  await act(async () => tree!.update(view()));
  expect(frame()).toBe(resultFrame);expect(scroller().instance).toBe(resultNative);
  expect(resultFrame.props.initialScrollY).toBe(230);
  resultScrollTo.mockClear();

  const label = 'Xem phiếu PX-R3-FIXTURE';
  await click(label);expect(read).not.toHaveBeenCalled();
  await act(async () => jest.advanceTimersByTime(349));
  expect(actionHost(label).props.accessibilityState.disabled).toBe(true);
  await act(async () => jest.advanceTimersByTime(1));
  await click(label);
  expect(read).toHaveBeenCalledTimes(1);expect(onViewDocument.mock.calls).toEqual([[id(4)]]);
  await act(async () => tree!.update(view()));
  expect(frame()).toBe(resultFrame);expect(scroller().instance).toBe(resultNative);
  expect(actionHost(label).props.accessibilityState.disabled).toBe(false);
  await click('Xem lịch sử');
  expect(read).toHaveBeenCalledTimes(2);expect(onHistory.mock.calls).toEqual([[id(4)]]);
  await act(async () => tree!.update(view()));
  await act(async () => scroller().props.onContentSizeChange(400, 2100));
  expect(resultScrollTo).not.toHaveBeenCalled();
  expect(frame()).toBe(resultFrame);expect(scroller().instance).toBe(resultNative);
  expect(tree!.root.findByType(ownerType)).toBe(ownerInstance);
  expect(initialize).toHaveBeenCalledTimes(1);expect(leave).not.toHaveBeenCalled();expect(dispose).not.toHaveBeenCalled();
  expect((kind === 'manual' ? manualState.view : linkedState.nativeView)?.scroll).toMatchObject({3: 420, 4: 230});
  expect(manualState.accepted).toEqual(accepted);expect(linkedState.accepted).toEqual(accepted);
  expect(save).not.toHaveBeenCalled();expect(send).not.toHaveBeenCalled();expect(retrySame).not.toHaveBeenCalled();expect(onExit).not.toHaveBeenCalled();
});
