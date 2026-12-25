import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { clearSession, setSession } from '../src/auth/session';
import {
  P05LinkedNativeFlow,
  P05EntryBlocked,
  P05NativeFlow,
} from '../src/features/outbound/P05NativeFlow';
import { OutboundPickingNativeFlow } from '../src/features/outbound/OutboundPickingNativeFlow';
import { P05CreateNativeFlow } from '../src/features/outbound/P05CreateNativeFlow';
import { createP05NativeOwner } from '../src/features/outbound/p05NativeOwner';
import { createP05Journal } from '../src/features/outbound/linked/p05-journal';
import { createP05Service } from '../src/services/wms/p05Outbound';
import {
  createMemoryBackend,
  createStorage,
  setAppStorageForTesting,
} from '../src/storage/storage';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const scope = { actorId: id(1), authSessionId: id(2), warehouseId: id(3) };
type Props = React.ComponentProps<typeof P05NativeFlow>;
// These are persisted selector inputs, not substitutes for either business flow.
type Saved = {
  recorded: boolean;
  pending?: { key: string };
  unknown?: boolean;
  document?: { documentId: string };
  source?: { source_document_id: string };
};
let storage: ReturnType<typeof createStorage>;
let journal: ReturnType<typeof createP05Journal>;
let manualJournal: ReturnType<typeof createP05Journal>;

beforeEach(() => {
  storage = createStorage(createMemoryBackend());
  setAppStorageForTesting(storage);
  setSession({
    accessToken: 'TEST-ONLY',
    userId: scope.actorId,
    authSessionId: scope.authSessionId,
    activeWarehouseId: scope.warehouseId,
  });
  journal = createP05Journal(
    {
      getItem: key => storage.getString(key) ?? null,
      setItem: (key, value) => storage.setString(key, value),
      removeItem: key => storage.remove(key),
    },
    scope,
    createP05Service().baseUrl,
  );
  manualJournal = createP05Journal({
    getItem: key => storage.getString(key) ?? null,
    setItem: (key, value) => storage.setString(key, value),
    removeItem: key => storage.remove(key),
  }, scope, createP05Service().baseUrl, 'hn-p05-create-v1:');
});

afterEach(() => {
  clearSession();
  setAppStorageForTesting(undefined);
});

function selectFlow(props: Partial<Props> = {}) {
  let selected!: React.ReactElement<Props>;
  // Run the real hook-based selector, but leave child initialization effects
  // outside this routing test; neither child is mocked or started.
  function SelectorHost() {
    selected = P05NativeFlow({ onExit: () => undefined, ...props });
    return null;
  }
  let tree!: Renderer.ReactTestRenderer;
  act(() => {
    tree = Renderer.create(<SelectorHost />);
  });
  act(() => tree.unmount());
  return selected;
}

test.each<{
  name: string;
  saved?: Saved;
  props?: Partial<Props>;
  expected:
    | typeof OutboundPickingNativeFlow
    | typeof P05CreateNativeFlow
    | typeof P05LinkedNativeFlow;
}>([
  {
    name: 'fresh entry picks straight into the Web document',
    expected: OutboundPickingNativeFlow,
  },
  {
    name: 'explicit new entry picks straight into the Web document',
    props: { startNewDraft: true },
    expected: OutboundPickingNativeFlow,
  },
  {
    name: 'resolved previous work no longer holds new entries',
    saved: { recorded: true, source: { source_document_id: id(4) } },
    expected: OutboundPickingNativeFlow,
  },
  {
    name: 'new entry preserves the linked owner of ordinary unfinished work',
    saved: { recorded: false },
    props: { startNewDraft: true },
    expected: P05LinkedNativeFlow,
  },
  {
    name: 'unrelated resume opens create',
    saved: { recorded: false, document: { documentId: id(5) } },
    props: { resumeDraftId: id(6) },
    expected: P05CreateNativeFlow,
  },
  {
    name: 'different resume preserves pending linked work',
    saved: {
      recorded: false,
      document: { documentId: id(5) },
      pending: { key: id(7) },
    },
    props: { resumeDraftId: id(6) },
    expected: P05LinkedNativeFlow,
  },
  {
    name: 'different resume preserves unknown linked work',
    saved: {
      recorded: false,
      document: { documentId: id(5) },
      unknown: true,
    },
    props: { resumeDraftId: id(6) },
    expected: P05LinkedNativeFlow,
  },
  {
    name: 'return without saved linked work opens create',
    props: { returnDocumentId: id(4) },
    expected: P05CreateNativeFlow,
  },
  {
    name: 'unfinished saved work stays linked',
    saved: { recorded: false },
    expected: P05LinkedNativeFlow,
  },
  {
    name: 'pending saved work stays linked',
    saved: { recorded: true, pending: { key: id(7) } },
    expected: P05LinkedNativeFlow,
  },
  {
    name: 'unknown saved work stays linked',
    saved: { recorded: true, unknown: true },
    expected: P05LinkedNativeFlow,
  },
  {
    name: 'new entry preserves pending work',
    saved: { recorded: true, pending: { key: id(7) } },
    props: { startNewDraft: true },
    expected: P05LinkedNativeFlow,
  },
  {
    name: 'new entry preserves unknown work',
    saved: { recorded: true, unknown: true },
    props: { startNewDraft: true },
    expected: P05LinkedNativeFlow,
  },
  {
    name: 'matching resume stays linked',
    saved: { recorded: true, document: { documentId: id(5) } },
    props: { resumeDraftId: id(5) },
    expected: P05LinkedNativeFlow,
  },
  {
    name: 'matching return stays linked',
    saved: { recorded: true, source: { source_document_id: id(4) } },
    props: { returnDocumentId: id(4) },
    expected: P05LinkedNativeFlow,
  },
  {
    name: 'unrelated return opens create',
    saved: { recorded: true, source: { source_document_id: id(4) } },
    props: { returnDocumentId: id(6) },
    expected: P05CreateNativeFlow,
  },
])('$name', ({ saved, props, expected }) => {
  if (saved) journal.write(saved);
  expect(selectFlow(props).type).toBe(expected);
  expect(journal.read()).toEqual(saved ?? null);
});

