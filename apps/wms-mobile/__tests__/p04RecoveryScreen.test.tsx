import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { AppProviders } from '../src/app/App';
import { Dialog } from '../src/ui/Dialog';
import { InboundReviewScreen } from '../src/features/inbound/InboundReviewScreen';
import { P04NativeFlow } from '../src/features/inbound/P04NativeFlow';
import { P17ScanExceptions } from '../src/features/scan/P17ScanExceptions';
import { getActiveSession, setSession, clearSession } from '../src/auth/session';
import { sameP03Scope } from '../src/services/wms/p03Drafts';
import {
  createP04Flow,
  type P04FlowState,
} from '../src/features/inbound/p04Flow';
import { initialInboundDraft } from '../src/features/inbound/inboundDraft';
import {
  createMemoryBackend,
  createStorage,
  setAppStorageForTesting,
} from '../src/storage/storage';
jest.mock('../src/features/inbound/p04Flow', () => ({
  createP04Flow: jest.fn(),
}));

const scope = {
  actorId: '04040404-0404-4404-8404-000000000001',
  authSessionId: '04040404-0404-4404-8404-000000000002',
  warehouseId: '04040404-0404-4404-8404-000000000003',
};
const identity = {
  documentId: '04040404-0404-4404-8404-000000000004',
  scanSessionId: '04040404-0404-4404-8404-000000000005',
};
const operationKey = '04040404-0404-4404-8404-000000000006';
const session = {
  accessToken: 'offline-recovery-fixture',
  userId: scope.actorId,
  authSessionId: scope.authSessionId,
  activeWarehouseId: scope.warehouseId,
};
const context = {
  actor_id: scope.actorId,
  auth_session_id: scope.authSessionId,
  active_warehouse_id: scope.warehouseId,
  warehouse_context: { status: 'READY' },
  warehouse_status: 'ACTIVE',
  inbound_supported: true,
  permissions: { read: true, save: true, record: true, cancel: true },
  available_warehouses: [{ warehouse_id: scope.warehouseId, name: 'Confirmed fixture warehouse', status: 'ACTIVE' }],
};
function ownerFixture(state: P04FlowState, onChange: (next: P04FlowState) => void) {
  return {
    begin: async () => { onChange(state); return true; },
    dispose: jest.fn(),
    view: jest.fn(),
    check: jest.fn(),
    snapshot: () => state,
    isCurrent: (expected: NonNullable<P04FlowState['run']>) => {
      const active = getActiveSession();
      return active?.userId === scope.actorId &&
        active.authSessionId === scope.authSessionId &&
        active.activeWarehouseId === scope.warehouseId &&
        expected.id === state.run!.id &&
        expected.identity.documentId === identity.documentId &&
        expected.identity.scanSessionId === identity.scanSessionId &&
        sameP03Scope(expected.scope, scope);
    },
  };
}
beforeEach(() => {
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  setSession(session);
});
afterEach(clearSession);

