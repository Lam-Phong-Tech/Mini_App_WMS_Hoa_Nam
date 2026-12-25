import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {ThemeProvider} from '../src/theme/ThemeProvider';
import {notificationMessage} from '../src/features/notifications/notificationMessage';
import {P13NotificationRow, P13NotificationDetail} from '../src/features/notifications/P13NotificationPresentation';
import {notificationItemContent} from '../src/features/notifications/delivery/pushPolicy';
import type {NotificationItem} from '../src/services/wms/notifications';

const item: NotificationItem = Object.freeze({
  id: '2741bd7b-a131-48d7-8c44-1e58ef1a3b70', type: 'warranty.status_changed',
  title: 'Ca bảo hành đổi trạng thái', message: 'Ca bảo hành chuyển từ COMPLETED sang RETURNED.',
  severity: 'info', read: true, readAt: '2026-11-23T05:22:00Z', createdAt: '2026-11-23T05:22:00Z', subject: null,
});
test.each([
  ['RECEIVED', 'CHECKING', 'Đã tiếp nhận', 'Đang kiểm tra'],
  ['CHECKING', 'REPAIRING', 'Đang kiểm tra', 'Đang sửa chữa'],
  ['REPAIRING', 'COMPLETED', 'Đang sửa chữa', 'Hoàn tất'],
  ['COMPLETED', 'RETURNED', 'Hoàn tất', 'Đã trả khách'],
  ['CHECKING', 'CANCELLED', 'Đang kiểm tra', 'Đã hủy'],
])('published %s → %s transition is readable without changing the event', (from, to, fromLabel, toLabel) => {
  const original = Object.freeze({...item, message: `Ca bảo hành chuyển từ ${from} sang ${to}.`});
  expect(notificationMessage(original)).toBe(`Ca bảo hành chuyển từ ${fromLabel} sang ${toLabel}.`);
  expect(original.message).toBe(`Ca bảo hành chuyển từ ${from} sang ${to}.`);
});
test.each([
  {type: 'security.alert_raised', message: item.message},
  {type: null, message: item.message},
  {type: 'warranty.status_changed', message: 'Ghi chú người dùng: COMPLETED sang RETURNED.'},
  {type: 'warranty.status_changed', message: 'Ca bảo hành chuyển từ FUTURE_STATE sang RETURNED.'},
  {type: 'warranty.status_changed', message: 'Ca bảo hành chuyển từ Hoàn tất sang Đã trả khách.'},
  {type: 'warranty.status_changed', message: null},
])('other messages keep their exact snapshot: $message', source => {
  expect(notificationMessage(source)).toBe(source.message);
});
test.each(['row', 'detail'])('%s and accessibility do not show raw warranty status codes', async panel => {
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {tree = Renderer.create(<ThemeProvider>{panel === 'row'
    ? <P13NotificationRow item={item} busy={false} onPress={() => {}}/>
    : <P13NotificationDetail item={item} busy={false} canOpen={false} unknown={false} onOpen={() => {}} onMark={() => {}}/>
  }</ThemeProvider>);});
  try {
    const output = JSON.stringify(tree.toJSON());
    expect(output).toContain('Ca bảo hành chuyển từ Hoàn tất sang Đã trả khách.');
    expect(output).not.toContain('COMPLETED');expect(output).not.toContain('RETURNED');
    expect(item.message).toBe('Ca bảo hành chuyển từ COMPLETED sang RETURNED.');
  } finally {await act(async () => tree.unmount());}
});
test('authenticated foreground detail uses the same readable transition without altering routing/read state', () => {
  const before = JSON.stringify(item), content = notificationItemContent(item);
  expect(content?.body).toContain('Hoàn tất sang Đã trả khách.');
  expect(content?.body).not.toContain('RETURNED');
  expect(JSON.stringify(item)).toBe(before);
});
