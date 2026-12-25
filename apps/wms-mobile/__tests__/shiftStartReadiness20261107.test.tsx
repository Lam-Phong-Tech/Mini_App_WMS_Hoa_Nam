/** Local source regression; no live request, END, START or journal cleanup. */
import React from 'react';
import Renderer from 'react-test-renderer';
import { AppProviders } from '../src/app/App';
import { SessionConfirmationScreen } from '../src/features/auth/SessionConfirmationScreen';
import { Button } from '../src/ui/Button';
import { clearSession, setSession } from '../src/auth/session';
import { parseShiftAdmission } from '../src/shift/admission';
import { publishShiftState, resetShiftState } from '../src/shift/shiftState';
import { registerShiftLocalOwner, REQUIRED_SHIFT_OWNERS } from '../src/shift/localOwners';
import type { LocalShiftEvidence } from '../src/shift/p14ShiftService';
import { getOrCreatePendingWorkShiftStart, markPendingWorkShiftStart, readPendingWorkShiftStart, type WorkShift } from '../src/services/wms/workShift';
import { createMemoryBackend, createStorage, getAppStorage, setAppStorageForTesting } from '../src/storage/storage';
import { actor, session, warehouse } from './fixtures/beReleasedReads20261024';

const owner = { actorId: actor, authSessionId: session, warehouseId: warehouse };
const clean: LocalShiftEvidence = { state: 'CLEAN', revision: 'offline', coverageComplete: true, busy: false, pendingRequestIds: [] };
const user = { id: actor, auth_session_id: session, name: 'Local TEST', status: 'ACTIVE', active_warehouse_id: warehouse, warehouse_context: { status: 'READY' as const }, available_warehouses: [{ warehouse_id: warehouse, name: 'Kho TEST', status: 'ACTIVE' }] };
const releases: (() => void)[] = [];
let p09: LocalShiftEvidence;
let trees: Renderer.ReactTestRenderer[] = [];

beforeEach(() => {
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  clearSession();
  setSession({ accessToken: 'offline-only', userId: actor, authSessionId: session, activeWarehouseId: warehouse });
  resetShiftState();
  publishShiftState(null, owner, undefined, parseShiftAdmission({
    contract: 'p01-p14-admission-v1', revision: 'p01-p14-admission-r1',
    actor_id: actor, auth_session_id: session, warehouse_id: warehouse,
    warehouse_context: { status: 'READY' }, mode: 'ENABLED', tracked_family: true,
    current_state: 'NO_ACTIVE_SHIFT', current_state_source: 'OWNED_ACTIVE_SHIFT_QUERY',
    owner_fence_required: true, new_tracked_start_supported: true, unavailable_reason: null,
    current_shift_id: null, current_tracking_contract: null, new_shift_tracking_contract: 'p14-shift-v1',
    legacy_upgrade_allowed: false, legacy_fallback_authorized: false, local_state_verified: false,
    owner_coverage: 'PARTIAL_EXPLICIT_OWNER_PROTOCOLS', pending_start_end_policy: 'RECONCILE_ORIGINAL_IDENTITY_BEFORE_NEW_START',
    admission_scope: 'SERVER_CHECK_ONLY_REQUIRES_LOCAL_RECONCILIATION_AND_USER_INTENT',
    freshness: 'REOBSERVE_BEFORE_START_SERVER_REVALIDATES', observed_at: '2026-11-07T01:00:00.000000Z',
  }, null, owner));
  p09 = { ...clean };
  for (const name of REQUIRED_SHIFT_OWNERS)
    releases.push(registerShiftLocalOwner(name, () => name === 'P09' ? p09 : clean));
});

afterEach(async () => {
  await Renderer.act(async () => trees.forEach(tree => tree.unmount()));
  trees = [];
  releases.splice(0).forEach(release => release());
  clearSession();
  resetShiftState();
});

