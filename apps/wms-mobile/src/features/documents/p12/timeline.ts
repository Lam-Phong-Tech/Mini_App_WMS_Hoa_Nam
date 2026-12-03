import {
  parseDocumentTimestamp,
  formatDocumentTimestamp,
} from '../../../services/wms/documentTimestamps';
import type {Document} from './contract';

export interface TimelineActorReference {
  name:string;
  kind:'EVENT_SNAPSHOT'|'ACCOUNT_ID_REFERENCE';
  actorId:string|null;
}
const actorUuid=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
/** An account label is an identity reference, never a fabricated event snapshot. */
export function timelineActorReference(actor:unknown,names:Record<string,string>={}):TimelineActorReference|null {
  if(!actor||typeof actor!=='object'||Array.isArray(actor))return null;
  const value=actor as Record<string,unknown>;
  const ids=[value.id,value.user_id,value.actor_id].filter(actorUuid);
  if(new Set(ids.map(id=>id.toLowerCase())).size>1)return null;
  const actorId=ids[0]??null;
  if(typeof value.name_snapshot==='string'&&value.name_snapshot.trim())return {name:value.name_snapshot.trim(),kind:'EVENT_SNAPSHOT',actorId};
  if(!actorId)return null;
  if(value.user_id===actorId&&value.display_name_status==='CURRENT_DIRECTORY_LABEL_NOT_HISTORICAL_SNAPSHOT'
    &&value.display_name_source==='app_user.display_name'&&typeof value.display_name==='string'&&value.display_name.trim())
    return {name:value.display_name.trim(),kind:'ACCOUNT_ID_REFERENCE',actorId};
  const key=actorId.toLowerCase();
  const name=Object.hasOwn(names,key)?names[key]:undefined;
  return typeof name==='string'&&name.trim()?{name:name.trim(),kind:'ACCOUNT_ID_REFERENCE',actorId}:null;
}
/** Only direct milestone actors or a unique recorded owner event may supply identity. */
export function timelineMilestoneActorReference(doc:Document,key:string,actor:unknown):TimelineActorReference|null {
  const direct=timelineActorReference(actor,doc.actorReferenceNames);
  if(actor!==null&&actor!==undefined)return direct;
  if(key==='created')return timelineActorReference({id:doc.source.created_by},doc.actorReferenceNames);
  if(key!=='posted')return null;
  const expected=doc.type==='outbound'?'post_issue':'post_receipt';
  const rows=Array.isArray(doc.source.status_history)?doc.source.status_history:[];
  const matches=rows.filter(item=>{
    if(!item||typeof item!=='object'||Array.isArray(item))return false;
    const row=item as Record<string,unknown>;
    return (row.stock_document_id===undefined||row.stock_document_id===doc.id)
      &&typeof row.action==='string'&&row.action.toLowerCase()===expected&&row.to_status==='POSTED';
  }) as Record<string,unknown>[];
  if(matches.length!==1)return null;
  const row=matches[0];
  return timelineActorReference({id:row.changed_by??row.actor_id},doc.actorReferenceNames);
}

/** Legacy event timestamp seam; preserve the source, never infer from status. */
export function timelineTime(value: unknown): string {
  if (typeof value !== 'string') return 'Chưa có thời điểm ghi nhận';
  const m =
    /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}(?::?\d{2})?)$/.exec(
      value,
    );
  if (!m) return 'Chưa có thời điểm ghi nhận';
  const zone =
    m[4] === 'Z'
      ? 'Z'
      : m[4].length === 3
      ? m[4] + ':00'
      : m[4].length === 5
      ? m[4].slice(0, 3) + ':' + m[4].slice(3)
      : m[4];
  return formatDocumentTimestamp(
    parseDocumentTimestamp(m[1] + 'T' + m[2] + (m[3] ? '.' + m[3] : '') + zone),
    { timeFirst: false },
  );
}

