/// <reference lib="dom" />
import {
  decodePushPayload,
  deliveryRecord,
} from '../features/notifications/delivery/parse';
import {
  pushContent,
  parsePushContent,
} from '../features/notifications/delivery/pushPolicy';
import type { PushContent, PushPayload } from '../features/notifications/delivery/types';
import { decodePushClick } from '../features/notifications/delivery/parse';
import {
  bindingMatches,
  pushClientEligible,
  pushClickUrl,
} from '../features/notifications/delivery/pushPolicy';
import type { DeliveryBinding } from '../features/notifications/delivery/types';
export async function handlePushClick(
  raw: unknown,
  deps: {
    origin: string;
    readBinding(): Promise<DeliveryBinding | null>;
    storeClick(d: unknown): Promise<void>;
    clients(): Promise<
      readonly {
        url: string;
        postMessage(d: unknown): void;
        focus(): Promise<unknown>;
      }[]
    >;
    openWindow(url: string): Promise<unknown>;
  },
) {
  const p = decodePushClick(raw);
  if (
    !p ||
    deps.origin !== 'https://appqr.lptech.info.vn' ||
    !bindingMatches(await deps.readBinding(), p)
  )
    return;
  await deps.storeClick(raw);
  const target = (await deps.clients()).find(c =>
    pushClientEligible(c.url, deps.origin),
  );
  if (target) {
    target.postMessage({ type: 'HN_NOTIFICATION_CLICK', data: raw });
    try {
      await target.focus();
    } catch {
      /* Persisted intent remains available after login. */
    }
  } else await deps.openWindow(pushClickUrl(p.recipientId, deps.origin));
}
export async function receiveBackgroundPush(
  input: unknown,
  deps: {
    claim(p: PushPayload): Promise<boolean>;
    show(title: string, options: NotificationOptions): Promise<void>;
    resolveContent?(p: PushPayload): Promise<PushContent | undefined>;
    icon?: string;
    badge?: string;
  },
): Promise<void> {
  const data = deliveryRecord(input);
  if (data.notification) return;
  const p = decodePushPayload(data.data);
  if (!p || !(await deps.claim(p))) return;
  let resolved: PushContent | undefined;
  if (!p.content && deps.resolveContent) {
    try {
      const candidate = await deps.resolveContent(p);
      if (candidate) {
        resolved = parsePushContent(candidate.title, candidate.body) ?? candidate;
      }
    } catch {
      /* Preserve generic fallback if live content lookup fails or times out. */
    }
  }
  const content = resolved ? pushContent({ content: resolved }) : pushContent(p);
  const options: NotificationOptions & { renotify?: boolean } = {
    body: content.body,
    tag: p.docNo ? ('hn:doc:' + p.docNo) : ('hn:' + p.recipientId),
    renotify: true,
    ...(deps.icon ? { icon: deps.icon } : {}),
    ...(deps.badge ? { badge: deps.badge } : {}),
    data: { type: 'HN_NOTIFICATION', payload: data.data },
  };
  await deps.show(content.title, options as NotificationOptions);
}
