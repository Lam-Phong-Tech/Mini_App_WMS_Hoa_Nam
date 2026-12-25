import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { AppProviders } from '../src/app/App';
import { WarrantyIntakeScreen } from '../src/features/warranty/WarrantyIntakeScreen';
import {
  readP09Product,
  type P09ProductReadDeps,
} from '../src/features/warranty/p09ProductRead';
import type { P06Context, P06Event } from '../src/services/wms/p06Types';
import type { P09Resolved } from '../src/services/wms/p09Warranty';
import {
  createMemoryBackend,
  createStorage,
  setAppStorageForTesting,
} from '../src/storage/storage';
import { envelope, harness, id, resolved } from './fixtures/p09Mock';

beforeEach(() => {
  setAppStorageForTesting(createStorage(createMemoryBackend()));
});

function p06Ctx(ledger = true): P06Context {
  return {
    actor_id: id(1),
    auth_session_id: id(2),
    active_warehouse_id: id(3),
    warehouse_context: { status: 'READY', error_code: null },
    available_warehouses: [
      {
        warehouse_id: id(3),
        code: 'KHO-TONG',
        name: 'Kho tổng',
        status: 'ACTIVE',
      },
    ],
    warehouse_status: 'ACTIVE',
    read_only: true,
    identity_types: ['SKU', 'ITEM'],
    sku_scope: 'GLOBAL_MASTER_WITH_SELECTED_WAREHOUSE_STOCK',
    item_scope:
      'SELECTED_WAREHOUSE_HISTORY_OR_PERMITTED_WARRANTY_NOT_CURRENT_LOCATION',
    permissions: {
      items: true,
      skus: true,
      ledger,
      stock: true,
      warranty_view: true,
      warranty_manage: true,
      label_print_permission: false,
    },
  };
}

function mockMeta() {
  return {
    contract: 'mini-app-p06-v1' as const,
    snapshot: {
      id: id(99),
      observed_at: '2026-11-12T05:00:00Z',
      consistency: 'SINGLE_RESPONSE_DATABASE_SNAPSHOT' as const,
      cross_request_snapshot: false as const,
    },
    request_id: id(98),
    timestamp: '2026-11-12T05:00:00Z',
  };
}

function mockBridge(ledger = true, events: P06Event[] = []): P09ProductReadDeps['bridge'] {
  return {
    context: async () => ({ data: p06Ctx(ledger), meta: mockMeta() }),
    detail: async () => ({
      data: {
        identity: { type: 'ITEM', id: resolved.item_id },
        card: {
          card_type: 'ITEM',
          item_id: resolved.item_id,
          sku_id: resolved.sku_id,
          sku_code: 'D051812A',
          sku_name: 'Bộ cờ lê vòng lệch',
          category_name: 'Dụng cụ',
          brand_name: 'Hoa Nam',
          serial_number: resolved.serial_number,
          item_status: 'ISSUED',
          container_id: null,
          container_code: null,
          container_name: null,
          lot_code: null,
          batch_code: null,
        },
        stock: null,
        gallery: [],
      } as never,
      meta: mockMeta(),
    }),
    timeline: async () => ({
      data: events,
      meta: {
        ...mockMeta(),
        warehouse_id: id(3),
        identity_type: 'ITEM',
        page: 1,
        per_page: 25,
        last_page: 1,
        total: events.length,
        has_more: false,
        sources: { LEDGER: 'INCLUDED', WARRANTY: 'NOT_REQUESTED' },
        linkage_policy: 'EXPLICIT_IDS_ONLY',
        unlinked_warranty_policy: 'EXCLUDED_NO_INFERRED_SKU_OR_ITEM',
        quantity_policy: 'LEDGER_QTY_DELTA_WARRANTY_NULL',
      },
    }),
  };
}

const SAMPLE_ISSUE_EVENT: P06Event = {
  event_id: `LEDGER:${id(40)}`,
  source: 'LEDGER',
  source_event_id: id(40),
  occurred_at: '2026-11-12T05:14:33Z',
  event_type: 'ISSUE',
  signed_quantity: -1,
  quantity_applicability: 'STOCK_DELTA',
  item_id: resolved.item_id,
  from_status: 'IN_STOCK',
  to_status: 'ISSUED',
  document: {
    id: id(50),
    type: 'issue',
    number: 'PX-20261112121420',
    current_status: 'POSTED',
    can_open: true,
  },
};

async function flush() {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
  }
}

async function renderScreen(node: React.ReactElement) {
  let tree: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<AppProviders>{node}</AppProviders>);
    await flush();
  });
  return {
    tree: () => tree!,
    text: () => JSON.stringify(tree?.toJSON()),
    unmount: async () => {
      await ReactTestRenderer.act(async () => {
        tree?.unmount();
      });
    },
  };
}

