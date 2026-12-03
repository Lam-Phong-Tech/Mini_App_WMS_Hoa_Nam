import type {NotificationItem} from '../../services/wms/notifications';
import {historyStatus} from '../history/historyPresentation';

/** Translate only the published warranty transition sentence, without mutating its event snapshot. */
export function notificationMessage(item: Pick<NotificationItem, 'type' | 'message'>): string | null {
  if (item.type !== 'warranty.status_changed' || !item.message) return item.message;
  const match = /^Ca bảo hành chuyển từ (RECEIVED|CHECKING|REPAIRING|COMPLETED|RETURNED|CANCELLED) sang (RECEIVED|CHECKING|REPAIRING|COMPLETED|RETURNED|CANCELLED)\.$/.exec(item.message);
  return match
    ? `Ca bảo hành chuyển từ ${historyStatus(match[1])} sang ${historyStatus(match[2])}.`
    : item.message;
}
