import { hydrateSession, type Session } from './session';

export type SessionHydrationEvent =
  | { phase: 'loading' }
  | { phase: 'failed'; reason: 'timeout' | 'read-failed' }
  | { phase: 'ready'; session: Session | undefined };

/** Bounds the UI wait, not the native credential operation. A pending legacy
 * migration must settle before a retry may start another secure-store read. */
export function createSessionHydrationRead(
  onChange: (event: SessionHydrationEvent) => void,
  read: () => Promise<Session | undefined> = hydrateSession,
) {
  let disposed = false;
  let sequence = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let work: { promise: Promise<Session | undefined>; pending: boolean } | undefined;

  const retry = () => {
    if (disposed) return;
    const current = ++sequence;
    clearTimeout(timer);
    onChange({ phase: 'loading' });
    if (!work?.pending) {
      const next = { promise: Promise.resolve().then(read), pending: true };
      work = next;
      next.promise.then(
        () => { next.pending = false; },
        () => { next.pending = false; },
      );
    }
    const active = () => !disposed && sequence === current;
    const deadline = setTimeout(() => {
      if (!active()) return;
      sequence += 1;
      onChange({ phase: 'failed', reason: 'timeout' });
    }, 15_000);
    timer = deadline;
    work.promise.then(
      session => {
        clearTimeout(deadline);
        if (active()) onChange({ phase: 'ready', session });
      },
      () => {
        clearTimeout(deadline);
        if (active()) onChange({ phase: 'failed', reason: 'read-failed' });
      },
    );
  };
  return {
    retry,
    dispose() { disposed = true; sequence += 1; clearTimeout(timer); },
  };
}
