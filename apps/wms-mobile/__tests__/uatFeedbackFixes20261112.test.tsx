import React from 'react';
import { AppState, Dimensions, Image, PermissionsAndroid, Platform, StyleSheet, View } from 'react-native';
import { Camera } from 'react-native-camera-kit';
import Renderer, { act } from 'react-test-renderer';
import { apiClient } from '../src/api/client';
import { AppProviders } from '../src/app/App';
import { clearSession, setSession } from '../src/auth/session';
import { P12Screen } from '../src/features/documents/p12/P12Screen';
import { createP12Service } from '../src/features/documents/p12/service';
import { P08HistoryScreen } from '../src/features/history/P08HistoryScreen';
import { P08Text } from '../src/features/history/P08Presentation';
import { BusinessScanScreen } from '../src/features/scan/BusinessScanScreen';
import { P19NativeFlow } from '../src/features/warranty/p19/P19NativeFlow';
import { createP19NativeController } from '../src/features/warranty/p19/p19NativeController';
import { WarrantyCaseDetail } from '../src/features/warranty/WarrantyCaseDetail';
import { WarrantyListScreen } from '../src/features/warranty/WarrantyListScreen';
import { P09Photo } from '../src/features/warranty/P09Presentation';
import { resetTierCheckForTesting, setTierCheckForTesting } from '../src/services/wms/tierCheck';
import { fetchPostedWarrantyComponentHistoryDocument, P20_CONTRACT } from '../src/services/wms/warrantyComponentRead';
import { createMemoryBackend, createStorage, setAppStorageForTesting } from '../src/storage/storage';
import { ThemeProvider } from '../src/theme/ThemeProvider';
import { Button } from '../src/ui/Button';
import { context as p08Context, event as p08Event, harness as p08Harness } from './fixtures/p08Mock';
import { caseRow as p09CaseRow, envelope as p09Envelope, harness as p09Harness, id as p09Id, pageMeta as p09PageMeta } from './fixtures/p09Mock';
import * as m from './fixtures/p12Protocol';
import { linkedServer as p19LinkedServer, scope as p19Scope } from './fixtures/p19LinkedServer';

jest.mock('react-native-camera-kit', () => {
  const R = require('react');
  return {
    Camera: (props: unknown) => R.createElement('NativeCameraBridge', props),
    CameraType: { Back: 'back', Front: 'front' },
  };
});

const textOf = (tree: Renderer.ReactTestRenderer) => JSON.stringify(tree.toJSON());

async function pressControl(tree: Renderer.ReactTestRenderer, label: string) {
  await act(async () => {
    const target =
      tree.root.findAllByType(Button).find(b => b.props.label === label) ??
      tree.root.findAll(
        n =>
          n.props.accessibilityLabel === label &&
          typeof n.props.onPress === 'function',
      )[0];
    if (!target) throw new Error('Control not found: ' + label);
    target.props.onPress();
  });
}

