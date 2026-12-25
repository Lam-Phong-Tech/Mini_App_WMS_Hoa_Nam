import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { ThemeProvider } from '../src/theme/ThemeProvider';
import { P05FormChoice } from '../src/features/outbound/P05FormChoice';
import { P05CreateNativeFlow } from '../src/features/outbound/P05CreateNativeFlow';
import { createP05CreateOwner } from '../src/features/outbound/p05CreateOwner';
import { createP05CreateService } from '../src/services/wms/p05Create';
import type { P05Client } from '../src/services/wms/p05Outbound';
import { createMemoryBackend, createStorage } from '../src/storage/storage';

describe('P05.S01 P05FormChoice pickers (Người nhận, Nhóm hàng, Tỉnh/Thành phố, Phường/Xã)', () => {
  test('dialog presentation (Người nhận / Nhóm hàng) always renders search input, close button ×, radio cards, and Hủy / Áp dụng actions even for <= 3 options', async () => {
    const onChange = jest.fn();
    let tree!: Renderer.ReactTestRenderer;
    await act(async () => {
      tree = Renderer.create(
        <ThemeProvider>
          <P05FormChoice
            presentation="dialog"
            label="Người nhận *"
            icon="user"
            value="r1"
            options={[
              { id: 'r1', name: 'Đại lý Minh Phát' },
              { id: 'r2', name: 'Cửa hàng An Bình' },
              { id: 'walk-in', name: 'Khách vãng lai / khách mới' },
            ]}
            onChange={onChange}
            placeholder="Chọn người nhận"
          />
        </ThemeProvider>,
      );
    });

    const trigger = tree.root.findAll(
      n =>
        n.props.accessibilityRole === 'button' &&
        n.props.accessibilityLabel === 'Người nhận',
    )[0];
    expect(trigger).toBeDefined();

    await act(async () => {
      trigger.props.onPress();
    });

    // Search input must be visible even with 3 options
    const searchInput = tree.root.findAll(
      n => n.props.accessibilityLabel === 'Tìm Người nhận',
    )[0];
    expect(searchInput).toBeDefined();
    expect(searchInput.props.placeholder).toBe('Tìm nhanh…');

    // Header close button × must be visible
    const closeBtn = tree.root.findAll(
      n =>
        n.props.accessibilityRole === 'button' &&
        n.props.accessibilityLabel === 'Đóng',
    )[0];
    expect(closeBtn).toBeDefined();

    // Filter options via search input
    await act(async () => {
      searchInput.props.onChangeText('an binh');
    });

    const optionButtons = tree.root.findAll(
      n => String(n.type) === 'View' && n.props.accessibilityRole === 'radio',
    );
    expect(optionButtons).toHaveLength(1);
    expect(optionButtons[0].props.accessibilityLabel).toBe('Cửa hàng An Bình');

    // Select filtered option and click Áp dụng
    const pressableOption = tree.root.findAll(
      n =>
        n.props.accessibilityRole === 'radio' &&
        n.props.accessibilityLabel === 'Cửa hàng An Bình' &&
        typeof n.props.onPress === 'function',
    )[0];
    await act(async () => {
      pressableOption.props.onPress();
    });
    const applyBtn = tree.root.findAll(
      n =>
        n.props.accessibilityRole === 'button' &&
        n.props.accessibilityLabel === 'Áp dụng' &&
        typeof n.props.onPress === 'function',
    )[0];
    await act(async () => {
      applyBtn.props.onPress();
    });
    expect(onChange).toHaveBeenCalledWith('r2');

    await act(async () => {
      tree.unmount();
    });
  });

  test('popup presentation (Tỉnh / Thành phố, Phường / Xã) always renders search input and filters options', async () => {
    const onChange = jest.fn();
    let tree!: Renderer.ReactTestRenderer;
    await act(async () => {
      tree = Renderer.create(
        <ThemeProvider>
          <P05FormChoice
            presentation="popup"
            label="Tỉnh / Thành phố *"
            icon="pin"
            value="79"
            options={[
              { id: '79', name: 'Thành phố Hồ Chí Minh' },
              { id: '01', name: 'Thành phố Hà Nội' },
            ]}
            onChange={onChange}
            placeholder="Chọn Tỉnh / Thành phố"
          />
        </ThemeProvider>,
        {
          createNodeMock: () => ({
            measureInWindow: (
              cb: (x: number, y: number, w: number, h: number) => void,
            ) => cb(20, 220, 350, 48),
          }),
        },
      );
    });

    const trigger = tree.root.findAll(
      n =>
        n.props.accessibilityRole === 'button' &&
        n.props.accessibilityLabel === 'Tỉnh / Thành phố',
    )[0];
    expect(trigger).toBeDefined();

    await act(async () => {
      trigger.props.onPress();
    });

    const searchInput = tree.root.findAll(
      n => n.props.accessibilityLabel === 'Tìm Tỉnh / Thành phố',
    )[0];
    expect(searchInput).toBeDefined();
    expect(searchInput.props.placeholder).toBe('Tìm nhanh…');

    await act(async () => {
      searchInput.props.onChangeText('ha noi');
    });

    const optionButtons = tree.root.findAll(
      n => String(n.type) === 'View' && n.props.accessibilityRole === 'radio',
    );
    expect(optionButtons).toHaveLength(1);
    expect(optionButtons[0].props.accessibilityLabel).toBe('Thành phố Hà Nội');

    await act(async () => {
      tree.unmount();
    });
  });

  test('P05CreateNativeFlow P05.S01 auto-assigns PX document code and renders all 4 pickers with search inputs', async () => {
    const uid = (n: number) =>
      `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
    const scope = {
      actorId: uid(1),
      authSessionId: uid(2),
      warehouseId: uid(3),
    };
    let seq = 200;
    const client: P05Client = {
      async request<T>(r: any) {
        if (r.path.endsWith('/context')) {
          return {
            status: 200,
            data: {
              success: true,
              data: {
                document_number_assignment: 'WITH_DRAFT_SAVE',
                numbering: {
                  contract: 'p05-save-numbering-v1',
                  revision: 'p05-save-numbering-r1',
                  mode: 'MANUAL_CREATE_ONLY',
                  schema_ready: true,
                  allowed: false, // Even when allowed is false, read+save account gets PX code!
                  format: 'PX-YYYYMMDD-SEQUENCE',
                  cancel_policy: 'RETAIN_NEVER_REUSE',
                  source_linked_policy: 'KEEP_SOURCE_DOCUMENT_NO',
                  stock_effect: 'NONE',
                  save: {
                    method: 'PUT',
                    path: '/api/v1/mini-app/drafts/{draft_id}',
                    operation: 'OUTBOUND',
                    headers: {
                      'X-Outbound-Numbering-Contract': 'p05-save-numbering-v1',
                    },
                    response_field: 'data.document.document_no',
                  },
                },
                actor_id: scope.actorId,
                auth_session_id: scope.authSessionId,
                active_warehouse_id: scope.warehouseId,
                warehouse_context: { status: 'READY' },
                available_warehouses: [
                  {
                    warehouse_id: scope.warehouseId,
                    name: 'Kho Hoa Nam',
                    status: 'ACTIVE',
                  },
                ],
                permissions: {
                  read: true,
                  save: true,
                  record: true,
                  cancel: true,
                },
                record: { reconcile_mode: 'P03_LINKED' },
                address_contract: {
                  format: 'TEXT',
                  structured_codes_supported: false,
                },
              },
              meta: {
                contract: 'mini-app-p05-v1',
                numbering_contract: 'p05-save-numbering-v1',
                numbering_revision: 'p05-save-numbering-r1',
              },
            } as T,
            header: () => undefined,
          };
        }
        if (r.path === '/api/v1/recipients') {
          return {
            status: 200,
            data: {
              success: true,
              data: [
                {
                  agency_id: uid(6),
                  agency_name: 'Đại lý Minh Phát',
                  phone: '0901234567',
                  address: '12 Hoa Nam',
                  status: 'ACTIVE',
                },
              ],
              meta: { current_page: 1, per_page: 50, total: 1, last_page: 1 },
            } as T,
            header: () => undefined,
          };
        }
        if (r.path === '/api/v1/mini-app/products') {
          return {
            status: 200,
            data: {
              success: true,
              data: [
                {
                  sku_id: uid(7),
                  sku_code: 'XP420B',
                  sku_type: 'PRODUCT',
                  category_name: 'Máy in nhiệt',
                  brand_name: 'Hoa Nam',
                  status: 'ACTIVE',
                },
              ],
              meta: { current_page: 1, per_page: 50, total: 1, last_page: 1 },
            } as T,
            header: () => undefined,
          };
        }
        // Draft save with numbering
        const draftId = r.path.split('/')[5];
        return {
          status: 201,
          data: {
            success: true,
            data: {
              document: {
                document_kind: 'STAGING_DRAFT',
                document_id: draftId,
                scan_session_id: r.body.scan_session_id,
                auth_session_id: scope.authSessionId,
                warehouse_id: scope.warehouseId,
                operation: 'OUTBOUND',
                version: 1,
                status: 'DRAFT',
                stock_effect: 'NONE',
                codes_validated: false,
                codes: r.body.codes,
                form: r.body.form,
                title: r.body.title,
                document_no: 'PX-20261108-0001',
                numbering_status: 'ASSIGNED',
              },
              receipt: {
                request_id: r.headers?.['Idempotency-Key'] ?? uid(99),
                document_id: draftId,
                scan_session_id: r.body.scan_session_id,
                warehouse_id: scope.warehouseId,
                operation: 'OUTBOUND',
                command: 'SAVE',
                outcome: 'SUCCEEDED',
                version: 1,
                committed_at: '2026-11-08T10:00:00Z',
              },
            },
            meta: {
              contract: 'mini-app-p03-v1',
              numbering_contract: 'p05-save-numbering-v1',
              numbering_revision: 'p05-save-numbering-r1',
            },
          } as T,
          header: () => undefined,
        };
      },
    };
    let onOwnerChange: (() => void) | undefined;
    const owner = createP05CreateOwner({
      onChange: () => onOwnerChange?.(),
      service: createP05CreateService(client, () => ({
        userId: scope.actorId,
        authSessionId: scope.authSessionId,
        activeWarehouseId: scope.warehouseId,
        accessToken: 'TEST',
      })),
      storage: createStorage(createMemoryBackend()),
      getScope: () => scope,
      uuid: () => uid(++seq),
      geo: {
        provinces: async () => ({
          items: [
            { code: '79', name: 'Thành phố Hồ Chí Minh' },
            { code: '01', name: 'Thành phố Hà Nội' },
          ],
          stale: false,
        }),
        wards: async () => ({
          items: [{ code: '79001', name: 'Phường Bến Nghé' }],
          stale: false,
        }),
      },
    });

    let tree!: Renderer.ReactTestRenderer;
    function Harness() {
      const [, setTick] = React.useState(0);
      onOwnerChange = () => setTick(t => t + 1);
      return (
        <ThemeProvider>
          <P05CreateNativeFlow owner={owner} onExit={() => undefined} />
        </ThemeProvider>
      );
    }
    await act(async () => {
      tree = Renderer.create(<Harness />);
    });
    await act(async () => {
      await new Promise<void>(r => setTimeout(r, 20));
    });

    // Verify PX-20261108-0001 was auto-assigned on P05.S01
    expect(owner.snapshot().documentNo).toBe('PX-20261108-0001');
    const jsonText = JSON.stringify(tree.toJSON());
    expect(jsonText).toContain('PX-20261108-0001');
    expect(jsonText).toContain('Chọn Tỉnh/Thành phố và Phường/Xã trước');
    expect(jsonText).toContain('Số nguyên từ 1–99. Không nhỏ hơn số đã soạn.');

    // Verify Tỉnh / Thành phố opens the same dialog as Người nhận (search + radio + Hủy/Áp dụng)
    const provinceTrigger = tree.root.findAll(
      n =>
        n.props.accessibilityRole === 'button' &&
        n.props.accessibilityLabel === 'Tỉnh / Thành phố' &&
        typeof n.props.onPress === 'function',
    )[0];
    expect(provinceTrigger).toBeDefined();
    await act(async () => {
      provinceTrigger.props.onPress();
    });

    const provinceSearch = tree.root.findAll(
      n => n.props.accessibilityLabel === 'Tìm Tỉnh / Thành phố',
    )[0];
    expect(provinceSearch).toBeDefined();
    const hcmOption = tree.root.findAll(
      n =>
        n.props.accessibilityRole === 'radio' &&
        n.props.accessibilityLabel === 'Thành phố Hồ Chí Minh' &&
        typeof n.props.onPress === 'function',
    )[0];
    expect(hcmOption).toBeDefined();
    await act(async () => {
      hcmOption.props.onPress();
    });
    const applyProvince = tree.root.findAll(
      n =>
        n.props.accessibilityRole === 'button' &&
        n.props.accessibilityLabel === 'Áp dụng' &&
        typeof n.props.onPress === 'function',
    )[0];
    await act(async () => {
      applyProvince.props.onPress();
    });
    await act(async () => {
      await new Promise<void>(r => setTimeout(r, 20));
    });
    expect(owner.snapshot().form.province).toBe('79');
    expect(owner.snapshot().geo.wardsProvince).toBe('79');

    // Verify Phường / Xã also opens the same dialog as Người nhận
    const wardTrigger = tree.root.findAll(
      n =>
        n.props.accessibilityRole === 'button' &&
        n.props.accessibilityLabel === 'Phường / Xã' &&
        typeof n.props.onPress === 'function',
    )[0];
    expect(wardTrigger).toBeDefined();
    expect(wardTrigger.props.disabled).toBe(false);
    await act(async () => {
      wardTrigger.props.onPress();
    });
    const wardSearch = tree.root.findAll(
      n => n.props.accessibilityLabel === 'Tìm Phường / Xã',
    )[0];
    expect(wardSearch).toBeDefined();

    await act(async () => {
      tree.unmount();
    });
  });
});
