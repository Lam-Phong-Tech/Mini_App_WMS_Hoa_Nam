import { fetchNotification, fetchUnreadNotificationCount } from '../../../services/wms/notifications';
import { notificationItemContent } from './pushPolicy';
import type { PushContent } from './types';
import { publishForegroundNotification } from './ForegroundNotification';
import { publishNotificationDataChanged, publishNotificationFreshness } from './freshness';
import { isDeliveryOwnerCurrent, type captureDeliveryOwner } from './ownerScope';

/** Signal first, then reconcile the count. Never substitute an invented count
 * or let a slow/failing counter swallow the business change and visible alert.
 */
export async function handleNotificationSignal(
  owner: ReturnType<typeof captureDeliveryOwner>,
  recipientId: string,
  open: (id: string) => void,
  readUnread = fetchUnreadNotificationCount,
  readDetail = fetchNotification,
  content?: PushContent,
): Promise<void> {
  if (!isDeliveryOwnerCurrent(owner)) return;
  publishNotificationDataChanged(owner);
  const initialContent =
    content ??
    ({
      title: 'Thông báo mới',
      body: 'Đang tải nội dung thông báo…',
    } satisfies PushContent);
  const update = publishForegroundNotification(() => {
    if (isDeliveryOwnerCurrent(owner)) open(recipientId);
  }, initialContent);
  await Promise.allSettled([
    (async () => {
      try {
        const item = await readDetail(recipientId);
        const detail = notificationItemContent(item);
        if (isDeliveryOwnerCurrent(owner) && item.id === recipientId && detail)
          update(detail);
      } catch {
        if (!content && isDeliveryOwnerCurrent(owner)) {
          update({
            title: 'Thông báo nghiệp vụ mới',
            body: 'Mở “Xem thông báo” để xem nội dung chi tiết.',
          });
        }
      }
    })(),
    (async () => {
      const count = await readUnread();
      if (isDeliveryOwnerCurrent(owner)) publishNotificationFreshness(owner, count);
    })(),
  ]);
}
