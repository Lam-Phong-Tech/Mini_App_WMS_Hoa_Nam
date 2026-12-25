import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { ThemeProvider } from '../src/theme/ThemeProvider';
import { P13NotificationDetail } from '../src/features/notifications/P13NotificationPresentation';
import type { NotificationItem } from '../src/services/wms/notifications';

const item: NotificationItem = {
  id: '13131313-1313-4131-8131-000000000111',
  title: 'Đã tạo phiếu xuất mới',
  message: 'Phiếu vừa được tạo ở trạng thái Nháp.',
  documentNo: 'PX-20261124090000',
  severity: 'info', read: true, readAt: '2026-11-24T02:00:00Z',
  createdAt: '2026-11-24T02:00:00Z', type: 'OUTBOUND_CREATED', subject: null,
};
let tree: Renderer.ReactTestRenderer | undefined;
afterEach(async () => { if (tree) await act(async () => tree!.unmount()); tree = undefined; });
async function renderRelated(label: string) {
  await act(async () => {
    tree = Renderer.create(<ThemeProvider>{React.createElement(P13NotificationDetail, {
      item, busy: false, canOpen: true, unknown: false,
      onOpen: jest.fn(), onMark: jest.fn(),
      relatedDocument: { hasTarget: true, phase: 'ready', number: item.documentNo,
        status: { label, color: '#087644', background: '#e8faf1' } },
    } as any)}</ThemeProvider>);
  });
}

test('R11 displays the current posted document status beside its reference', async () => {
  await renderRelated('Đã ghi sổ');
  expect(JSON.stringify(tree!.toJSON())).toContain('Đã ghi sổ');
  expect(JSON.stringify(tree!.toJSON())).toContain(item.documentNo);
});

test('R11 current waiting-Web status is shown while the historical notification keeps its original Draft message', async () => {
  await renderRelated('Chờ xử lý trên Web');
  const text = JSON.stringify(tree!.toJSON());
  expect(text).toContain('Chờ xử lý trên Web');
  expect(text).toContain('Phiếu vừa được tạo ở trạng thái Nháp.');
});
