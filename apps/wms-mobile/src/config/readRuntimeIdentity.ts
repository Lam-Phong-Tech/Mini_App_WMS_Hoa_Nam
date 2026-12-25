import { isDevRuntimeIdentity } from './runtimePolicy';

/** Public GET identity only: never a business-data, permission or command-admission cache. */
export const READ_RUNTIME_IDENTITY_LEASE_MS = 30_000;
export const READ_RUNTIME_IDENTITY_TIMEOUT_MS = 8_000;
export interface ReadRuntimeIdentityCandidate {
  accepted: boolean;
  sha: unknown;
  tier: unknown;
}
export interface ReadRuntimeIdentityProof {
  readonly sha: string;
  readonly tier: string;
}
export class ReadRuntimeIdentityError extends Error {
  constructor(
    readonly reason: 'mismatch' | 'unavailable' | 'cancelled',
    readonly originalCause?: unknown,
  ) { super('Public read runtime identity: ' + reason); }
}
interface Waiter {
  resolve(proof: ReadRuntimeIdentityProof): void;
  reject(error: ReadRuntimeIdentityError): void;
}
interface Flight {
  active: boolean;
  controller: AbortController;
  timer?: ReturnType<typeof setTimeout>;
  waiters: Set<Waiter>;
}
interface Entry {
  verified?: { proof: ReadRuntimeIdentityProof; at: number };
  flight?: Flight;
}
const transports = new WeakMap<object, Map<string, Entry>>();
function monotonicNow(): number | undefined {
  const value = globalThis.performance?.now?.();
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

/** The adapter supplies only public health fields; each caller retains its own local/owner gates. */
export function readRuntimeIdentity(options: {
  origin: string;
  tier: string;
  policy: string;
  fetchImpl: object;
  /** Public proof reuse is limited to the caller's captured session generation. */
  scopeGeneration?: number;
  /** Match the existing read adapter budget: P02/P12 8s, linked history up to20s. */
  timeoutMs?: number;
  load(signal: AbortSignal): Promise<ReadRuntimeIdentityCandidate>;
  signal?: AbortSignal;
}): Promise<ReadRuntimeIdentityProof> {
  if (options.signal?.aborted) return Promise.reject(new ReadRuntimeIdentityError('cancelled'));
  const timeoutMs=options.timeoutMs??READ_RUNTIME_IDENTITY_TIMEOUT_MS;
  if(!Number.isFinite(timeoutMs)||timeoutMs<=0||timeoutMs>20_000)
    return Promise.reject(new ReadRuntimeIdentityError('unavailable'));
  let keys = transports.get(options.fetchImpl);
  if (!keys) { keys = new Map(); transports.set(options.fetchImpl, keys); }
  const key = JSON.stringify([options.origin, options.tier, options.policy, options.scopeGeneration, timeoutMs]);
  let entry = keys.get(key);
  if (!entry) { entry = {}; keys.set(key, entry); }
  const now = monotonicNow();
  if (entry.verified && now !== undefined && now >= entry.verified.at
    && now - entry.verified.at < READ_RUNTIME_IDENTITY_LEASE_MS) {
    const proof = entry.verified.proof;
    return Promise.resolve().then(() => {
      if (options.signal?.aborted) throw new ReadRuntimeIdentityError('cancelled');
      return proof;
    });
  }
  entry.verified = undefined;
  let flight = entry.flight;
  if (!flight) {
    const created: Flight = { active: true, controller: new AbortController(), waiters: new Set() };
    flight = created;
    entry.flight = created;
    const finish = (proof?: ReadRuntimeIdentityProof, error?: ReadRuntimeIdentityError) => {
      if (!created.active) return;
      created.active = false;
      clearTimeout(created.timer);
      if (entry!.flight === created) entry!.flight = undefined;
      const at = monotonicNow();
      // Without a monotonic clock the helper remains in-flight-only.
      if (proof && created.waiters.size > 0 && at !== undefined) entry!.verified = { proof, at };
      for (const waiter of [...created.waiters]) {
        if (proof) waiter.resolve(proof);
        else waiter.reject(error ?? new ReadRuntimeIdentityError('unavailable'));
      }
    };
    created.timer = setTimeout(() => {
      finish(undefined, new ReadRuntimeIdentityError('unavailable'));
      created.controller.abort();
    }, timeoutMs);
    void Promise.resolve().then(() => options.load(created.controller.signal)).then(candidate => {
      if (!created.active) return;
      try {
        if (!candidate.accepted || candidate.tier !== options.tier || !isDevRuntimeIdentity(candidate.sha, candidate.tier)) {
          finish(undefined, new ReadRuntimeIdentityError('mismatch'));
        } else {
          finish(Object.freeze({ sha: candidate.sha as string, tier: candidate.tier as string }));
        }
      } catch (error) { finish(undefined, new ReadRuntimeIdentityError('unavailable', error)); }
    }, error => finish(undefined, new ReadRuntimeIdentityError('unavailable', error)));
  }
  const joined = flight;
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      settled = true;
      options.signal?.removeEventListener('abort', cancel);
      joined.waiters.delete(waiter);
    };
    const waiter: Waiter = {
      resolve: proof => { if (!settled) { cleanup(); resolve(proof); } },
      reject: error => { if (!settled) { cleanup(); reject(error); } },
    };
    const cancel = () => {
      waiter.reject(new ReadRuntimeIdentityError('cancelled'));
      if (joined.active && joined.waiters.size === 0) {
        joined.active = false;
        clearTimeout(joined.timer);
        if (entry!.flight === joined) entry!.flight = undefined;
        joined.controller.abort();
      }
    };
    joined.waiters.add(waiter);
    options.signal?.addEventListener('abort', cancel, { once: true });
    if (options.signal?.aborted) cancel();
  });
}
