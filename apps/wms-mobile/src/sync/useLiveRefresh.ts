import { useEffect, useRef, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import {
  captureSessionScope,
  getActiveSession,
  getSession,
  isSessionScopeCurrent,
  subscribeSession,
} from '../auth/session';
import { canReachNetwork, subscribeConnectivity } from '../connectivity/connectivity';
import { subscribeNotificationFreshness } from '../features/notifications/delivery/freshness';
import { isDeliveryOwnerCurrent } from '../features/notifications/delivery/ownerScope';

export const LIVE_REFRESH_INTERVAL_MS = 5000;

/** GET refresh only. Callers own rendering/errors and normally their initial read.
 * `initialRead` makes the same single-flight scheduler own that first GET too.
 * Callers must pass the signal through to their scoped reader, never a command.
 */
export function useLiveRefresh(
  refresh: (signal: AbortSignal) => Promise<unknown>,
  { enabled = true, scopeKey = '', intervalMs = LIVE_REFRESH_INTERVAL_MS, initialRead = false }: {
    enabled?: boolean;
    scopeKey?: string;
    intervalMs?: number;
    /** Opt in when this scheduler also owns the caller's first GET. */
    initialRead?: boolean;
  } = {},
): void {
  useSyncExternalStore(subscribeSession, getSession);
  const ownerKey = JSON.stringify(captureSessionScope());
  const latest = useRef(refresh);
  latest.current = refresh;

  useEffect(() => {
    const owner = captureSessionScope();
    if (!enabled || !getActiveSession()) return;
    let live = true;
    let foreground = AppState.currentState !== 'background' && AppState.currentState !== 'inactive';
    let online = true;
    let networkKnown = false;
    let queued = false;
    let flight: AbortController | undefined;
    let lastRead: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const eligible = () => live && foreground && online &&
      !!getActiveSession() && isSessionScopeCurrent(owner);
    const stop = () => {
      clearTimeout(timer);
      lastRead?.abort();
      flight = undefined;
      queued = false;
    };
    const schedule = () => {
      clearTimeout(timer);
      if (eligible()) timer = setTimeout(() => { run().catch(() => undefined); }, Math.max(1000, intervalMs));
    };
    const run = async () => {
      if (!eligible()) return;
      if (flight) { queued = true; return; }
      clearTimeout(timer);
      const request = new AbortController();
      flight = lastRead = request;
      try {
        await latest.current(request.signal);
      } catch {
        // Readers expose their own error state; a rejected read must not kill
        // future synchronization or become an unhandled promise rejection.
      } finally {
        if (flight === request) {
          flight = undefined;
          if (queued && eligible()) { queued = false; run().catch(() => undefined); }
          else schedule();
        }
      }
    };
    const app = AppState.addEventListener('change', next => {
      const returned = !foreground && next === 'active';
      foreground = next === 'active';
      if (!foreground) stop();
      else if (returned) run().catch(() => undefined);
    });
    const network = subscribeConnectivity(state => {
      const next = canReachNetwork(state);
      const reconnected = networkKnown && !online && next;
      online = next;
      networkKnown = true;
      if (!online) stop();
      else if (reconnected) run().catch(() => undefined);
    });
    const push = subscribeNotificationFreshness(event => {
      if (event.dataChanged && isDeliveryOwnerCurrent(event.owner)) run().catch(() => undefined);
    });
    // Scope changes cancel immediately, before the next React effect cleanup.
    const session = subscribeSession(() => {
      if (!isSessionScopeCurrent(owner)) stop();
    });
    if (initialRead) run().catch(() => undefined);
    else schedule();
    return () => {
      live = false;
      stop();
      app.remove();
      network();
      push();
      session();
    };
  }, [enabled, scopeKey, ownerKey, intervalMs, initialRead]);
}
