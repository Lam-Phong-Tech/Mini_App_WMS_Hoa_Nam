import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { AppProviders } from '../src/app/App';
import { P04Action, P04Frame } from '../src/features/inbound/P04Frame';
import { P04Icon } from '../src/features/inbound/P04Icon';
import { P05CreateNativeFlow } from '../src/features/outbound/P05CreateNativeFlow';
import { P05LinkedNativeFlow } from '../src/features/outbound/P05NativeFlow';
import { P05ReviewContent } from '../src/features/outbound/P05ReviewContent';
import {
  createP05CreateOwner,
  type P05CreateState,
} from '../src/features/outbound/p05CreateOwner';
import { createP05NativeOwner } from '../src/features/outbound/p05NativeOwner';
import type {
  AcceptedCode,
  Context,
  Snapshot,
  Source,
} from '../src/features/outbound/linked/types';
import { createMemoryBackend, createStorage } from '../src/storage/storage';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const context: Context = {
  actor_id: id(1),
  auth_session_id: id(2),
  active_warehouse_id: id(3),
  warehouse_context: { status: 'READY' },
  available_warehouses: [
    { warehouse_id: id(3), name: 'Kho trung tâm', status: 'ACTIVE' },
  ],
  permissions: { read: true, save: true, cancel: true, record: true },
  record: { reconcile_mode: 'P03_LINKED' },
  address_contract: { format: 'TEXT', structured_codes_supported: false },
};

const accepted: AcceptedCode[] = [
  {
    raw: 'SN-XP420B-001',
    source: 'CAMERA',
    itemId: id(11),
    skuId: id(21),
    sku: 'XP-420B',
    skuName: 'Máy in hóa đơn XP-420B',
    quantity: 1,
  },
  {
    raw: 'SN-ZD421-002',
    source: 'MANUAL',
    itemId: id(12),
    skuId: id(22),
    sku: 'ZD421',
    skuName: 'Máy in mã vạch Zebra ZD421',
    quantity: 1,
  },
];

const sourceDoc: Source = {
  source_kind: 'WMS_OUTBOUND_DOCUMENT',
  source_document_id: id(4),
  document_id: id(4),
  source_version: 1,
  warehouse_id: id(3),
  outbound_request_id: id(6),
  doc_no: 'PX-20261111-0002',
  status: 'DRAFT',
  planned_total_qty: 2,
  lines: [
    {
      line_id: id(31),
      sku_id: id(21),
      sku_code: 'XP-420B',
      sku_name: 'Máy in hóa đơn XP-420B',
      planned_qty: 1,
      scanned_qty: 1,
    },
    {
      line_id: id(32),
      sku_id: id(22),
      sku_code: 'ZD421',
      sku_name: 'Máy in mã vạch Zebra ZD421',
      planned_qty: 1,
      scanned_qty: 1,
    },
  ],
  recipient: {
    agency_id: null,
    name: 'Đại lý Minh Phát',
    phone: '0901234567',
    address: '123 Nguyễn Trãi',
  },
  note: null,
  created_at: '2026-11-11T08:00:00Z',
  expires_at: '2026-11-12T08:00:00Z',
  address_format: 'TEXT',
  address_dataset_version: null,
};

