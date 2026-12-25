import {useMemo} from 'react';
import type {NativeNotificationOpenIntent} from './openIntent';
import type {DeliveryState} from './controller';
export interface NotificationDeliveryModel {
  state: DeliveryState;
  enable(): void; disable(): void; refresh(): void; selfTest(): void;
  diagnose?(): void; diagnosticBusy?: boolean; diagnosticMessage?: string; openSettings?(): void;
}

/** iOS is not admitted by the current push registration contract. Never bind it as ANDROID. */
export function useNotificationDelivery(_enabled: boolean,
  _onOpen: (id: string, intent?: NativeNotificationOpenIntent) => void): NotificationDeliveryModel {
  return useMemo(() => ({state: {phase: 'unavailable',
    message: 'Bản thử này chưa hỗ trợ thông báo đẩy trên iPhone. Bạn vẫn xem được thông báo trong ứng dụng.',
    selfTestEnabled: false, canDisable: false, canEnrollNormal: false, preferenceSupported: false},
    enable: () => {}, disable: () => {}, refresh: () => {}, selfTest: () => {}}), []);
}
