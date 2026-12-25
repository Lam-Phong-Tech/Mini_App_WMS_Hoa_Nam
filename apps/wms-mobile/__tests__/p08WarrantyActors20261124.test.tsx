import React from 'react';
import {Text} from 'react-native';
import renderer, {act} from 'react-test-renderer';
import {p08WarrantyActorLabels, useP08WarrantyActors} from '../src/features/history/useP08WarrantyActors';
import {historyAction} from '../src/features/history/historyPresentation';
import type {P08Context, P08Detail} from '../src/services/wms/p08Types';
import type {P09Event} from '../src/services/wms/p09Warranty';
import {context, event, id} from './fixtures/p08Mock';

let mockGeneration = 1;
jest.mock('../src/auth/session', () => ({
  ...jest.requireActual('../src/auth/session'),
  captureSessionScope: () => ({generation: mockGeneration,
    userId: '10000000-0000-4000-8000-000000000001',
    authSessionId: '10000000-0000-4000-8000-000000000002',
    warehouseId: '10000000-0000-4000-8000-000000000003'}),
  isSessionScopeCurrent: (s: {generation: number}) => s.generation === mockGeneration,
}));
const detail = (owner = 9, n = 10): P08Detail => {
  const e = {...event(n, 'WARRANTY', owner), sourceTable: 'warranty_event', action: 'NOTE'};
  return {recordId: e.recordId, selectedActivity: e, events: [e]};
};
const row = (owner = 9, n = 10): P09Event => ({event_id: id(n), warranty_case_id: id(owner),
  event_at: '2026-10-10T01:00:00Z', from_status: 'CHECKING', to_status: 'CHECKING',
  message: 'Not used in actor projection', message_redacted: false,
  actor: {user_id: id(50), display_name: 'Original operator', user_id_source: 'warranty_event.created_by',
    display_name_source: 'app_user.display_name', display_name_status: 'CURRENT_DIRECTORY_LABEL_NOT_HISTORICAL_SNAPSHOT'},
});
function Harness({reader, data, ctx}: {reader: Parameters<typeof useP08WarrantyActors>[0]; data?: P08Detail; ctx: P08Context}) {
  const labels = useP08WarrantyActors(reader, data, ctx);
  return <Text>{data?.selectedActivity ? labels[data.selectedActivity.activityId] ?? 'missing' : 'list'}</Text>;
}
const deferred = <T,>() => {let resolve!: (v: T) => void; const promise = new Promise<T>(r => {resolve = r;}); return {promise, resolve};};
beforeEach(() => {mockGeneration = 1;});