beforeEach(() => {
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  clearSession();
  setSession({
    accessToken: 'test',
    userId: m.actor,
    authSessionId: m.session,
    activeWarehouseId: m.warehouse,
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
  resetTierCheckForTesting();
  clearSession();
});

test('Bulk scan does not show blocking "Đã thêm mã" popup on accepted scans and still shows failure dialog', async () => {
  jest.useFakeTimers();
  jest.replaceProperty(Platform, 'OS', 'android');
  AppState.currentState = 'active';
  jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
  jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue('granted');
  setTierCheckForTesting({ status: 'matched', expected: 'dev-test' });

  const onScan = jest.fn(async (raw: string) =>
    raw.includes('FAIL')
      ? { accepted: false, message: 'Mã không thuộc phiếu này.' }
      : { accepted: true, message: 'Đã thêm mã hợp lệ. Tồn kho chưa thay đổi.' },
  );

  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      <AppProviders>
        <BusinessScanScreen
          title="Nhập kho"
          documentName="PN-BULK-01"
          sessionLabel="Phiên quét nhập kho"
          layout="board"
          doneLabel="Kiểm tra phiếu"
          scannedCount={0}
          p04Context={{
            documentRef: 'PN-BULK-01',
            codes: [],
            attempts: [],
            warehouseName: 'Kho tổng Hoa Nam',
          }}
          onScan={onScan}
          onDone={jest.fn()}
          onBack={jest.fn()}
        />
      </AppProviders>,
    );
  });

  try {
    await pressControl(tree, 'Bật camera');
    const cb = tree.root.findByType(Camera).props.onReadCode;
    await act(async () => {
      cb({ nativeEvent: { codeStringValue: 'HN1|SKU=A|ITEM=001', codeFormat: 'qr' } });
    });
    expect(textOf(tree)).not.toContain('Đã thêm mã');
    expect(textOf(tree)).not.toContain('Đã hiểu');

    await act(async () => {
      jest.advanceTimersByTime(600);
    });
    await act(async () => {
      cb({ nativeEvent: { codeStringValue: 'HN1|SKU=A|ITEM=002', codeFormat: 'qr' } });
    });
    expect(onScan).toHaveBeenCalledTimes(2);
    expect(textOf(tree)).not.toContain('Đã thêm mã');

    await act(async () => {
      jest.advanceTimersByTime(600);
    });
    await act(async () => {
      cb({ nativeEvent: { codeStringValue: 'HN1|SKU=A|ITEM=FAIL', codeFormat: 'qr' } });
    });
    expect(textOf(tree)).toContain('Không thể thêm mã');
    expect(textOf(tree)).toContain('Mã không thuộc phiếu này.');
  } finally {
    await act(async () => tree.unmount());
  }
});

