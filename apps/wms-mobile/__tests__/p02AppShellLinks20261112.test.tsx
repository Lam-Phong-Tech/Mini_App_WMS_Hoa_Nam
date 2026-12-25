jest.mock('../src/auth/session', () => {
  const real = jest.requireActual('../src/auth/session');
  return { ...real, hydrateSession: jest.fn(async () => real.getSession()) };
});
jest.mock('../src/auth/tokenRefresh', () => ({
  ...jest.requireActual('../src/auth/tokenRefresh'),
  recoverAfterRestart: () => ({ outcome: 'clean' }),
}));
jest.mock('../src/auth/useForegroundSessionCheck', () => ({
  useForegroundSessionCheck: () => {},
}));
jest.mock('../src/features/home/HomeScreen', () => ({
  HomeScreen: () => null,
}));
jest.mock('../src/features/auth/SessionConfirmationScreen', () => ({
  SessionConfirmationScreen: () => null,
}));
jest.mock('../src/features/auth/P14ShiftScreen', () => ({
  P14ShiftScreen: () => null,
}));
jest.mock('../src/features/notifications/P13NotificationsScreen', () => ({
  P13NotificationsScreen: () => null,
}));
jest.mock('../src/features/documents/p12/P12Screen', () => ({
  P12Screen: () => null,
}));
jest.mock('../src/features/inbound/P04NativeFlow', () => ({
  P04NativeFlow: () => null,
}));
jest.mock('../src/features/warranty/P21ResumeScreen', () => ({
  P21ResumeScreen: () => null,
}));
jest.mock('../src/features/scan/ScanTaskPickerScreen', () => ({
  ScanTaskPickerScreen: () => null,
}));

import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { AppProviders } from '../src/app/App';
import { AppShell } from '../src/app/AppShell';
import { HomeScreen } from '../src/features/home/HomeScreen';
import { SessionConfirmationScreen } from '../src/features/auth/SessionConfirmationScreen';
import { P04NativeFlow } from '../src/features/inbound/P04NativeFlow';
import { P12Screen } from '../src/features/documents/p12/P12Screen';
import { P21ResumeScreen } from '../src/features/warranty/P21ResumeScreen';
import { ScanTaskPickerScreen } from '../src/features/scan/ScanTaskPickerScreen';
import { BottomNav } from '../src/ui/BottomNav';
import { setSession, clearSession } from '../src/auth/session';
import {
  createStorage,
  createMemoryBackend,
  setAppStorageForTesting,
} from '../src/storage/storage';
import { resetShiftState } from '../src/shift/shiftState';
import { setTierCheckForTesting } from '../src/services/wms/tierCheck';
import type { P03ActiveDraftSummary } from '../src/services/wms/p03DraftPolicy';
import { context, id } from './fixtures/p08Mock';

let tree: Renderer.ReactTestRenderer;

async function flush() {
  await act(async () => {
    await new Promise<void>(resolve => setTimeout(resolve, 20));
  });
}

beforeEach(async () => {
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  clearSession();
  resetShiftState();
  setSession(context().session!);
  setTierCheckForTesting({
    status: 'matched',
    expected: 'dev-test',
    reported: 'dev-test',
  });
  await act(async () => {
    tree = Renderer.create(
      <AppProviders>
        <AppShell />
      </AppProviders>,
    );
  });
  await act(async () => {
    const p = tree.root.findByType(SessionConfirmationScreen).props;
    p.onIdentityResolved(context().user);
    p.onContinue({
      shift_id: id(8),
      actor_id: id(1),
      auth_session_id: id(2),
      warehouse_id: id(3),
      status: 'ACTIVE',
      version: 1,
      started_at: '2026-10-23T01:00:00Z',
      ended_at: null,
      preview_ready: true,
    } as any);
  });
});

afterEach(async () => {
  await act(async () => tree.unmount());
  jest.restoreAllMocks();
  clearSession();
});

test('Home receives onResumeDraft and exiting Inbound opened from Home/Scan returns to Home', async () => {
  const home = tree.root.findByType(HomeScreen);
  expect(typeof home.props.onResumeDraft).toBe('function');

  // Switch to scan tab first, resume an INBOUND draft from there, and exit.
  await act(async () => {
    tree.root.findAllByType(BottomNav).at(-1)!.props.onSelect('scan');
  });
  await flush();
  const scanPicker = tree.root.findByType(ScanTaskPickerScreen);
  const inboundDraft: P03ActiveDraftSummary = {
    document_id: id(55),
    document_kind: 'STAGING_DRAFT',
    scan_session_id: id(95),
    operation: 'INBOUND',
    status: 'DRAFT',
    form: {},
    codes: [],
    version: 1,
    auth_session_id: id(2),
    warehouse_id: id(3),
    codes_validated: false,
    business_document_id: null,
    business_status: null,
    last_request_id: null,
    stock_effect: 'NONE',
  };

  await act(async () => {
    scanPicker.props.onResumeDraft(inboundDraft);
  });
  await flush();
  const inbound = tree.root.findByType(P04NativeFlow);
  expect(inbound.props.resumeDraftId).toBe(id(55));

  await act(async () => {
    inbound.props.onExit();
  });
  await flush();
  expect(tree.root.findAllByType(HomeScreen)).toHaveLength(1);
});

test('Home onResumeDraft for COMPONENT_ISSUE passes extracted warranty_case_id to P21', async () => {
  const home = tree.root.findByType(HomeScreen);
  const caseId = id(77);
  const componentDraft: P03ActiveDraftSummary = {
    document_id: id(56),
    document_kind: 'STAGING_DRAFT',
    scan_session_id: id(96),
    operation: 'COMPONENT_ISSUE',
    status: 'DRAFT',
    form: { p19: { warranty_case_id: caseId } },
    codes: [],
    version: 1,
    auth_session_id: id(2),
    warehouse_id: id(3),
    codes_validated: false,
    business_document_id: null,
    business_status: null,
    last_request_id: null,
    stock_effect: 'NONE',
  };

  await act(async () => {
    home.props.onResumeDraft(componentDraft);
  });
  await flush();
  const p21 = tree.root.findByType(P21ResumeScreen);
  expect(p21.props.caseId).toBe(caseId);
});

test('onHome clears pending Home KPI queue filter before returning to Home', async () => {
  const home = tree.root.findByType(HomeScreen);
  await act(async () => {
    home.props.onOpenPendingDocuments('inbound');
  });
  await flush();
  const p12 = tree.root.findByType(P12Screen);
  expect(p12.props.initialQueue).toMatchObject({ source: 'inbound' });

  await act(async () => {
    p12.props.onBack();
  });
  await flush();
  expect(tree.root.findAllByType(HomeScreen)).toHaveLength(1);

  await act(async () => {
    tree.root.findAllByType(BottomNav).at(-1)!.props.onSelect('documents');
  });
  await flush();
  expect(tree.root.findByType(P12Screen).props.initialQueue).toBeUndefined();
});