test('exact persisted warranty event gets its own qualified directory name, never the viewer', () => {
  const d = detail();
  expect(p08WarrantyActorLabels(d, [row()])).toEqual({[d.selectedActivity!.activityId]: 'Original operator (tên hiện tại)'});
});
test.each(['wrong-event', 'wrong-case', 'duplicate', 'different-time', 'naive-time', 'missing-actor-id',
  'unproven-actor', 'unproven-label', 'foreign-table', 'no-owner-capability'])(
  '%s cannot supply a name for the selected event', mode => {
    const d = detail(), r = row(); let rows = [r];
    if (mode === 'wrong-event') r.event_id = id(99);
    if (mode === 'wrong-case') r.warranty_case_id = id(99);
    if (mode === 'duplicate') rows = [r, {...r}];
    if (mode === 'different-time') r.event_at = '2026-10-10T01:00:01Z';
    if (mode === 'naive-time') r.event_at = '2026-10-10 01:00:00';
    if (mode === 'missing-actor-id') r.actor.user_id = null;
    if (mode === 'unproven-actor') r.actor.user_id_source = undefined;
    if (mode === 'unproven-label') r.actor.display_name_status = 'ACTOR_SOURCE_UNAVAILABLE';
    if (mode === 'foreign-table') d.selectedActivity!.sourceTable = 'other_events';
    if (mode === 'no-owner-capability') d.selectedActivity!.detail.canOpen = false;
    expect(p08WarrantyActorLabels(d, rows)).toEqual({});
  },
);
test('NOTE is a recorded note action; unknown actions keep the unknown fallback', () => {
  expect(historyAction('NOTE')).toBe('Thêm ghi chú');
  expect(historyAction('FUTURE_ACTION')).toBe('Hoạt động khác');
});
test('list view makes no supplement read; one open detail requests one bounded event page', async () => {
  const reader = {events: jest.fn().mockResolvedValue({items: [row()], meta: {}})};
  let tree!: renderer.ReactTestRenderer;
  await act(async () => {tree = renderer.create(<Harness reader={reader} ctx={context()}/>);});
  expect(reader.events).not.toHaveBeenCalled();
  await act(async () => {tree.update(<Harness reader={reader} ctx={context()} data={detail()}/>);});
  expect(reader.events).toHaveBeenCalledTimes(1);
  expect(reader.events).toHaveBeenCalledWith(id(9), {sort: 'event_at_desc', per_page: 20});
  expect(tree.root.findByType(Text).props.children).toBe('Original operator (tên hiện tại)');
  act(() => tree.unmount());
});
test('late result from prior detail cannot name the next selected event', async () => {
  const a = deferred<any>(), b = deferred<any>();
  const reader = {events: jest.fn().mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise)};
  let tree!: renderer.ReactTestRenderer;
  await act(async () => {tree = renderer.create(<Harness reader={reader} ctx={context()} data={detail()}/>);});
  await act(async () => {tree.update(<Harness reader={reader} ctx={context()} data={detail(11, 12)}/>);});
  await act(async () => a.resolve({items: [row()]}));
  expect(tree.root.findByType(Text).props.children).toBe('missing');
  await act(async () => b.resolve({items: [row(11, 12)]}));
  expect(tree.root.findByType(Text).props.children).toBe('Original operator (tên hiện tại)');
  act(() => tree.unmount());
});
test('a replaced auth family invalidates an in-flight actor read', async () => {
  const read = deferred<any>(), reader = {events: jest.fn().mockReturnValue(read.promise)};
  let tree!: renderer.ReactTestRenderer;
  await act(async () => {tree = renderer.create(<Harness reader={reader} ctx={context()} data={detail()}/>);});
  mockGeneration++;
  await act(async () => read.resolve({items: [row()]}));
  expect(tree.root.findByType(Text).props.children).toBe('missing');
  act(() => tree.unmount());
});
test('a context from another auth family performs no supplement read', async () => {
  const reader = {events: jest.fn()}, base = context();
  const ctx = {...base, session: {...base.session!, authSessionId: id(80)},
    user: {...base.user!, auth_session_id: id(80)}};
  let tree!: renderer.ReactTestRenderer;
  await act(async () => {tree = renderer.create(<Harness reader={reader} ctx={ctx} data={detail()}/>);});
  expect(reader.events).not.toHaveBeenCalled();
  act(() => tree.unmount());
});
test('an already displayed actor clears on family replacement before a new response', async () => {
  const reader = {events: jest.fn().mockResolvedValue({items: [row()]})}, data = detail(), ctx = context();
  let tree!: renderer.ReactTestRenderer;
  await act(async () => {tree = renderer.create(<Harness reader={reader} ctx={ctx} data={data}/>);});
  expect(tree.root.findByType(Text).props.children).toBe('Original operator (tên hiện tại)');
  mockGeneration++;
  await act(async () => tree.update(<Harness reader={reader} ctx={ctx} data={data}/>));
  expect(tree.root.findByType(Text).props.children).toBe('missing');
  expect(reader.events).toHaveBeenCalledTimes(1);
  act(() => tree.unmount());
});
test('an unavailable optional owner read leaves the original detail usable', async () => {
  const reader = {events: jest.fn().mockRejectedValue(new Error('owner unavailable'))};
  let tree!: renderer.ReactTestRenderer;
  await act(async () => {tree = renderer.create(<Harness reader={reader} ctx={context()} data={detail()}/>);});
  expect(tree.root.findByType(Text).props.children).toBe('missing');
  act(() => tree.unmount());
});
