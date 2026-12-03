import { captureSessionScope, getActiveSession, isSessionScopeCurrent } from '../../../auth/session';
import { deliveryUuid } from './parse';

/** In-process capability from a validated native user OPEN, never a persisted/read DTO flag. */
export interface NativeNotificationOpenIntent {
  readonly recipientId: string;
  readonly sequence: number;
}
type Grant = {
  scope: ReturnType<typeof captureSessionScope>;
  current(): boolean;
  used: boolean;
};
const grants = new WeakMap<NativeNotificationOpenIntent, Grant>();
let sequence = 0;

/** Call only after the native click's binding and protected recipient GET are verified. */
export function createNativeNotificationOpenIntent(
  recipientId: string,
  current: () => boolean,
): NativeNotificationOpenIntent | undefined {
  const scope = captureSessionScope();
  try {
    if (!deliveryUuid(recipientId) || !getActiveSession() || !scope.userId ||
      !scope.authSessionId || !isSessionScopeCurrent(scope) || !current()) return;
    const intent = Object.freeze({ recipientId, sequence: ++sequence });
    grants.set(intent, { scope, current, used: false });
    return intent;
  } catch { return; }
}

/** Claim before GET; failed/unmounted reads cannot replay this gesture on restore. */
export function claimNativeNotificationOpenIntent(
  intent: NativeNotificationOpenIntent | undefined,
  recipientId: string,
): (() => boolean) | undefined {
  if (!intent || typeof intent !== 'object') return;
  const grant = grants.get(intent);
  if (!grant || grant.used) return;
  grant.used = true;
  const valid = () => {
    try {
      return intent.recipientId === recipientId && !!getActiveSession() &&
        isSessionScopeCurrent(grant.scope) && grant.current();
    } catch { return false; }
  };
  return valid() ? valid : undefined;
}
