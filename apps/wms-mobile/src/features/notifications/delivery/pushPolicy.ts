import { deliveryUuid } from './parse';
import type { DeliveryBinding, PushContent, PushPayload } from './types';
import type { NotificationItem } from '../../../services/wms/notifications';
import {notificationMessage} from '../notificationMessage';
export const PUSH_TITLE = 'Hoa Nam Scanner';
export const PUSH_BODY = 'Bạn có thông báo nghiệp vụ mới.';
const unsafeText = /[<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/;
/** Bounded plain text from the BE's recipient-authorized event snapshot. */
export function parsePushContent(title: unknown, body: unknown): PushContent | undefined {
  const clean = (value: unknown, limit: number): string | undefined => {
    if (typeof value !== 'string') return undefined;
    const s = value.trim();
    if (s.length === 0 || unsafeText.test(s)) return undefined;
    return s.length > limit ? s.slice(0, limit - 1) + '…' : s;
  };
  const t = clean(title, 80);
  const b = clean(body, 240);
  return t && b ? { title: t, body: b } : undefined;
}
export function pushContent(payload?: Pick<PushPayload, 'content'> & { title?: string; body?: string; message?: string; docNo?: string; documentNo?: string }): PushContent {
  if (payload?.content) return payload.content;
  const doc = payload?.docNo ?? payload?.documentNo;
  const t = typeof payload?.title === 'string' && payload.title.trim().length > 0
    ? payload.title.trim()
    : (doc ? `Phiếu ${doc}` : PUSH_TITLE);
  const b = typeof payload?.body === 'string' && payload.body.trim().length > 0
    ? payload.body.trim()
    : (typeof payload?.message === 'string' && payload.message.trim().length > 0
      ? payload.message.trim()
      : (doc ? `Có cập nhật mới cho phiếu ${doc}.` : PUSH_BODY));
  return { title: t, body: b };
}
/** P13 GET is already scoped by recipient/session. Never derive approval from status. */
export function notificationItemContent(item: NotificationItem): PushContent | undefined {
  const plain = (value: string | null | undefined, max: number) => {
    if (!value) return undefined;
    const text = value.replace(/\s+/g, ' ').trim();
    return text.length > max ? text.slice(0, max - 1) + '…' : text;
  };
  const title = plain(item.title, 80)
    ?? (item.documentNo ? `Phiếu ${item.documentNo}` : undefined)
    ?? (item.message ? plain(item.message.slice(0, 40), 80) : undefined)
    ?? PUSH_TITLE;
  const baseBody = plain(notificationMessage(item), 200)
    ?? (item.documentNo ? `Có cập nhật mới cho phiếu ${item.documentNo}.` : undefined);
  const combined = `${title} ${baseBody ?? ''}`.toLowerCase();
  const extras = [
    item.warehouseNameSnapshot &&
    !combined.includes(item.warehouseNameSnapshot.trim().toLowerCase())
      ? `Kho: ${item.warehouseNameSnapshot.trim()}`
      : undefined,
    item.documentNo && !combined.includes(item.documentNo.trim().toLowerCase())
      ? `Phiếu: ${item.documentNo.trim()}`
      : undefined,
    item.actorName && !combined.includes(item.actorName.trim().toLowerCase())
      ? `Người tạo: ${item.actorName.trim()}`
      : undefined,
  ].filter(Boolean);
  const fullBody = [baseBody, ...extras].filter(Boolean).join(' · ');
  const body = plain(fullBody, 240) ?? PUSH_BODY;
  return parsePushContent(title, body) ?? { title, body };
}
export function bindingMatches(
  a: DeliveryBinding | null,
  b: DeliveryBinding,
): boolean {
  return (
    !!a &&
    a.registrationId === b.registrationId &&
    a.bindingVersion === b.bindingVersion
  );
}
export function pushClientEligible(url: string, origin: string): boolean {
  try {
    const u = new URL(url);
    return (
      u.origin === origin &&
      u.pathname === '/' &&
      u.searchParams.get('hn-frame') === '1' &&
      u.searchParams.get('view') !== 'review'
    );
  } catch {
    return false;
  }
}
export function pushClickUrl(recipientId: string, origin: string): string {
  if (!deliveryUuid(recipientId) || origin !== 'https://appqr.lptech.info.vn')
    throw Error('Invalid notification route');
  return origin + '/?hn-frame=1&notificationRecipientId=' + recipientId;
}