// Explicit owner action keys, NOT guessed from title, readiness or current state.
const actions: Record<string, string> = {
  scan_start: 'Bắt đầu quét sản phẩm',
  scan_started: 'Bắt đầu quét sản phẩm',
  post_receipt: 'Ghi sổ phiếu nhập',
  post_issue: 'Ghi sổ phiếu xuất',
  submit: 'Gửi phiếu',
  approve: 'Duyệt phiếu',
  cancel: 'Hủy phiếu',
  note: 'Ghi chú hồ sơ',
  assign_item_nfc: 'Gán thẻ NFC',
  replace_item_nfc: 'Thay thẻ NFC',
  revoke_item_nfc: 'Thu hồi thẻ NFC',
};
const warrantyActions: Record<string,string> = {
  receive: 'Tiếp nhận bảo hành',
  check: 'Kiểm tra bảo hành',
  repair: 'Sửa chữa bảo hành',
  complete: 'Hoàn tất sửa chữa',
  return: 'Bàn giao trả khách',
  cancel: 'Hủy hồ sơ bảo hành',
  note: 'Ghi chú hồ sơ bảo hành',
};
export function timelineEventTitle(key: unknown, source?: string): string {
  if (source === 'warranty' && typeof key === 'string' && Object.hasOwn(warrantyActions,key.toLowerCase()))
    return warrantyActions[key.toLowerCase()];
  return typeof key === 'string' && Object.hasOwn(actions, key.toLowerCase())
    ? actions[key.toLowerCase()]
    : 'Hoạt động khác (chưa có nhãn)';
}

/** The rail shows overall progress; individual points still require evidence. */
export function timelineProgress(recorded: boolean[]): { currentIndex: number; connected: boolean[] } {
  const currentIndex = recorded.lastIndexOf(true);
  return {
    currentIndex,
    connected: recorded.map((_, index) => index < currentIndex),
  };
}

/** A send timestamp is a display reference, not evidence of a check event. */
export function checkTimeReference(
  documentType: string,
  checkAvailability: string,
  sent: { availability?: string; occurred_at?: string | null; timestamp_source?: string | null } | undefined,
): string | undefined {
  if (documentType === 'warranty' || checkAvailability !== 'NOT_RECORDED' ||
      sent?.availability !== 'RECORDED' || !sent.occurred_at || !sent.timestamp_source ||
      timelineTime(sent.occurred_at) === 'Chưa có thời điểm ghi nhận') return undefined;
  return timelineTime(sent.occurred_at);
}

/** Stock owner flows have separate labels while retaining owner-scoped evidence. */
export function stockMilestoneLabels(type: 'inbound' | 'outbound'): [string, string][] {
  return type === 'outbound'
    ? [['created', 'Tạo phiếu xuất'], ['checked', 'Kiểm tra hàng xuất'], ['nfc_optional', 'Gán thẻ NFC (không bắt buộc)'], ['sent_to_web', 'Gửi phiếu xuất lên Web'], ['posted', 'Đã ghi sổ xuất kho']]
    : [['created', 'Tạo chứng từ'], ['checked', 'Kiểm tra sản phẩm'], ['sent_to_web', 'Gửi phiếu lên Web'], ['posted', 'Đã ghi sổ']];
}

/** Planned warranty steps alongside, but never substituted for, recorded events. */
export function warrantyTimelineSteps<T extends {event_type?: unknown}>(events: T[]) {
  const definitions = [
    ['RECEIVE', 'Tiếp nhận bảo hành'], ['CHECK', 'Kiểm tra bảo hành'],
    ['REPAIR', 'Sửa chữa bảo hành'], ['COMPLETE', 'Hoàn tất sửa chữa'],
    ['RETURN', 'Bàn giao trả khách'],
  ] as const;
  const used = new Set<number>();
  const steps = definitions.map(([key, label]) => {
    const index = events.findIndex((event, i) => !used.has(i) && typeof event.event_type === 'string' && event.event_type.toUpperCase() === key);
    if (index >= 0) used.add(index);
    return { key, label, event: index < 0 ? undefined : events[index] };
  });
  return { steps, otherEvents: events.filter((_, i) => !used.has(i)) };
}