async function mount() {
  const startShift = jest.fn(async (): Promise<WorkShift> => { throw Error('A test must not dispatch START'); });
  let tree!: Renderer.ReactTestRenderer;
  await Renderer.act(async () => {
    tree = Renderer.create(<AppProviders><SessionConfirmationScreen
      fetchUser={async () => user}
      fetchShift={async () => null}
      fetchWarehouses={async () => ({ items: [{ id: warehouse, name: 'Kho TEST', status: 'ACTIVE' }] })}
      startShift={startShift}
      onContinue={() => undefined}
      onLoggedOut={() => undefined}
    /></AppProviders>);
  });
  trees.push(tree);
  const button = (label: string) => tree.root.findAllByType(Button).find(node => (node.props.accessibilityLabel ?? node.props.label) === label)!;
  return { tree, button, startShift };
}

test.each([
  { ...clean, state: 'UNKNOWN' as const },
  { ...clean, state: 'DIRTY' as const },
  { ...clean, coverageComplete: false },
  { ...clean, busy: true },
  { ...clean, pendingRequestIds: ['original-request-only'] },
])('tracked START shows the blocking owner before a new intent can be prepared: %j', async evidence => {
  p09 = evidence;
  const before = getAppStorage().keys();
  const view = await mount();
  expect(view.button('Bắt đầu ca').props.disabled).toBe(true);
  expect(JSON.stringify(view.tree.toJSON())).toContain('Bảo hành');
  expect(view.button('Kiểm tra lại điều kiện bắt đầu ca')).toBeDefined();
  await Renderer.act(async () => { await view.button('Kiểm tra lại điều kiện bắt đầu ca').props.onPress(); });
  expect(view.button('Bắt đầu ca').props.disabled).toBe(true);
  expect(readPendingWorkShiftStart()).toBeUndefined();
  expect(getAppStorage().keys()).toEqual(before);
  expect(view.startShift).not.toHaveBeenCalled();
});

test('a stale enabled click rechecks owners, preserves uncertainty, and recheck alone never dispatches', async () => {
  const view = await mount();
  expect(view.button('Bắt đầu ca').props.disabled).toBe(false);
  const stalePress = view.button('Bắt đầu ca').props.onPress;
  p09 = { ...clean, state: 'UNKNOWN', pendingRequestIds: ['original-request-only'] };
  await Renderer.act(async () => { await stalePress(); });
  expect(readPendingWorkShiftStart()).toBeUndefined();
  expect(view.startShift).not.toHaveBeenCalled();
  expect(view.button('Bắt đầu ca').props.disabled).toBe(true);
  expect(JSON.stringify(view.tree.toJSON())).toContain('Bảo hành');
  p09 = { ...clean };
  await Renderer.act(async () => { await view.button('Kiểm tra lại điều kiện bắt đầu ca').props.onPress(); });
  expect(view.button('Bắt đầu ca').props.disabled).toBe(false);
  expect(view.startShift).not.toHaveBeenCalled();
  expect(readPendingWorkShiftStart()).toBeUndefined();
});

test('an existing original START intent keeps its reconciliation path and key', async () => {
  const original = getOrCreatePendingWorkShiftStart(session, warehouse, actor);
  markPendingWorkShiftStart('UNKNOWN');
  p09 = { ...clean, state: 'UNKNOWN' };
  const view = await mount();
  expect(view.button('Bắt đầu ca').props.disabled).toBe(false);
  expect(readPendingWorkShiftStart()?.idempotencyKey).toBe(original.idempotencyKey);
  expect(view.startShift).not.toHaveBeenCalled();
});

test('known tracked family still shows local blockers when advisory metadata is absent', async () => {
  publishShiftState(null, owner);
  p09 = { ...clean, state: 'UNKNOWN' };
  const view = await mount();
  expect(view.button('Bắt đầu ca').props.disabled).toBe(true);
  expect(readPendingWorkShiftStart()).toBeUndefined();
  expect(view.startShift).not.toHaveBeenCalled();
});
