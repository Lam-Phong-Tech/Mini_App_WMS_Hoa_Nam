import type {HomeState} from './useHomeSummary';

/** Presentation only. No disk storage, credentials, write admission or stock quantities. */
export const HOME_PRESENTATION_MAX_AGE_MS = 15000;
export interface HomeSnapshotFence {
  ownerKey: string;
  sessionKey: string;
  generation: number;
  verificationEpoch: number;
}
export interface HomeRetained {
  current?: HomeSnapshotFence & {state: HomeState; sourceScope: string; savedAtMs: number};
}
export function readHomeSnapshot(retained: HomeRetained | undefined, fence: HomeSnapshotFence) {
  const saved=retained?.current;
  if (!saved) return undefined;
  const age=Date.now()-saved.savedAtMs;
  if (age < 0 || age > HOME_PRESENTATION_MAX_AGE_MS ||
      Object.entries(fence).some(([key,value])=>saved[key as keyof HomeSnapshotFence]!==value) ||
      saved.state.phase!=='ready' || saved.state.error || saved.state.stale) {
    retained!.current=undefined;
    return undefined;
  }
  return saved;
}