test('P12 exact event account references remain distinct from historical snapshots; numeric quantity without unit remains visible', async () => {
  const transport = m.mockTransport();
  const routes = transport.control.replace as Record<string, unknown>;
  const secondActor = '01a19a47-c4e4-703b-b137-3751c3a7aca6';
  const postedActor = '01a06fa1-b7d4-7189-9065-965c88be7ccb';
  const outId = m.outbound;

  const baseOutbound = m.stock('outbound', 11) as Record<string, any>;
  const outboundRow = {
    ...baseOutbound,
    id: outId,
    status: 'POSTED',
    document_no: 'PX-20261112121420',
    created_by: m.actor,
    submitted_by: postedActor,
    submitted_at: '2026-11-12T05:14:29.000000Z',
    posted_by: postedActor,
    posted_at: '2026-11-12T05:14:33.000000Z',
    item_matches: [{ id: 'm1', matched_at: '2026-11-12 12:14:28.747078+07', matched_by: secondActor }],
    status_history: [
      {
        id: '22222222-2222-4222-8222-222222222001',
        stock_document_id: outId,
        from_status: 'DRAFT',
        to_status: 'SCANNING',
        action: 'scan_start',
        changed_by: secondActor,
        created_at: '2026-11-12T05:14:28.000000Z',
        note: 'Bắt đầu quét',
      },
      {
        id: '22222222-2222-4222-8222-222222222002',
        stock_document_id: outId,
        from_status: 'SCANNING',
        to_status: 'POSTED',
        action: 'post_issue',
        changed_by: postedActor,
        created_at: '2026-11-12T05:14:33.000000Z',
        note: 'Ghi sổ',
      },
    ],
  };

  routes['/api/v1/mini-app/outbound-documents'] = (q: any) =>
    m.response(m.list('outbound', q, [outboundRow]));
  routes['/api/v1/mini-app/outbound-documents/' + outId] = () =>
    m.response(m.detail(outboundRow as any, 'outbound'));
  routes['/api/v1/mini-app/outbound-documents/' + outId + '/scan-entries'] = () => {
    const rows = [
      {
        id: '33333333-3333-4333-8333-333333333001',
        line_id: m.id(24),
        document_id: outId,
        sku_id: m.id(70),
        sku_code: 'SKU-NO-UNIT',
        sku_name: 'Sản phẩm chưa có ĐVT',
        unit: null,
        quantity: 8,
        item_id: m.id(80),
        container_id: null,
        status: 'ACTIVE',
        serial_number: 'SN-001',
        raw_code: 'HN1|SKU=NO-UNIT|ITEM=001',
        scan_source: null,
      },
    ];
    return m.response(m.scans(outId, 'ACTIVE', {}, rows as any, m.summary(rows) as any));
  };
  routes['/api/v1/mini-app/warranty-cases/' + m.caseId] = () => {
    const w = m.warranty('detail', { ...m.warrantyRow(), created_by: postedActor } as any);
    return m.response(w);
  };
  routes['/api/v1/users/' + secondActor] = () =>
    m.response({ success: true, data: { user_id: secondActor, display_name: 'Nhân viên Kiểm Hàng' } });
  routes['/api/v1/users/' + postedActor] = () =>
    m.response({ success: true, data: { user_id: postedActor, display_name: 'Quản trị viên 02' } });

  const user: any = {
    id: m.actor,
    auth_session_id: m.session,
    active_warehouse_id: m.warehouse,
    warehouse_context: { status: 'READY' },
    available_warehouses: [{ warehouse_id: m.warehouse, status: 'ACTIVE', name: 'Kho kiểm thử' }],
    permissions: [...m.context().rights, 'iam.user.view'],
  };
  const client: any = {
    async get(path: string, options: any) {
      const response = await transport.request(
        'https://p12.invalid' + path + '?' + new URLSearchParams(options?.query ?? {}),
        {
          method: 'GET',
          headers: { Authorization: 'Bearer test', ...(options?.headers ?? {}) },
          signal: options?.signal,
        },
      );
      return {
        status: response.status,
        data: await response.json(),
        header: (key: string) => response.headers.get(key),
      };
    },
  };
  const service = createP12Service(() => ({ user }), { client, origin: 'https://p12.invalid' });

  const wDoc = await service.detail('warranty', m.caseId);
  expect((wDoc.source as any).creator?.display_name).toBe('Quản trị viên 02');

  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      <AppProviders>
        <P12Screen
          user={user}
          service={service}
          initialDocument={{ type: 'outbound', id: outId, tab: 'events' }}
          onBack={jest.fn()}
          onOwnerIntent={jest.fn()}
        />
      </AppProviders>,
    );
  });

  try {
    await act(async () => {
      await Promise.resolve();
    });
    const historyJson = textOf(tree);
    expect(historyJson).toContain('Quản trị viên 02');
    expect(historyJson).not.toContain('Nhân viên Kiểm Hàng');
    expect(historyJson).toContain('Người thực hiện theo ID đã ghi nhận');

    await pressControl(tree, 'Xem lịch sử chi tiết');
    const detailModalJson = textOf(tree);
    expect(detailModalJson).toContain('Người thực hiện: Nhân viên Kiểm Hàng');
    expect(detailModalJson).toContain('Người thực hiện: Quản trị viên 02');
    expect(detailModalJson).not.toContain('Mã người thực hiện');

    await pressControl(tree, 'Đóng');
    await pressControl(tree, 'Sản phẩm');
    await act(async () => {
      await Promise.resolve();
    });
    const productsJson = textOf(tree);
    expect(productsJson).toContain('"8"');
  } finally {
    await act(async () => tree.unmount());
  }
});

