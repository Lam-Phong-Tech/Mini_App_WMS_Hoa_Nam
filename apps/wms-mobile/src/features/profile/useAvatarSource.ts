import { useEffect, useState } from 'react';
import { Platform, type ImageSourcePropType } from 'react-native';
import { getCurrentEnvironment } from '../../config/env';
import { getSession, subscribeSession } from '../../auth/session';
import { usesBodyTokenTransport } from '../../auth/tokenTransport';
import { wmsFetch } from '../../api/wmsFetch';
import { USER_AGENT } from '../../api/userAgent';

const MAX_CACHED_AVATARS = 8;
const webAvatarCache = new Map<string, string>();

function setCachedAvatar(key: string, objectUrl: string): void {
  const existing = webAvatarCache.get(key);
  if (existing && existing !== objectUrl && typeof URL?.revokeObjectURL === 'function') {
    URL.revokeObjectURL(existing);
  }
  webAvatarCache.set(key, objectUrl);
  while (webAvatarCache.size > MAX_CACHED_AVATARS) {
    const oldestKey = webAvatarCache.keys().next().value as string | undefined;
    if (!oldestKey) break;
    const oldestUrl = webAvatarCache.get(oldestKey);
    webAvatarCache.delete(oldestKey);
    if (oldestUrl && typeof URL?.revokeObjectURL === 'function') {
      URL.revokeObjectURL(oldestUrl);
    }
  }
}

export function clearCachedWebAvatars(): void {
  for (const url of webAvatarCache.values()) {
    if (typeof URL?.revokeObjectURL === 'function') {
      URL.revokeObjectURL(url);
    }
  }
  webAvatarCache.clear();
}

function isProtectedApiAvatarUrl(rawUri: string, apiBaseUrl: string): boolean {
  const normalizedBase = apiBaseUrl.replace(/\/+$/, '');
  if (rawUri.startsWith('/api/v1/')) return true;
  if (normalizedBase && rawUri.startsWith(normalizedBase + '/api/v1/')) {
    return true;
  }
  return false;
}

function resolveAbsoluteUrl(rawUri: string, apiBaseUrl: string): string {
  if (rawUri.startsWith('/')) {
    return apiBaseUrl.replace(/\/+$/, '') + rawUri;
  }
  return rawUri;
}

function avatarReadTarget(fullUrl: string, apiBaseUrl: string): string {
  const endpoint = apiBaseUrl.replace(/\/+$/, '') + '/api/v1/auth/me/avatar';
  // `v` is the presentation cache version from mapCurrentUser. The deployed
  // P10 endpoint rejects query keys, so it must never reach the HTTP request.
  // Leave every other query untouched: it is not an approved version marker.
  return fullUrl.startsWith(endpoint + '?') &&
    /^v=[^&#]*$/.test(fullUrl.slice(endpoint.length + 1))
    ? endpoint
    : fullUrl;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const Reader = (globalThis as unknown as { FileReader?: typeof FileReader })
      .FileReader;
    if (!Reader) {
      reject(new Error('FileReader unavailable'));
      return;
    }
    const reader = new Reader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Invalid data URL'));
    };
    reader.onerror = () => reject(reader.error ?? new Error('Read failed'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Resolves a profile avatar URL into an `<Image source>` suitable for both Web
 * (authenticated `wmsFetch` + object/data URL for private `/api/v1/auth/me/avatar`)
 * and native Android (`uri` + bearer headers).
 */
export function useAvatarSource(
  rawUri: string | null | undefined,
): ImageSourcePropType | undefined {
  const [session, setSession] = useState(getSession);
  useEffect(() => subscribeSession(setSession), []);

  const trimmed = typeof rawUri === 'string' ? rawUri.trim() : '';
  const environment = getCurrentEnvironment();
  const isProtected =
    trimmed !== '' && isProtectedApiAvatarUrl(trimmed, environment.apiBaseUrl);
  const fullUrl = trimmed ? resolveAbsoluteUrl(trimmed, environment.apiBaseUrl) : '';
  const readTarget = avatarReadTarget(fullUrl, environment.apiBaseUrl);
  const avatarEndpoint = environment.apiBaseUrl.replace(/\/+$/, '') + '/api/v1/auth/me/avatar';
  // A fragment distinguishes native image-cache entries by owner and version
  // without transmitting that cache identity as an unsupported query filter.
  const nativeUrl = readTarget === avatarEndpoint
    ? readTarget + '#wms-avatar=' + encodeURIComponent(
        `${session?.userId ?? ''}|${session?.authSessionId ?? ''}|${fullUrl}`,
      )
    : fullUrl;
  const scopeKey = `${session?.userId ?? ''}|${session?.authSessionId ?? ''}|${session?.accessToken ?? ''}|${fullUrl}`;
  const cachedWebUri = isProtected ? webAvatarCache.get(scopeKey) : undefined;
  const [resolvedWebUri, setResolvedWebUri] = useState<string | undefined>(
    cachedWebUri,
  );

  useEffect(() => {
    if (!isProtected || Platform.OS !== 'web') {
      setResolvedWebUri(undefined);
      return;
    }
    const cached = webAvatarCache.get(scopeKey);
    if (cached) {
      setResolvedWebUri(cached);
      return;
    }
    if (!session?.accessToken && usesBodyTokenTransport) {
      setResolvedWebUri(undefined);
      return;
    }
    const controller = new AbortController();
    let active = true;
    const headers: Record<string, string> = {
      Accept: 'image/*',
      'User-Agent': USER_AGENT,
      'X-WMS-Client-Tier': environment.expectedTier,
    };
    if (session?.accessToken) {
      headers.Authorization = 'Bearer ' + session.accessToken;
    }
    wmsFetch(readTarget, {
      method: 'GET',
      credentials: usesBodyTokenTransport ? 'omit' : 'include',
      headers,
      signal: controller.signal,
    })
      .then(async response => {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const blob = await response.blob();
        const localUrl =
          typeof URL?.createObjectURL === 'function'
            ? URL.createObjectURL(blob)
            : await blobToDataUrl(blob);
        if (!active) return;
        setCachedAvatar(scopeKey, localUrl);
        setResolvedWebUri(localUrl);
      })
      .catch(() => {
        if (active) setResolvedWebUri(undefined);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [
    isProtected,
    scopeKey,
    fullUrl,
    readTarget,
    session?.accessToken,
    environment.expectedTier,
  ]);

  if (!trimmed) return undefined;
  if (!isProtected) return { uri: trimmed };
  if (Platform.OS === 'web') {
    const uri = cachedWebUri ?? resolvedWebUri;
    return uri ? { uri } : undefined;
  }
  const headers: Record<string, string> = {
    Accept: 'image/*',
    'User-Agent': USER_AGENT,
    'X-WMS-Client-Tier': environment.expectedTier,
  };
  if (session?.accessToken) {
    headers.Authorization = 'Bearer ' + session.accessToken;
  }
  return { uri: nativeUrl, headers };
}
