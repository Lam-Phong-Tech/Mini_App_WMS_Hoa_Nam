/** Offline P01/native-owner wiring only; no auth or START/END transport. */
import React from 'react';
import Renderer from 'react-test-renderer';
import { AppProviders } from '../src/app/App';
import { AppShell } from '../src/app/AppShell';
import { LoginScreen } from '../src/features/auth/LoginScreen';
import { SessionConfirmationScreen } from '../src/features/auth/SessionConfirmationScreen';
import { apiClient } from '../src/api/client';
import { clearSession, setSession, updateSessionIdentity } from '../src/auth/session';
import { readShiftLocalOwners, readShiftLocalOwnerStatus } from '../src/shift/localOwners';
import { resetShiftState } from '../src/shift/shiftState';
import { createMemoryBackend, createStorage, getAppStorage, setAppStorageForTesting } from '../src/storage/storage';
import { resetTierCheckForTesting, setTierCheckForTesting } from '../src/services/wms/tierCheck';
import { actor, session, warehouse } from './fixtures/beReleasedReads20261024';

jest.mock('../src/features/auth/LoginScreen', () => ({ LoginScreen: () => null }));
jest.mock('../src/features/auth/SessionConfirmationScreen', () => ({ SessionConfirmationScreen: () => null }));

const credentials = { accessToken: 'offline-only', userId: actor, authSessionId: session, activeWarehouseId: warehouse };
const user = { id: actor, auth_session_id: session, name: 'Offline TEST', status: 'ACTIVE', active_warehouse_id: warehouse, warehouse_context: { status: 'READY' }, available_warehouses: [{ warehouse_id: warehouse, status: 'ACTIVE' }] };
let tree: Renderer.ReactTestRenderer | undefined;

beforeEach(() => {
  clearSession();
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  resetShiftState();
  setTierCheckForTesting({ status: 'matched', expected: 'dev-test', reported: 'dev-test' });
  jest.spyOn(apiClient, 'get').mockRejectedValue(Error('Offline transport disabled'));
  jest.spyOn(apiClient, 'request').mockRejectedValue(Error('Offline transport disabled'));
});
afterEach(async () => {
  await Renderer.act(async () => { tree?.unmount(); });
  tree = undefined;
  clearSession();
  resetShiftState();
  resetTierCheckForTesting();
  jest.restoreAllMocks();
});

async function mount() {
  await Renderer.act(async () => {
    tree = Renderer.create(<AppProviders><AppShell /></AppProviders>);
  });
}
async function login() {
  const onSuccess = tree!.root.findByType(LoginScreen).props.onSuccess;
  await Renderer.act(async () => { setSession(credentials); onSuccess(); });
}
async function identity(value = user) {
  await Renderer.act(async () => {
    tree!.root.findByType(SessionConfirmationScreen).props.onIdentityResolved(value);
  });
}

test('completed fresh login supplies native empty-inventory proof before START admission', async () => {
  await mount();
  await login();
  expect(readShiftLocalOwnerStatus().find(row => row.owner === 'P09')?.state).toBe('UNKNOWN');
  await identity();
  expect(readShiftLocalOwners()).toMatchObject({ state: 'CLEAN', coverageComplete: true, busy: false, pendingRequestIds: [] });
  expect(getAppStorage().has('work-shift.start.pending')).toBe(false);
});

test('restoring an existing login cannot supply fresh-login P09 proof', async () => {
  setSession(credentials);
  await mount();
  const before = getAppStorage().keys();
  await identity();
  expect(readShiftLocalOwnerStatus().find(row => row.owner === 'P09')).toMatchObject({ state: 'UNKNOWN', coverageComplete: false });
  expect(getAppStorage().keys()).toEqual(before);
});

test('fresh-login proof waits for the explicit warehouse context to become READY', async () => {
  await mount();
  await login();
  await identity({ ...user, active_warehouse_id: null, warehouse_context: { status: 'REQUIRED' } } as never);
  expect(readShiftLocalOwners().state).toBe('UNKNOWN');
  await Renderer.act(async () => { updateSessionIdentity({ activeWarehouseId: warehouse }); });
  await identity();
  expect(readShiftLocalOwners()).toMatchObject({ state: 'CLEAN', coverageComplete: true });
  expect(getAppStorage().has('work-shift.start.pending')).toBe(false);
});