test.each(['FAILED', 'UNKNOWN'] as const)(
  'restored %s has recovery actions while S03 stays locked without false loading',
  async outcome => {
    setAppStorageForTesting(createStorage(createMemoryBackend()));
    const state = {
      phase: 'ready',
      types: [],
      busy: false,
      resume: false,
      context,
      run: {
        id: identity.documentId,
        ui: { ...initialInboundDraft, warehouseId: scope.warehouseId, warehouseName: 'Confirmed fixture warehouse', step: 2, name: 'Retained' },
        identity,
        scope,
        items: [],
        rows: [],
        closed: false,
        pending: {
          command: 'RECORD',
          outcome,
          key: operationKey,
          version: 2,
          body: { warehouse_id: scope.warehouseId, scan_session_id: identity.scanSessionId },
        },
      },
    } as unknown as P04FlowState;
    const api = ownerFixture(state, () => undefined);
    (createP04Flow as jest.Mock).mockImplementation(({ onChange }) => {
      api.begin = async () => { onChange(state); return true; };
      return api;
    });
    let tree!: Renderer.ReactTestRenderer;
    await act(async () => {
      tree = Renderer.create(
        <AppProviders>
          <P04NativeFlow onExit={() => undefined} />
        </AppProviders>,
      );
    });
    const screens = tree.root.findAllByType(InboundReviewScreen);
    if (outcome === 'UNKNOWN') {
      expect(screens).toHaveLength(0);
      const exception = tree.root.findByType(P17ScanExceptions);
      expect(exception.props.view.panel).toBe('P17.S04');
      expect(exception.props.view.identity).toEqual({
        operationKey, draftId: identity.documentId, scanSessionId: identity.scanSessionId,
        version: 2, command: 'RECORD',
      });
      const original = JSON.parse(JSON.stringify(state.run!.pending));
      expect(exception.props.isCurrent()).toBe(true);
      act(() => setSession({ ...session, authSessionId: '04040404-0404-4404-8404-000000000099' }));
      expect(exception.props.isCurrent()).toBe(false);
      await act(async () => exception.props.onCheck());
      expect(api.check).not.toHaveBeenCalled();
      expect(state.run!.pending).toEqual(original);
      expect(tree.root.findAllByType(Dialog).filter(d => d.props.visible)).toHaveLength(0);
      await act(async () => tree.unmount());
      return;
    }
    if (!screens.length)
      throw new Error(
        'Restored screen unavailable: ' + JSON.stringify(tree.toJSON()),
      );
    const screen = screens[0];
    expect(screen.props.recording).toBe(false);
    expect(screen.props.locked).toBe(true);
    const shown = tree.root.findAllByType(Dialog).filter(d => d.props.visible);
    expect(shown).toHaveLength(1);
    expect(shown[0].props.dismissible).toBe(false);
    expect(shown[0].props.title).toBe('Thông tin phiếu nhập');
    const content = JSON.stringify(tree.toJSON());
    expect(content).toContain(
      'Kiểm tra để sửa phiếu',
    );
    await act(async () => tree.unmount());
  },
);

test('current server review excludes rejected cached codes from valid counts but preserves saved draft data', async () => {
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  const code = {
    key: 'kept',
    raw: 'REGISTERED-OLD',
    sku: 'SKU-A',
    quantity: 1,
    source: 'MANUAL',
    at: 1,
  };
  const state = {
    phase: 'ready',
    types: [],
    busy: false,
    resume: false,
    context,
    run: {
      id: identity.documentId,
      scope,
      ui: { ...initialInboundDraft, warehouseId: scope.warehouseId, warehouseName: 'Confirmed fixture warehouse', step: 2, name: 'Kept', codes: [code] },
      items: [{ raw_code: code.raw, quantity: 1, scan_source: 'MANUAL' }],
      identity,
      closed: false,
    },
    review: {
      can_record: false,
      items: [
        {
          raw_code: code.raw,
          outcome: 'REJECTED',
          reason_code: 'ITEM_ALREADY_REGISTERED',
          message: 'Mã đã đăng ký; không nhập lại.',
        },
      ],
    },
  } as unknown as P04FlowState;
  (createP04Flow as jest.Mock).mockImplementation(({ onChange }) => ownerFixture(state, onChange));
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      <AppProviders>
        <P04NativeFlow onExit={() => undefined} />
      </AppProviders>,
    );
  });
  const review = tree.root.findByType(InboundReviewScreen);
  expect(review.props.draft.codes).toEqual([]);
  expect(review.props.canSend).toBe(false);
  expect(review.props.revalidationErrors).toEqual([
    { raw: code.raw, message: 'Mã đã đăng ký; không nhập lại.' },
  ]);
  expect(state.run!.ui.codes).toEqual([code]);
  expect(state.run!.items).toHaveLength(1);
  await act(async () => tree.unmount());
});