describe('readP09Product customer auto-lookup', () => {
  it('lấy tên và SĐT khách hàng từ phiếu xuất qua timeline P06', async () => {
    const out = await readP09Product(resolved as P09Resolved, {
      bridge: mockBridge(true, [SAMPLE_ISSUE_EVENT]),
      get: (async (path: string) => {
        expect(path).toContain(`/outbound-documents/${id(50)}`);
        return {
          status: 200,
          data: {
            success: true,
            data: {
              id: id(50),
              recipient_name: 'Công ty Minh Phát',
              recipient_contact_phone: '0901234567',
              agency_id: null,
            },
          },
          header: () => undefined,
        };
      }) as P09ProductReadDeps['get'],
    });

    expect(out).toEqual({
      item_id: resolved.item_id,
      serial_number: resolved.serial_number,
      product_name: 'Bộ cờ lê vòng lệch',
      customer_name: 'Công ty Minh Phát',
      customer_phone: '0901234567',
    });
  });

  it('fallback sang /api/v1/recipients/{agency_id} khi phiếu xuất thiếu SĐT', async () => {
    const out = await readP09Product(resolved as P09Resolved, {
      bridge: mockBridge(true, [SAMPLE_ISSUE_EVENT]),
      get: (async (path: string) => {
        if (path.includes('/outbound-documents/')) {
          return {
            status: 200,
            data: {
              success: true,
              data: {
                id: id(50),
                recipient_name: 'Dự án nhà máy xử lý nước thải Ninh Bình',
                recipient_contact_phone: null,
                recipient_phone_snapshot: null,
                agency_id: id(60),
                packing_label: { customer_phone: '' },
              },
            },
            header: () => undefined,
          };
        }
        expect(path).toBe(`/api/v1/recipients/${id(60)}`);
        return {
          status: 200,
          data: {
            success: true,
            data: {
              agency_id: id(60),
              agency_name: 'Dự án nhà máy xử lý nước thải Ninh Bình',
              phone: '0901234599',
            },
          },
          header: () => undefined,
        };
      }) as P09ProductReadDeps['get'],
    });

    expect(out.customer_name).toBe('Dự án nhà máy xử lý nước thải Ninh Bình');
    expect(out.customer_phone).toBe('0901234599');
  });

  it('không làm hỏng tra cứu sản phẩm khi thiếu quyền hoặc API khách hàng lỗi', async () => {
    const out = await readP09Product(resolved as P09Resolved, {
      bridge: mockBridge(false, []),
      get: (async () => {
        throw new Error('forbidden');
      }) as P09ProductReadDeps['get'],
    });

    expect(out).toEqual({
      item_id: resolved.item_id,
      serial_number: resolved.serial_number,
      product_name: 'Bộ cờ lê vòng lệch',
    });
  });
});

describe('WarrantyIntakeScreen ẩn phần quét & tự điền khách hàng', () => {
  it('ẩn phần quét và form nhập lại khách hàng khi có đủ tên + SĐT theo serial', async () => {
    const h = harness(async options => {
      if (options.path.endsWith('/resolve-code')) return envelope(resolved);
      return envelope([]);
    });

    const view = await renderScreen(
      <WarrantyIntakeScreen
        initialCode={resolved.serial_number}
        scanAvailable={false}
        service={h.service}
        loadDefects={async () => ({ items: [] })}
        loadResolvedPresentation={async r => ({
          item_id: r.item_id,
          serial_number: r.serial_number ?? null,
          product_name: 'Máy in nhiệt XP-420B (Đen)',
          customer_name: 'Công ty Minh Phát',
          customer_phone: '0901 234 567',
        })}
        onBack={() => {}}
        onScan={() => {}}
      />,
    );

    const json = view.text();
    expect(json).not.toContain('Quét mã để tiếp nhận bảo hành');
    expect(json).toContain('1. Xác định sản phẩm');
    expect(json).toContain('Đã xác định thiết bị và khách hàng');
    expect(json).toContain('Công ty Minh Phát');
    expect(json).toContain('0901 234 567');
    expect(json).toContain('Đổi sản phẩm');
    expect(json).not.toContain('Thông tin khách hàng');

    const changeBtn = view
      .tree()
      .root.findAll(
        n => n.props.accessibilityLabel === 'Đổi sản phẩm' && typeof n.props.onPress === 'function',
      )[0];
    expect(changeBtn).toBeDefined();

    await ReactTestRenderer.act(async () => {
      changeBtn!.props.onPress();
      await flush();
    });

    const editingJson = view.text();
    expect(editingJson).toContain('Quét mã để tiếp nhận bảo hành');
    expect(editingJson).toContain('Giữ sản phẩm hiện tại');

    const keepBtn = view
      .tree()
      .root.findAll(
        n =>
          n.props.accessibilityLabel === 'Giữ sản phẩm hiện tại' &&
          typeof n.props.onPress === 'function',
      )[0];
    expect(keepBtn).toBeDefined();

    await ReactTestRenderer.act(async () => {
      keepBtn!.props.onPress();
      await flush();
    });

    expect(view.text()).not.toContain('Quét mã để tiếp nhận bảo hành');
    expect(view.text()).not.toContain('Thông tin khách hàng');
    await view.unmount();
  });

  it('vẫn ẩn phần quét nhưng giữ form khách hàng khi thiếu số điện thoại liên hệ', async () => {
    const h = harness(async options => {
      if (options.path.endsWith('/resolve-code')) return envelope(resolved);
      return envelope([]);
    });

    const view = await renderScreen(
      <WarrantyIntakeScreen
        initialCode={resolved.serial_number}
        scanAvailable={false}
        service={h.service}
        loadDefects={async () => ({ items: [] })}
        loadResolvedPresentation={async r => ({
          item_id: r.item_id,
          serial_number: r.serial_number ?? null,
          product_name: 'Bộ cờ lê vòng lệch',
          customer_name: 'Dự án Ninh Bình',
          customer_phone: null,
        })}
        onBack={() => {}}
        onScan={() => {}}
      />,
    );

    const json = view.text();
    expect(json).not.toContain('Quét mã để tiếp nhận bảo hành');
    expect(json).toContain('1. Xác định sản phẩm');
    expect(json).toContain('Đã xác định thiết bị từ mã bảo hành');
    expect(json).toContain('Thông tin khách hàng');
    expect(json).toContain('Dự án Ninh Bình');
    await view.unmount();
  });
});