test('explicit owner retains its identity even for a new entry', () => {
  const owner = createP05NativeOwner({ storage, onChange: () => undefined });
  const selected = selectFlow({ owner, startNewDraft: true });
  expect(selected.type).toBe(P05LinkedNativeFlow);
  expect(selected.props.owner).toBe(owner);
});

test.each([
  {pending: {key: id(11)}},
  {unknown: true},
  {ownerChecks: [{outcome: 'UNKNOWN'}]},
  {ownerChecks: [{outcome: 'IN_FLIGHT'}]},
])('new source entry cannot hide an unresolved legacy command %j', state => {
  manualJournal.write({mode: 'manual-create', ...state});
  const before = storage.keys().map(key => [key, storage.getString(key)]);
  expect(selectFlow({startNewDraft: true}).type).toBe(P05CreateNativeFlow);
  expect(storage.keys().map(key => [key, storage.getString(key)])).toEqual(before);
});

test('ordinary legacy draft can resume without conversion to a source order', () => {
  const old = {mode: 'manual-create', outcome: null, draftId: id(12)};
  manualJournal.write(old);
  expect(selectFlow().type).toBe(P05CreateNativeFlow);
  expect(manualJournal.read()).toEqual(old);
});

test('an untouched old form cannot keep forcing new entries back to manual creation', () => {
  const blank = {mode: 'manual-create', outcome: null, draftId: id(18), version: 0,
    accepted: [], form: {name: '', recipient: '', phone: '', group: '', plannedInput: '1'}};
  manualJournal.write(blank);
  expect(selectFlow().type).toBe(OutboundPickingNativeFlow);
  expect(manualJournal.read()).toEqual(blank);
});

test('explicit new source work keeps a resolved legacy journal unchanged', () => {
  const old = {mode: 'manual-create', outcome: 'recorded', documentId: id(13)};
  manualJournal.write(old);
  expect(selectFlow({startNewDraft: true}).type).toBe(OutboundPickingNativeFlow);
  expect(manualJournal.read()).toEqual(old);
});

test('both unresolved owners block new entry and preserve both original requests', () => {
  journal.write({pending: {key: id(14)}});
  manualJournal.write({pending: {key: id(15)}});
  expect(selectFlow({startNewDraft: true}).type).toBe(P05EntryBlocked);
  expect(journal.read()).toEqual({pending: {key: id(14)}});
  expect(manualJournal.read()).toEqual({pending: {key: id(15)}});
});

test('resume matches the actual staging draft ID without substituting the business ID', () => {
  journal.write({recorded: false, draftId: id(16), document: {documentId: id(17)}});
  expect(selectFlow({resumeDraftId: id(16)}).type).toBe(P05LinkedNativeFlow);
});

test('unreadable journal keeps linked recovery available', () => {
  journal.write({ recorded: false });
  const key = storage.keys().find(k => k.startsWith('hn-p05-linked-v1:'))!;
  storage.setString(key, '{invalid-json');
  expect(selectFlow().type).toBe(P05LinkedNativeFlow);
  expect(storage.getString(key)).toBe('{invalid-json');
});

test('unavailable session keeps linked recovery available', () => {
  clearSession();
  expect(selectFlow().type).toBe(P05LinkedNativeFlow);
});

test('create entry receives its navigation and draft callbacks', () => {
  const props: Props = {
    onExit: () => undefined,
    onViewDocument: () => undefined,
    onHistory: () => undefined,
    returnDocumentId: id(4),
    resumeDraftId: id(5),
    startNewDraft: true,
    onOpenDraftPicker: () => undefined,
    onSelectTab: () => undefined,
    footerActiveKey: 'outbound',
  };
  const selected = selectFlow(props);
  expect(selected.type).toBe(P05CreateNativeFlow);
  expect(selected.props).toEqual(props);
});
