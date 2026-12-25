import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider } from '../src/theme/ThemeProvider';
import { HomeScreen } from '../src/features/home/HomeScreen';
import { clearSession, setSession } from '../src/auth/session';
import { resetShiftState } from '../src/shift/shiftState';
import {
  createMemoryBackend,
  createStorage,
  setAppStorageForTesting,
} from '../src/storage/storage';
import type { UseHomeSummaryDeps } from '../src/features/home/useHomeSummary';
import type { P03ActiveDraftSummary } from '../src/services/wms/p03DraftPolicy';
import { id } from './fixtures/p08Mock';

const warehouse = '02020202-0202-4202-8202-000000000003';
const user = {
  id: 'ui-actor',
  auth_session_id: 'ui-family',
  active_warehouse_id: warehouse,
  name: 'Nguyễn Minh Anh',
  warehouse_scope_ids: [warehouse],
  permissions: [
    'warehouse.view',
    'inbound.view',
    'inbound.create',
    'inbound.scan',
    'outbound.view',
    'outbound.request.manual_create',
    'outbound.scan',
    'warranty.view',
  ],
};

function makeDraft(
  docId: string,
  operation: P03ActiveDraftSummary['operation'],
  docNo: string | null,
  codesCount: number,
): P03ActiveDraftSummary {
  return {
    document_id: docId,
    document_kind: 'STAGING_DRAFT',
    scan_session_id: id(99),
    operation,
    status: 'DRAFT',
    title: docNo ?? undefined,
    document_no: docNo,
    form: {
      metadata: {
        name: docNo ?? undefined,
      },
    },
    codes: Array.from({ length: codesCount }, (_, index) => ({
      raw_code: `CODE-${index + 1}`,
    })),
    version: 1,
    auth_session_id: user.auth_session_id,
    warehouse_id: warehouse,
    codes_validated: false,
    business_document_id: null,
    business_status: null,
    last_request_id: null,
    stock_effect: 'NONE',
  };
}

function baseDeps(
  overrides: Partial<UseHomeSummaryDeps> = {},
): UseHomeSummaryDeps {
  return {
    fetchUser: async () => user,
    fetchWarehouse: async () => ({
      id: warehouse,
      name: 'Kho Hoa Nam',
      status: 'ACTIVE',
    }),
    fetchShift: async () => null,
    fetchUnread: async () => 3,
    fetchStockSummary: async () => ({
      warehouseId: warehouse,
      authorizationScope: 'WAREHOUSE_SCOPED',
      inbound: { pending: 3, posted: 0 },
      outbound: { pending: 2, posted: 0 },
      warranty: { open: 4, ownershipComplete: false },
    }),
    fetchRecentDocuments: async () => [
      {
        id: id(10),
        number: null,
        type: 'outbound',
        status: 'SCANNING',
        createdAt: '2026-10-28T08:15:00+07:00',
      },
    ],
    capabilities: {
      stockSummary: true,
      warehouseListFilter: true,
      stableCreatedAtSort: true,
      warrantyWarehouseScope: false,
      recentAggregate: true,
    },
    ...overrides,
  };
}

function flattenText(node: Renderer.ReactTestInstance): string {
  return node.children
    .map(child =>
      typeof child === 'string' ? child : flattenText(child),
    )
    .join(' ');
}

let tree: Renderer.ReactTestRenderer | undefined;

beforeEach(() => {
  jest.useFakeTimers({
    doNotFake: ['queueMicrotask', 'setImmediate', 'nextTick'],
  });
  jest.setSystemTime(new Date('2026-10-29T03:00:00Z'));
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  clearSession();
  resetShiftState();
  setSession({
    accessToken: 'offline-only',
    userId: user.id,
    authSessionId: user.auth_session_id,
    activeWarehouseId: warehouse,
  });
});

afterEach(async () => {
  if (tree) await act(() => tree!.unmount());
  tree = undefined;
  clearSession();
  resetShiftState();
  jest.useRealTimers();
});

async function mount(props: Partial<React.ComponentProps<typeof HomeScreen>>) {
  await act(async () => {
    tree = Renderer.create(
      <SafeAreaProvider>
        <ThemeProvider>
          <HomeScreen {...props} />
        </ThemeProvider>
      </SafeAreaProvider>,
    );
  });
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  return tree!;
}

test('renders Phiếu đang làm below KPIs and above Tác vụ kho and invokes onResumeDraft', async () => {
  const inboundDraft = makeDraft(id(41), 'INBOUND', 'PN-0005', 0);
  const outboundDraft = makeDraft(id(42), 'OUTBOUND', 'PX-0005', 2);
  const onResumeDraft = jest.fn();
  const onOpenComponentResume = jest.fn();

  const view = await mount({
    deps: baseDeps({
      fetchActiveDrafts: async () => ({
        scope: {
          actorId: user.id,
          authSessionId: user.auth_session_id,
          warehouseId: warehouse,
        },
        limit: 3,
        total: 2,
        reached: false,
        items: [inboundDraft, outboundDraft],
      }),
    }),
    onResumeDraft,
    onOpenComponentResume,
  });

  const card = view.root.findByProps({ testID: 'hn-home-active-drafts' });
  const text = flattenText(card);
  expect(text).toContain('Phiếu đang làm');
  expect(text).toContain('PN-0005 · Nhập kho');
  expect(text).toContain('Tiếp tục phiếu đang làm · 0 mã');
  expect(text).toContain('PX-0005 · Xuất kho');
  expect(text).toContain('Tiếp tục phiếu đang làm · 2 mã');

  const kpiIndex = view.root
    .findAll(n => typeof n.props?.testID === 'string' && n.props.testID.startsWith('hn-home-'))
    .map(n => n.props.testID);
  expect(kpiIndex.indexOf('hn-home-active-drafts')).toBeGreaterThan(
    kpiIndex.indexOf('hn-home-kpis'),
  );
  expect(kpiIndex.indexOf('hn-home-active-drafts')).toBeLessThan(
    kpiIndex.indexOf('hn-home-task-grid'),
  );

  // Never reintroduces P21 shortcut testID or callback on Home.
  expect(
    view.root.findAllByProps({ testID: 'hn-home-component-resume' }),
  ).toHaveLength(0);

  await act(async () => {
    view.root
      .findByProps({ testID: 'hn-home-active-draft-' + id(42) })
      .props.onPress();
  });
  expect(onResumeDraft).toHaveBeenCalledTimes(1);
  expect(onResumeDraft).toHaveBeenCalledWith(outboundDraft);
  expect(onOpenComponentResume).not.toHaveBeenCalled();

  // Record with missing number uses safe accessibility label instead of "null".
  const record = view.root.findByProps({ testID: 'hn-home-record' });
  expect(record.props.accessibilityLabel).toBe('Mở chứng từ chưa xác minh mã');
});

test('hides Phiếu đang làm when there are no active drafts or fetchActiveDrafts rejects non-fatally', async () => {
  const view = await mount({
    deps: baseDeps({
      fetchActiveDrafts: async () => {
        throw new Error('drafts endpoint unavailable');
      },
    }),
  });

  expect(
    view.root.findAllByProps({ testID: 'hn-home-active-drafts' }),
  ).toHaveLength(0);
  expect(
    view.root.findAllByProps({ testID: 'hn-home-error-modal' }),
  ).toHaveLength(0);
  expect(
    view.root.findByProps({ testID: 'hn-home-task-grid' }),
  ).toBeDefined();
});
