import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { getSession, subscribeSession } from '../../../auth/session';
import { captureDeliveryOwner, isDeliveryOwnerCurrent } from './ownerScope';
import { handleNotificationSignal } from './handleSignal';
import { notificationPush } from '../../../native/notificationPush';
import { createNativeNotificationOpenIntent, type NativeNotificationOpenIntent } from './openIntent';
import { fetchNotification } from '../../../services/wms/notifications';
import { createDeliveryService } from './registrationService';
import {
  collectNativeDiagnostic,
  NATIVE_DIAGNOSTIC_LOG_PREFIX,
  NATIVE_DIAGNOSTIC_FAILURE_LOG_PREFIX,
  nativeDiagnosticFailureReport,
  nativeDiagnosticFailureMessage,
} from './diagnostic';
import type { DeliveryService } from './types';
import {
  NotificationDeliveryController,
  type DeliveryState,
} from './controller';
export interface NotificationDeliveryModel {
  state: DeliveryState;
  enable(): void;
  disable(): void;
  refresh(): void;
  selfTest(): void;
  diagnose?(): void;
  diagnosticBusy?: boolean;
  diagnosticMessage?: string;
  openSettings?(): void;
}
export function useNotificationDelivery(
  enabled: boolean,
  onOpen: (id: string, intent?: NativeNotificationOpenIntent) => void,
): NotificationDeliveryModel {
  const session = useSyncExternalStore(subscribeSession, getSession);
  const scope = captureDeliveryOwner(),
    key = JSON.stringify([scope, session?.issuedAtMs]),
    open = useRef(onOpen);
  open.current = onOpen;
  const controller = useRef<NotificationDeliveryController | undefined>(
      undefined,
    ),
    [state, setState] = useState<DeliveryState>({
      phase: 'checking',
      message: 'Đang kiểm tra thông báo thiết bị…',
    });
  const service = useRef<DeliveryService | undefined>(undefined),
    diagnosticRun = useRef<object | undefined>(undefined);
  const [diagnosticBusy, setDiagnosticBusy] = useState(false),
    [diagnosticResult, setDiagnosticResult] = useState<
      { key: string; text: string } | undefined
    >(undefined);
  useEffect(() => {
    if (!enabled || !scope.userId || !scope.authSessionId) return;
    const preferenceScope = { userId: scope.userId, authSessionId: scope.authSessionId };
    const api = createDeliveryService({ platform: notificationPush.platform });
    service.current = api;
    setDiagnosticBusy(false);
    const c = new NotificationDeliveryController(notificationPush, api, {
      preferenceScope,
      isCurrent: () => isDeliveryOwnerCurrent(scope),
      onState: setState,
      onSignal: async (id, content) => {
        await handleNotificationSignal(scope, id, recipient => open.current(recipient), undefined, undefined, content);
      },
      onOpen: async id => {
        const item = await fetchNotification(id);
        if (controller.current !== c || !isDeliveryOwnerCurrent(scope) || item.id !== id) return;
        if (notificationPush.platform === 'ANDROID') {
          const intent = createNativeNotificationOpenIntent(id,
            () => controller.current === c && isDeliveryOwnerCurrent(scope));
          if (intent) open.current(id, intent);
        } else open.current(id);
      },
    });
    controller.current = c;
    void c.refresh();
    const foreground = AppState.addEventListener('change', v => {
      if (v === 'active') void c.refresh();
    });
    const token = notificationPush.onTokenChange?.(() => {
      void c.refresh();
    });
    return () => {
      token?.();
      foreground.remove();
      c.dispose();
      const liveSession = getSession();
      if (notificationPush.deactivatePreference &&
        (!liveSession || liveSession.userId !== preferenceScope.userId || liveSession.authSessionId !== preferenceScope.authSessionId)) {
        try { notificationPush.deactivatePreference(preferenceScope).catch(() => undefined); }
        catch { /* Logout UI still completes when a native bridge is unavailable. */ }
      }
      diagnosticRun.current = undefined;
      if (service.current === api) service.current = undefined;
      if (controller.current === c) controller.current = undefined;
    };
    // Scope includes generation and warehouse; push never changes that scope.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key]);
  return {
    state,
    enable: () => {
      void controller.current?.enable();
    },
    disable: () => {
      void controller.current?.disable();
    },
    refresh: () => {
      void controller.current?.refresh();
    },
    selfTest: () => {
      void controller.current?.selfTest();
    },
    ...(notificationPush.openSettings ? { openSettings: () => {
      try { notificationPush.openSettings!().catch(() => undefined); } catch { /* Settings may be unavailable on an older bridge. */ }
    } } : {}),
    ...(notificationPush.platform === 'ANDROID' && enabled
      ? {
          diagnosticBusy,
          diagnosticMessage:
            diagnosticResult?.key === key ? diagnosticResult.text : undefined,
          diagnose: () => {
            const api = service.current;
            if (
              !api ||
              !scope.userId || !scope.authSessionId ||
              diagnosticRun.current ||
              state.phase === 'checking' ||
              state.phase === 'busy' ||
              !isDeliveryOwnerCurrent(scope)
            )
              return;
            const diagnosticOwner = { userId: scope.userId, authSessionId: scope.authSessionId };
            const run = {};
            diagnosticRun.current = run;
            setDiagnosticBusy(true);
            setDiagnosticResult({ key, text: 'Đang chẩn đoán chỉ đọc…' });
            void (async () => {
              try {
                const report = await collectNativeDiagnostic(
                  notificationPush,
                  api,
                  () => isDeliveryOwnerCurrent(scope),
                  diagnosticOwner,
                );
                if (
                  !report ||
                  diagnosticRun.current !== run ||
                  !isDeliveryOwnerCurrent(scope)
                )
                  return;
                // Explicit support action; report is an allowlist, never raw headers/body.
                console.info(
                  NATIVE_DIAGNOSTIC_LOG_PREFIX + JSON.stringify(report),
                );
                setDiagnosticResult({
                  key,
                  text:
                    'Đã xác minh chẩn đoán · Request-ID ' + report.request_id,
                });
              } catch (error) {
                if (
                  diagnosticRun.current === run &&
                  isDeliveryOwnerCurrent(scope)
                )
                  {
                    const failure = nativeDiagnosticFailureReport(error);
                    console.info(NATIVE_DIAGNOSTIC_FAILURE_LOG_PREFIX + JSON.stringify(failure));
                    setDiagnosticResult({ key, text: nativeDiagnosticFailureMessage(failure) });
                  }
              } finally {
                if (diagnosticRun.current === run) {
                  diagnosticRun.current = undefined;
                  if (isDeliveryOwnerCurrent(scope)) setDiagnosticBusy(false);
                }
              }
            })();
          },
        }
      : {}),
  };
}
