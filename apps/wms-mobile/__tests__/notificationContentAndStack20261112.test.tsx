import React from 'react';
import { Platform } from 'react-native';
import Renderer, { act } from 'react-test-renderer';
import { clearSession, setSession } from '../src/auth/session';
import {
  createMemoryBackend,
  createStorage,
  setAppStorageForTesting,
} from '../src/storage/storage';
import { ThemeProvider } from '../src/theme/ThemeProvider';
import { decodePushPayload } from '../src/features/notifications/delivery/parse';
import { notificationItemContent } from '../src/features/notifications/delivery/pushPolicy';
import { receiveBackgroundPush } from '../src/web/notificationWorkerHandler';
import {
  ForegroundNotification,
  publishForegroundNotification,
} from '../src/features/notifications/delivery/ForegroundNotification';
import { handleNotificationSignal } from '../src/features/notifications/delivery/handleSignal';
import { captureDeliveryOwner } from '../src/features/notifications/delivery/ownerScope';
import type { NotificationItem } from '../src/services/wms/notifications';

const id = (n: number) =>
  `50505050-5050-4505-8505-${String(n).padStart(12, '0')}`;

beforeEach(() => {
  setAppStorageForTesting(createStorage(createMemoryBackend()));
  clearSession();
  setSession({
    accessToken: 'test-token',
    userId: id(10),
    authSessionId: id(11),
    activeWarehouseId: id(12),
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  clearSession();
});

test('decodePushPayload parses notification-delivery-v2 detailed payloads and extra safe metadata', () => {
  const now = Date.parse('2026-11-12T08:00:00Z');
  const parsed = decodePushPayload(
    {
      contract: 'notification-delivery-v2',
      delivery_id: id(1),
      recipient_id: id(2),
      registration_id: id(3),
      binding_version: '2',
      expires_at: '2026-11-12T09:00:00Z',
      title: 'Đã hoàn tất nhập kho',
      body: 'Phiếu nhập PN-20261112-0001 đã Post Receipt thành công.',
      doc_no: 'PN-20261112-0001',
      warehouse_name: 'Kho Hà Đông',
      event_key: 'inbound.completed',
    },
    now,
  );
  expect(parsed).toMatchObject({
    recipientId: id(2),
    content: {
      title: 'Đã hoàn tất nhập kho',
      body: 'Phiếu nhập PN-20261112-0001 đã Post Receipt thành công.',
    },
  });
});

test('notificationItemContent includes warehouse, doc number and actor context when missing from message', () => {
  const item: NotificationItem = {
    id: id(2),
    title: 'Đã tạo phiếu nhập mới',
    message: 'Phiếu vừa được tạo ở trạng thái Nháp.',
    severity: 'info',
    read: false,
    readAt: null,
    createdAt: '2026-11-12T08:00:00+07:00',
    type: 'inbound.created',
    subject: null,
    documentNo: 'PN-20261112-0099',
    warehouseNameSnapshot: 'Kho Tổng Hà Nội',
    actorName: 'Nguyễn Văn A',
  };
  const content = notificationItemContent(item);
  expect(content?.title).toBe('Đã tạo phiếu nhập mới');
  expect(content?.body).toContain('Phiếu vừa được tạo ở trạng thái Nháp.');
  expect(content?.body).toContain('Kho: Kho Tổng Hà Nội');
  expect(content?.body).toContain('Phiếu: PN-20261112-0099');
  expect(content?.body).toContain('Người tạo: Nguyễn Văn A');
});

test('receiveBackgroundPush resolves live content when v1 payload omits title/body and passes icon/badge', async () => {
  const shown: Array<{ title: string; options: NotificationOptions }> = [];
  await receiveBackgroundPush(
    {
      data: {
        contract: 'notification-delivery-v1',
        delivery_id: id(1),
        recipient_id: id(2),
        registration_id: id(3),
        binding_version: '2',
        expires_at: new Date(Date.now() + 60000).toISOString(),
      },
    },
    {
      claim: async () => true,
      resolveContent: async () => ({
        title: 'Đã hoàn tất nhập kho',
        body: 'Phiếu nhập PN-20261112-0001 đã hoàn tất · Kho: Kho Tổng',
      }),
      icon: 'https://appqr.lptech.info.vn/notification-icon.png',
      badge: 'https://appqr.lptech.info.vn/notification-icon.png',
      show: async (title, options) => {
        shown.push({ title, options });
      },
    },
  );
  expect(shown).toHaveLength(1);
  expect(shown[0].title).toBe('Đã hoàn tất nhập kho');
  expect(shown[0].options).toMatchObject({
    body: 'Phiếu nhập PN-20261112-0001 đã hoàn tất · Kho: Kho Tổng',
    tag: 'hn:' + id(2),
    icon: 'https://appqr.lptech.info.vn/notification-icon.png',
    badge: 'https://appqr.lptech.info.vn/notification-icon.png',
  });
});

test('handleNotificationSignal replaces loading text with real item content and ForegroundNotification shows stack controls', async () => {
  jest.replaceProperty(Platform, 'OS', 'web');
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      <ThemeProvider>
        <ForegroundNotification />
      </ThemeProvider>,
    );
  });
  try {
    await act(async () => {
      await handleNotificationSignal(
        captureDeliveryOwner(),
        id(2),
        jest.fn(),
        async () => 2,
        async () => ({
          id: id(2),
          title: 'Đã tạo phiếu xuất mới',
          message: 'Phiếu xuất PX-20261112-0008 vừa được tạo.',
          severity: 'info',
          read: false,
          readAt: null,
          createdAt: '2026-11-12T08:05:00+07:00',
          type: 'outbound.created',
          subject: null,
          warehouseNameSnapshot: 'Kho Miền Bắc',
        }),
      );
      publishForegroundNotification(() => {}, {
        title: 'Đã tiếp nhận bảo hành',
        body: 'Ca BH WC-20261112-0003',
      });
    });

    const rendered = JSON.stringify(tree.toJSON());
    expect(rendered).toContain('Đã tạo phiếu xuất mới');
    expect(rendered).toContain('Kho: Kho Miền Bắc');
    expect(rendered).toContain('1/2 trong ngăn xếp');
    expect(rendered).toContain('Đóng tất cả');

    await act(async () => {
      tree.root
        .findByProps({ accessibilityLabel: 'Đóng tất cả thông báo' })
        .props.onPress();
    });
    expect(tree.toJSON()).toBeNull();
  } finally {
    await act(async () => tree.unmount());
  }
});