test('P08 keeps VALID distinct from authoritative ACCEPTED totals and does not invent rejected counts', async () => {
  const h = p08Harness((body, url) => {
    if (url.pathname.endsWith('/records')) {
      body.data = [
        { ...p08Event(10, 'SCAN', 9), status: 'VALID' },
      ];
    } else if (url.pathname.includes('/scan-sessions/')) {
      body.meta.total = 1;
      Object.assign(body.data, {
        total: 1,
        accepted: 0,
        duplicate: 0,
        other: 1,
        statusTotals: { VALID: 1 },
        events: [{ ...p08Event(10, 'SCAN', 9), status: 'VALID' }],
      });
    }
  });

  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      <ThemeProvider>
        <P08HistoryScreen
          context={p08Context()}
          service={h.api}
          onBack={jest.fn()}
          onOpenDocument={jest.fn()}
        />
      </ThemeProvider>,
    );
  });

  try {
    await pressControl(tree, 'Xem chi tiết');
    await pressControl(tree, 'Xem phiên quét');
    const json = textOf(tree);
    const session = tree.root.findAllByType(View).find(node => node.props.testID === 'P08.session.detail');
    expect(session).toBeDefined();
    const cards = session!.findAllByType(View).filter(node =>
      typeof node.props.testID === 'string' && node.props.testID.startsWith('P08.session.metric.'));
    expect(cards.map(node => node.props.testID).sort()).toEqual([
      'P08.session.metric.total', 'P08.session.metric.accepted',
      'P08.session.metric.duplicate', 'P08.session.metric.other',
    ].sort());
    const cardValues = (key: string) => {
      const card = cards.find(node => node.props.testID === 'P08.session.metric.' + key);
      expect(card).toBeDefined();
      return card!.findAllByType(P08Text).map(value => value.props.children);
    };
    expect(cardValues('total')).toEqual(['Tổng lượt quét', '1']);
    expect(cardValues('accepted')).toEqual(['Được chấp nhận', '0', 'ACCEPTED']);
    expect(cardValues('duplicate')).toEqual(['Đọc trùng', '0', 'DUPLICATE']);
    expect(cardValues('other')).toEqual(['Trạng thái khác', '1', 'Ngoài ACCEPTED/DUPLICATE']);
    const breakdown = session!.findAllByType(View).find(node => node.props.testID === 'P08.session.otherBreakdown');
    expect(breakdown).toBeDefined();
    expect(breakdown!.findAllByType(P08Text).map(value => value.props.children)).toEqual([
      'Chi tiết nhóm trạng thái khác', 'Đã nằm trong tổng phía trên, không cộng thêm.',
      'Hợp lệ · VALID', '1',
    ]);
    expect(breakdown!.findAllByType(View).filter(node =>
      typeof node.props.testID === 'string' && node.props.testID.startsWith('P08.session.metric.'))).toHaveLength(0);
    expect(Number(cardValues('total')[1])).toBe(
      Number(cardValues('accepted')[1]) + Number(cardValues('duplicate')[1]) + Number(cardValues('other')[1]));
    expect(json).not.toContain('Bị từ chối');
  } finally {
    await act(async () => tree.unmount());
  }
});

test('P20 accepts PHP empty array totals_by_unit: [] when SKU unit is null instead of failing Mở phiếu linh kiện', async () => {
  const caseId = '11111111-1111-4111-8111-111111111020';
  const docId = '1cd30260-ff9b-4cab-b359-700aa7c7169d';
  const lineId = '22222222-2222-4222-8222-222222222020';
  const client: any = {
    get: jest.fn(async () => ({
      status: 200,
      data: {
        success: true,
        data: {
          document: {
            id: docId,
            component_issue_no: 'CID-20261112-0008',
            warranty_case_id: caseId,
            warehouse_id: m.warehouse,
            status: 'POSTED',
            posted_at: '2026-11-12T08:00:00Z',
          },
          lines: [
            {
              id: lineId,
              sku_code: 'LK-001',
              sku_name: 'Linh kiện chưa có ĐVT',
              unit: null,
              unit_source: 'NOT_RECORDED',
              issued_qty: 1,
              quantity_status: 'CONFIRMED',
              items: [
                {
                  status: 'POSTED',
                  line_id: lineId,
                  raw_code: 'LK-RAW-1',
                  raw_code_status: 'RECORDED',
                },
              ],
            },
          ],
          history: {
            contract: P20_CONTRACT,
            is_operation_receipt: false,
            read_stock_effect: 'NONE',
            quantity_total: 1,
            quantity_status: 'CONFIRMED',
            totals_by_unit: [],
          },
        },
        meta: {
          component_history_contract: P20_CONTRACT,
          warehouse_id: m.warehouse,
          read_only: true,
          operation_receipt: false,
        },
      },
    })),
  };

  const doc = await fetchPostedWarrantyComponentHistoryDocument(caseId, docId, {}, client);
  expect(doc.documentNumber).toBe('CID-20261112-0008');
  expect(doc.quantityTotal).toBe(1);
  expect(doc.totalsByUnit).toBeNull();
});

