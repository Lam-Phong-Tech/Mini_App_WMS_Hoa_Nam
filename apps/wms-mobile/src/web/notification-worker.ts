/// <reference lib="webworker" />
import { decodePushPayload } from '../features/notifications/delivery/parse';
import {
  pushClientEligible,
  parsePushContent,
} from '../features/notifications/delivery/pushPolicy';
import type {
  PushContent,
  PushPayload,
} from '../features/notifications/delivery/types';
import { bindingMatches } from '../features/notifications/delivery/pushPolicy';
import {
  claimPush,
  readPushBinding,
  storePushClick,
} from './notificationPushStore';
import {
  receiveBackgroundPush,
  handlePushClick,
} from './notificationWorkerHandler';
import config from './firebasePublicConfig.json';
declare const self: ServiceWorkerGlobalScope;
// Install click ownership before Firebase installs its default click handler.
self.addEventListener('notificationclick', event => {
  if (event.notification.data?.type !== 'HN_NOTIFICATION') return;
  event.stopImmediatePropagation();
  event.notification.close();
  event.waitUntil(
    handlePushClick(event.notification.data.payload, {
      origin: self.location.origin,
      readBinding: readPushBinding,
      storeClick: storePushClick,
      clients: async () =>
        (await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        })) as WindowClient[],
      openWindow: url => self.clients.openWindow(url),
    }),
  );
});
async function resolveContentFromClient(
  rawData: unknown,
  payload: PushPayload,
): Promise<PushContent | undefined> {
  if (typeof MessageChannel === 'undefined') return undefined;
  const list = (await self.clients.matchAll({
    type: 'window',
    includeUncontrolled: true,
  })) as WindowClient[];
  const eligible = list.filter(c => pushClientEligible(c.url, self.location.origin));
  for (const client of eligible) {
    const resolved = await new Promise<PushContent | undefined>(resolve => {
      const channel = new MessageChannel();
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        channel.port1.close();
        resolve(undefined);
      }, 2500);
      channel.port1.onmessage = event => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        channel.port1.close();
        const data = event.data as { title?: unknown; body?: unknown } | null;
        resolve(data ? parsePushContent(data.title, data.body) : undefined);
      };
      try {
        client.postMessage(
          { type: 'HN_RESOLVE_NOTIFICATION_CONTENT', payload: rawData, recipientId: payload.recipientId },
          [channel.port2],
        );
      } catch {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          channel.port1.close();
          resolve(undefined);
        }
      }
    });
    if (resolved) return resolved;
  }
  if (self.location.origin === 'https://appqr.lptech.info.vn' && payload.recipientId) {
    try {
      const resp = await fetch(
        self.location.origin + '/wms-api/api/v1/notifications/' + encodeURIComponent(payload.recipientId),
        { credentials: 'include', headers: { Accept: 'application/json' } },
      );
      if (resp.ok) {
        const json = await resp.json();
        const item = (json.data ?? json) as {
          title?: string;
          message?: string;
          document_no?: string;
          documentNo?: string;
          actor_name?: string;
          actorName?: string;
          warehouse_name_snapshot?: string;
          warehouseNameSnapshot?: string;
        } | null;
        if (item) {
          const doc = item.document_no ?? item.documentNo;
          const t = item.title?.trim() || (doc ? `Phiếu ${doc}` : undefined);
          const b = item.message?.trim() || (doc ? `Có cập nhật mới cho phiếu ${doc}.` : undefined);
          if (t && b) {
            return parsePushContent(t, b) ?? { title: t, body: b };
          }
        }
      }
    } catch {
      // Ignore background fetch failure and fall back to payload content
    }
  }
  return undefined;
}

// No fetch/cache handlers. The worker never reads or refreshes business auth.
if (self.location.origin === 'https://appqr.lptech.info.vn')
  void (async () => {
    const [{ initializeApp }, { getMessaging, onBackgroundMessage }] =
      await Promise.all([
        import('firebase/app'),
        import('firebase/messaging/sw'),
      ]);
    const app = initializeApp(config, 'hn-notification-worker');
    onBackgroundMessage(getMessaging(app), payload =>
      receiveBackgroundPush(payload, {
        claim: claimPush,
        show: (t, o) => self.registration.showNotification(t, o),
        resolveContent: p => resolveContentFromClient(payload?.data, p),
        icon: self.location.origin + '/notification-icon.png',
        badge: self.location.origin + '/notification-icon.png',
      }),
    );
  })();