describe('TC_UAT_08 / TC_UAT_09 / TC_UAT_10 P05 outbound UAT v5 fixes', () => {
  test.each([1, 2, 3] as const)(
    'TC_UAT_08: Xuất kho step %s header renders chevron-left (<) instead of arrow-left (<-)',
    async step => {
      const storage = createStorage(createMemoryBackend());
      const manualBase = createP05CreateOwner({ storage });
      const manualSnap = manualBase.snapshot();
      const manualState: P05CreateState = {
        ...manualSnap,
        step,
        context,
        accepted,
        form: {
          ...manualSnap.form,
          recipient: 'Đại lý Minh Phát',
          phone: '0901234567',
          province: '79',
          provinceName: 'TP. Hồ Chí Minh',
          ward: '26734',
          wardName: 'Phường Bến Nghé',
          address: '123 Nguyễn Trãi',
          group: 'Máy in',
          plannedInput: '2',
        },
      };
      const manualOwner = {
        ...manualBase,
        snapshot: () => manualState,
        initialize: jest.fn(async () => true),
        leave: () => {},
        canRecord: () => true,
        isDirty: () => false,
      };

      let tree!: Renderer.ReactTestRenderer;
      await act(async () => {
        tree = Renderer.create(
          <AppProviders>
            <P05CreateNativeFlow owner={manualOwner} onExit={() => {}} />
          </AppProviders>,
        );
      });

      try {
        const frame = tree.root.findByType(P04Frame);
        expect(frame.props.title).toBe('Xuất kho');
        const backBtn = tree.root.find(
          n =>
            n.props.accessibilityRole === 'button' &&
            n.props.accessibilityLabel === 'Quay lại' &&
            typeof n.props.onPress === 'function',
        );
        const backIcons = backBtn.findAllByType(P04Icon);
        expect(backIcons).toHaveLength(1);
        expect(backIcons[0]!.props.name).toBe('chevron-left');
        expect(backIcons[0]!.props.name).not.toBe('arrow-left');
      } finally {
        await act(async () => tree.unmount());
      }
    },
  );

  test('TC_UAT_09: P05ReviewContent never renders NFC assignment buttons on product rows even when expanded', () => {
    let tree!: Renderer.ReactTestRenderer;
    act(() => {
      tree = Renderer.create(
        <P05ReviewContent
          documentNo="PX-20261111-0001"
          warehouse="Kho trung tâm"
          recipient="Đại lý Minh Phát"
          phone="0901234567"
          address="123 Nguyễn Trãi"
          group="Máy in"
          planned={2}
          accepted={accepted}
          onEditDelivery={() => {}}
        />,
      );
    });

    try {
      const collapsedJson = JSON.stringify(tree.toJSON());
      expect(collapsedJson).toContain('Kiểm tra phiếu xuất');
      expect(collapsedJson).toContain('Sửa thông tin giao hàng');
      expect(collapsedJson).not.toContain('Gán thẻ NFC cho sản phẩm này');
      expect(collapsedJson).not.toContain('Nạp NFC');
      expect(
        tree.root.findAll(
          n =>
            typeof n.props.testID === 'string' &&
            n.props.testID.startsWith('p05-nfc-assign-'),
        ),
      ).toHaveLength(0);

      const expandAll = tree.root.find(
        n =>
          n.props.accessibilityRole === 'button' &&
          n.props.accessibilityLabel === 'Xem tất cả mã đã soạn' &&
          typeof n.props.onPress === 'function',
      );
      act(() => expandAll.props.onPress());

      const expandedJson = JSON.stringify(tree.toJSON());
      expect(expandedJson).toContain('SN-XP420B-001');
      expect(expandedJson).toContain('SN-ZD421-002');
      expect(expandedJson).not.toContain('Gán thẻ NFC');
      expect(expandedJson).not.toContain('Nạp NFC');
    } finally {
      act(() => tree.unmount());
    }
  });

  test.each(['manual', 'linked'] as const)(
    'TC_UAT_09: %s step 3 renders Kiểm tra phiếu xuất heading only once, hides NFC buttons, and submits cleanly without NFC',
    async kind => {
      const storage = createStorage(createMemoryBackend());
      const send = jest.fn(async () => true);
      const save = jest.fn(async () => true);

      const manualBase = createP05CreateOwner({ storage });
      const manualSnap = manualBase.snapshot();
      const manualState: P05CreateState = {
        ...manualSnap,
        step: 3,
        context,
        accepted,
        form: {
          ...manualSnap.form,
          recipient: 'Đại lý Minh Phát',
          phone: '0901234567',
          province: '79',
          provinceName: 'TP. Hồ Chí Minh',
          ward: '26734',
          wardName: 'Phường Bến Nghé',
          address: '123 Nguyễn Trãi',
          group: 'Máy in',
          plannedInput: '2',
        },
      };
      const manualOwner = {
        ...manualBase,
        snapshot: () => manualState,
        initialize: jest.fn(async () => true),
        leave: () => {},
        canRecord: () => true,
        isDirty: () => false,
        save,
        send,
      };

      const linkedBase = createP05NativeOwner({ storage, onChange: () => {} });
      const linkedState: Snapshot = {
        ...linkedBase.snapshot(),
        step: 3,
        source: sourceDoc,
        context,
        accepted,
        document: {
          documentId: id(4),
          actorId: id(1),
          authSessionId: id(2),
          warehouseId: id(3),
          scanSessionId: id(5),
          warehouseName: 'Kho trung tâm',
          number: 'PX-20261111-0002',
          recipient: 'Đại lý Minh Phát',
          phone: '0901234567',
          address: '123 Nguyễn Trãi',
          note: '',
          planned: 2,
          group: 'Máy in',
        },
      };
      const linkedOwner = {
        ...linkedBase,
        snapshot: () => linkedState,
        initialize: jest.fn(async () => true),
        start: jest.fn(() => true),
        leave: () => {},
        canRecord: () => true,
        save,
        send,
      };

      let tree!: Renderer.ReactTestRenderer;
      await act(async () => {
        tree = Renderer.create(
          <AppProviders>
            {kind === 'manual' ? (
              <P05CreateNativeFlow
                owner={manualOwner}
                onExit={() => {}}
              />
            ) : (
              <P05LinkedNativeFlow
                owner={linkedOwner}
                returnDocumentId={id(4)}
                onExit={() => {}}
              />
            )}
          </AppProviders>,
        );
      });

      try {
        const json = JSON.stringify(tree.toJSON());
        expect(json.match(/Kiểm tra phiếu xuất/g) ?? []).toHaveLength(1);
        expect(json).toContain(
          'Xem lại thông tin, số lượng và danh sách sản phẩm trước khi gửi lên Web',
        );
        expect(json).not.toContain('trước khi gửi duyệt.');
        expect(json).not.toContain('Thông tin phiếu xuất');
        expect(json).not.toContain('Gán thẻ NFC');
        expect(json).not.toContain('Nạp NFC');

        const review = tree.root.findByType(P05ReviewContent);
        expect(review).toBeDefined();

        const expectedSubmitLabel =
          kind === 'manual' ? 'Gửi phiếu lên Web' : 'Gửi duyệt';
        const submit = tree.root
          .findAllByType(P04Action)
          .find(n => n.props.label === expectedSubmitLabel);
        expect(submit).toBeDefined();
        await act(async () => {
          submit!.props.onPress();
        });
        expect(send).toHaveBeenCalledTimes(1);
      } finally {
        await act(async () => tree.unmount());
      }
    },
  );

  test('TC_UAT_10: P05CreateNativeFlow step 4 triggers onHistory with the submitted document id', async () => {
    const storage = createStorage(createMemoryBackend());
    const onHistory = jest.fn();
    const readCurrent = jest.fn(async () => true);
    const manualBase = createP05CreateOwner({ storage });
    const manualState: P05CreateState = {
      ...manualBase.snapshot(),
      step: 4,
      context,
      accepted,
      documentId: id(44),
      documentNo: 'PX-20261111-0044',
      committedAt: '2026-11-11T09:00:00Z',
      outcome: 'recorded',
    };
    const manualOwner = {
      ...manualBase,
      snapshot: () => manualState,
      initialize: jest.fn(async () => true),
      leave: () => {},
      canRecord: () => false,
      isDirty: () => false,
      readCurrent,
    };

    let tree!: Renderer.ReactTestRenderer;
    await act(async () => {
      tree = Renderer.create(
        <AppProviders>
          <P05CreateNativeFlow
            owner={manualOwner}
            returnDocumentId={id(44)}
            onExit={() => {}}
            onHistory={onHistory}
          />
        </AppProviders>,
      );
    });

    try {
      await act(async () => {
        await new Promise(resolve => setTimeout(resolve, 400));
      });
      const historyBtn = tree.root
        .findAllByType(P04Action)
        .find(n => n.props.label === 'Xem lịch sử');
      expect(historyBtn).toBeDefined();
      await act(async () => {
        historyBtn!.props.onPress();
      });
      expect(onHistory).toHaveBeenCalledWith(id(44));
    } finally {
      await act(async () => tree.unmount());
    }
  });
});