test('WarrantyCaseDetail hydrates CID number, real count, and stacks component task actions cleanly', async () => {
  const docId = '1cd30260-ff9b-4cab-b359-700aa7c7169d';
  const caseData = {
    ...p09CaseRow(),
    status: 'REPAIRING' as const,
    ownership: { policy: 'PERSISTED_WARRANTY_OWNER_BEFORE_TOTAL' as const },
    capabilities: {
      attachments_read: true,
      attachments_download: true,
      posted_component_issues_read: true,
    },
  };
  const h = p09Harness((o: { path: string }) => {
    if (o.path.endsWith('/component-issues')) {
      return p09Envelope(
        [
          {
            component_issue_document_id: docId,
            warranty_case_id: caseData.warranty_case_id,
            status: 'POSTED',
            can_open: true,
            detail_url: '/api/v1/mini-app/warranty-component-issues/' + docId,
          },
        ],
        { ...p09PageMeta, total: 1 },
      );
    }
    if (o.path.endsWith('/' + caseData.warranty_case_id)) {
      return p09Envelope(caseData, {
        scope_policy: 'PERSISTED_WARRANTY_OWNER_BEFORE_TOTAL',
      });
    }
    return p09Envelope([], { ...p09PageMeta, total: 0 });
  });
  const warehouseId = p09Id(3);
  const p20Meta = {
    component_history_contract: P20_CONTRACT,
    warehouse_id: warehouseId,
    read_only: true,
    operation_receipt: false,
  };
  const lineId = '22222222-2222-4222-8222-222222222099';
  setSession({
    accessToken: 'offline-token',
    userId: p09Id(1),
    authSessionId: p09Id(2),
    activeWarehouseId: warehouseId,
  });
  const getSpy = jest.spyOn(apiClient, 'get').mockImplementation(async (path: string) => {
    if (path.endsWith('/component-issues')) {
      return {
        status: 200,
        data: {
          success: true,
          data: [
            {
              component_issue_document_id: docId,
              document_no: 'CID-20261112-0008',
              warranty_case_id: caseData.warranty_case_id,
              warehouse_id: warehouseId,
              status: 'POSTED',
              posted_at: '2026-11-12T08:00:00Z',
              can_open: true,
              detail_url: '/api/v1/mini-app/warranty-component-issues/' + docId,
            },
          ],
          meta: { ...p20Meta, total: 1, page: 1, per_page: 20, hasMore: false, nextCursor: null, nextPage: null },
        },
      } as any;
    }
    return {
      status: 200,
      data: {
        success: true,
        data: {
          document: {
            id: docId,
            component_issue_no: 'CID-20261112-0008',
            warranty_case_id: caseData.warranty_case_id,
            warehouse_id: warehouseId,
            status: 'POSTED',
            posted_at: '2026-11-12T08:00:00Z',
          },
          lines: [
            {
              id: lineId,
              sku_code: 'LK-001',
              sku_name: 'Linh kiện test',
              unit: null,
              unit_source: 'NOT_RECORDED',
              issued_qty: 1,
              quantity_status: 'CONFIRMED',
              items: [{ status: 'POSTED', line_id: lineId, raw_code: 'LK-1', raw_code_status: 'RECORDED' }],
            },
          ],
          history: {
            contract: P20_CONTRACT,
            is_operation_receipt: false,
            read_stock_effect: 'NONE',
            quantity_total: 1,
            quantity_status: 'CONFIRMED',
            totals_by_unit: [],
          },
        },
        meta: p20Meta,
      },
    } as any;
  });

  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      <AppProviders>
        <WarrantyCaseDetail
          service={h.service}
          warrantyCase={caseData}
          initialTab="parts"
          onBack={jest.fn()}
          onIssueComponents={jest.fn()}
          onOpenComponent={jest.fn()}
        />
      </AppProviders>,
    );
  });
  await act(async () => {
    await new Promise(r => setTimeout(r, 20));
  });
  await act(async () => {
    await new Promise(r => setTimeout(r, 20));
  });
  try {
    const json = textOf(tree);
    expect(json).toContain('CID-20261112-0008');
    expect(json).toContain('1 linh kiện trong 1 phiếu đã tải');
    expect(json).not.toContain('Chưa đủ dữ liệu số lượng linh kiện.');
  } finally {
    getSpy.mockRestore();
    await act(async () => tree.unmount());
  }
});

