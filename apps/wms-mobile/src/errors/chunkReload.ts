import { Platform } from 'react-native';

const CHUNK_RELOAD_STORAGE_KEY = 'wms.web_chunk_reload_at';
const RELOAD_COOLDOWN_MS = 15_000;

const STALE_CHUNK_PATTERN =
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Loading chunk [^\s]+ failed|Loading CSS chunk [^\s]+ failed/i;

export function isStaleChunkError(error: unknown): boolean {
  if (!error) return false;
  if (typeof error === 'string') {
    return STALE_CHUNK_PATTERN.test(error);
  }
  const candidate = error as { message?: unknown; name?: unknown; cause?: unknown };
  const msg = typeof candidate.message === 'string' ? candidate.message : '';
  const name = typeof candidate.name === 'string' ? candidate.name : '';
  const causeMsg =
    candidate.cause instanceof Error
      ? candidate.cause.message
      : typeof candidate.cause === 'string'
        ? candidate.cause
        : '';
  return (
    STALE_CHUNK_PATTERN.test(msg) ||
    STALE_CHUNK_PATTERN.test(name) ||
    STALE_CHUNK_PATTERN.test(causeMsg)
  );
}

export function reloadForStaleChunk(
  force = false,
  deps?: {
    platformOs?: string;
    now?: number;
    storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
    reload?: () => void;
    online?: boolean;
  },
): boolean {
  const os = deps?.platformOs ?? Platform.OS;
  if (os !== 'web') return false;

  const win =
    typeof window !== 'undefined' ? window : undefined;
  const online =
    deps?.online ??
    (typeof navigator !== 'undefined' && navigator.onLine === false
      ? false
      : true);
  if (!online) return false;

  const storage =
    deps?.storage ??
    (win && typeof win.sessionStorage !== 'undefined'
      ? win.sessionStorage
      : undefined);
  const now = deps?.now ?? Date.now();

  if (!force && storage) {
    try {
      const last = Number(storage.getItem(CHUNK_RELOAD_STORAGE_KEY) ?? '0');
      if (Number.isFinite(last) && last > 0 && now - last < RELOAD_COOLDOWN_MS) {
        return false;
      }
      storage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
    } catch {
      // Ignore storage quota/privacy failures.
    }
  } else if (force && storage) {
    try {
      storage.removeItem(CHUNK_RELOAD_STORAGE_KEY);
    } catch {
      // Ignore storage failures.
    }
  }

  const doReload =
    deps?.reload ??
    (win && typeof win.location?.reload === 'function'
      ? () => win.location.reload()
      : undefined);
  if (!doReload) return false;

  doReload();
  return true;
}
