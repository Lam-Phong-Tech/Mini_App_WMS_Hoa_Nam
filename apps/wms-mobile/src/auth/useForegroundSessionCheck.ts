/** GET identity heartbeat while active; no background or POST refresh polling. */
import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { getSession, getSessionGeneration, subscribeSession } from './session';
import { apiClient } from '../api/client';

export const SESSION_CHECK_INTERVAL_MS = 60_000;
const checkCurrentSession = () => apiClient.get('/api/v1/auth/me');

export function useForegroundSessionCheck(
  enabled: boolean,
  check: () => Promise<unknown> = checkCurrentSession,
): void {
  useSyncExternalStore(subscribeSession, getSession);
  const generation = getSessionGeneration();
  useEffect(() => {
    if (!enabled || !getSession()) return;
    let live = true;
    let foreground = AppState.currentState !== 'background' && AppState.currentState !== 'inactive';
    let pending = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const eligible = () => live && foreground && !!getSession() && generation === getSessionGeneration();
    const stopTimer = () => { clearTimeout(timer); timer = undefined; };
    const run = async () => {
      if (!eligible() || pending) return;
      stopTimer();
      pending = true;
      try {
        // API client ends only the generation receiving a terminal response.
        await check();
      } catch {
        // Connectivity/503 is not replacement. A later heartbeat may recover.
      } finally {
        pending = false;
        if (eligible()) timer = setTimeout(() => { run().catch(() => undefined); }, SESSION_CHECK_INTERVAL_MS);
      }
    };
    const listener = AppState.addEventListener('change', state => {
      const returned = !foreground && state === 'active';
      foreground = state === 'active';
      if (!foreground) stopTimer();
      else if (returned) run().catch(() => undefined);
    });
    run().catch(() => undefined);
    return () => { live = false; stopTimer(); listener.remove(); };
  }, [enabled, check, generation]);
}