test('P19 keeps full mobile typography scale on 360px phones instead of shrinking to 73%', async () => {
  const dimSpy = jest.spyOn(Dimensions, 'get').mockReturnValue({ width: 360, height: 760, scale: 2, fontScale: 1 } as any);
  const server = p19LinkedServer();
  let seq = 40;
  const controller = createP19NativeController({
    getScope: () => p19Scope as any,
    caseId: m.id(4),
    presentation: {
      caseLabel: 'BH-360',
      productName: 'Thiết bị test 360px',
      status: 'REPAIRING',
    },
    offlineRequest: server.request,
    uuid: () => m.id(++seq),
  });
  await controller.initialize();
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      <AppProviders>
        <P19NativeFlow controller={controller} scanAvailable={false} onBack={jest.fn()} />
      </AppProviders>,
    );
  });
  try {
    const headerTitle = tree.root.findAll(
      n => typeof n.props.children === 'string' && n.props.children === 'Xuất linh kiện bảo hành',
    )[0];
    const titleFont = StyleSheet.flatten(headerTitle.props.style).fontSize;
    expect(titleFont).toBeGreaterThanOrEqual(17);
  } finally {
    dimSpy.mockRestore();
    await act(async () => tree.unmount());
  }
});

test('P09.S01 WarrantyListScreen top-aligns card photo & chevron, renders product image with fallback, and matches prototype flow', async () => {
  const rowWithImage = {
    ...p09CaseRow(),
    warranty_case_code: 'BH-IMG-001',
    sku_name: 'Bộ cờ lê vòng lệch',
    sku_image_url: 'https://khohoanamdev.lptech.info.vn/api/v1/pv/product-images/00000000-0000-4000-8000-000000000001.jpg',
    reported_defect: 'Không cắt giấy / Lỗi dao cắt dài nhiều chữ vẫn hiển thị rõ',
  };
  const h = p09Harness(() => p09Envelope([rowWithImage], { ...p09PageMeta, total: 1 }));
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      <AppProviders>
        <WarrantyListScreen
          service={h.service}
          onBack={jest.fn()}
          onScan={jest.fn()}
          onManualEntry={jest.fn()}
          onCreateWithoutCode={jest.fn()}
          onOpenCase={jest.fn()}
        />
      </AppProviders>,
    );
  });
  try {
    const json = textOf(tree);
    expect(json).not.toContain('Không có mã / mất tem');
    const card = tree.root.findAll(
      n => n.props.accessibilityLabel === 'Xem chi tiết hồ sơ BH-IMG-001' && typeof n.props.onPress === 'function',
    )[0];
    expect(StyleSheet.flatten(card.props.style).alignItems).toBe('flex-start');
    const photo = card.findByType(P09Photo);
    expect(photo.props.compact).toBe(true);
    const img = photo.findByType(Image);
    expect(img.props.source).toEqual({ uri: rowWithImage.sku_image_url });
    await act(async () => {
      img.props.onError({});
    });
    expect(photo.findAllByType(Image)).toHaveLength(0);
  } finally {
    await act(async () => tree.unmount());
  }
});
