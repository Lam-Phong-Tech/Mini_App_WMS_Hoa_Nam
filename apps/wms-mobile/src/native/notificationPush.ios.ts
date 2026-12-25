/** Current server registration admits WEB/ANDROID only. iOS must never enroll as ANDROID. */
import type {PushPermission} from '../features/notifications/delivery/types';
export const notificationPush = {
  platform: 'IOS' as const,
  support: async (): Promise<PushPermission> => 'not-configured',
  requestPermission: async (_options?: {automatic?: boolean}): Promise<PushPermission> => 'not-configured',
};
