import {
  isDeliveryOwnerCurrent,
  type captureDeliveryOwner,
} from './ownerScope';
export interface NotificationFreshness {
  owner: ReturnType<typeof captureDeliveryOwner>;
  unreadCount?: number;
  dataChanged: boolean;
}
const listeners = new Set<(event: NotificationFreshness) => void>();
/** A business change must invalidate readers even when the count API is down. */
export function publishNotificationDataChanged(
  owner: ReturnType<typeof captureDeliveryOwner>,
) {
  if (!isDeliveryOwnerCurrent(owner)) return;
  const event = {
    owner: {
      generation: owner.generation,
      userId: owner.userId,
      authSessionId: owner.authSessionId,
    },
    dataChanged: true,
  };
  listeners.forEach(f => f(event));
}
export function publishNotificationFreshness(
  owner: ReturnType<typeof captureDeliveryOwner>,
  unreadCount: number,
  dataChanged = false,
) {
  if (
    !isDeliveryOwnerCurrent(owner) ||
    !Number.isSafeInteger(unreadCount) ||
    unreadCount < 0
  )
    return;
  const event = {
    owner: {
      generation: owner.generation,
      userId: owner.userId,
      authSessionId: owner.authSessionId,
    },
    unreadCount,
    dataChanged,
  };
  listeners.forEach(f => f(event));
}
export function subscribeNotificationFreshness(
  f: (event: NotificationFreshness) => void,
) {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}
