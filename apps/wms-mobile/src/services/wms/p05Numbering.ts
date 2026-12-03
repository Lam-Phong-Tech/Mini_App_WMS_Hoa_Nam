import { P05ApiError } from '../../features/outbound/linked/p05-contract';
import { vietnamTimeParts } from '../../time/vietnamTime';
export const P05_NUMBERING_CONTRACT = 'p05-save-numbering-v1' as const;
export const P05_NUMBERING_REVISION_R1 = 'p05-save-numbering-r1' as const;
export const P05_NUMBERING_REVISION_R2 = 'p05-save-numbering-r2' as const;
export const P05_NUMBERING_REVISION = P05_NUMBERING_REVISION_R2;
export const P05_NUMBERING_REVISIONS = [
  P05_NUMBERING_REVISION_R1,
  P05_NUMBERING_REVISION_R2,
] as const;
export type P05NumberingRevision = (typeof P05_NUMBERING_REVISIONS)[number];
export const P05_NUMBERING_HEADER = 'X-Outbound-Numbering-Contract';
export const P05_NUMBERING_FORMAT_SEQUENCE = 'PX-YYYYMMDD-SEQUENCE' as const;
export const P05_NUMBERING_FORMAT_TIMESTAMP = 'PX-YYYYMMDDHHmmss' as const;
export const P05_NUMBERING_FORMATS = [
  P05_NUMBERING_FORMAT_SEQUENCE,
  P05_NUMBERING_FORMAT_TIMESTAMP,
] as const;
export type P05NumberingFormat = (typeof P05_NUMBERING_FORMATS)[number];
export const P05_DOCUMENT_NO_RE = /^(?:PX-\d{14}|PX-\d{8}-\d{4,})$/;
export function isValidP05DocumentNo(value: unknown): value is string {
  return typeof value === 'string' && P05_DOCUMENT_NO_RE.test(value);
}
/** Tạo mã phiếu xuất kho chuẩn định dạng PX-YYYYMMDDHHmmss theo giờ Việt Nam */
export function generateP05DocumentNo(date: unknown = Date.now()): string {
  const parts = vietnamTimeParts(date);
  if (parts) {
    return `PX-${parts.year}${parts.month}${parts.day}${parts.hour}${parts.minute}${parts.second}`;
  }
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const utc = d.getTime() + d.getTimezoneOffset() * 60000;
  const vn = new Date(utc + 3600000 * 7);
  const y = vn.getFullYear();
  const m = pad(vn.getMonth() + 1);
  const day = pad(vn.getDate());
  const h = pad(vn.getHours());
  const min = pad(vn.getMinutes());
  const s = pad(vn.getSeconds());
  return `PX-${y}${m}${day}${h}${min}${s}`;
}
export interface P05NumberingCapability {
  contract: typeof P05_NUMBERING_CONTRACT;
  revision: P05NumberingRevision;
  mode: 'MANUAL_CREATE_ONLY';
  schema_ready: boolean;
  allowed: boolean;
  format: P05NumberingFormat;
  cancel_policy: 'RETAIN_NEVER_REUSE';
  source_linked_policy: 'KEEP_SOURCE_DOCUMENT_NO';
  stock_effect: 'NONE';
}
const object = (v: unknown): Record<string, any> | undefined =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, any>)
    : undefined;
const invalid = (): never => {
  throw new P05ApiError(
    'P05_NUMBERING_CONTRACT_INVALID',
    'Nguồn cấp mã PX chưa được xác minh.',
    { unknown: true },
  );
};
export function p05NumberingCapability(
  context: unknown,
): P05NumberingCapability | undefined {
  const c = object(context);
  if (!c || c.numbering === undefined) return undefined;
  const n = object(c.numbering),
    s = object(n?.save);
  if (
    !n ||
    n.contract !== P05_NUMBERING_CONTRACT ||
    !P05_NUMBERING_REVISIONS.includes(n.revision as any) ||
    n.mode !== 'MANUAL_CREATE_ONLY' ||
    typeof n.schema_ready !== 'boolean' ||
    typeof n.allowed !== 'boolean' ||
    !P05_NUMBERING_FORMATS.includes(n.format as P05NumberingFormat) ||
    n.cancel_policy !== 'RETAIN_NEVER_REUSE' ||
    n.source_linked_policy !== 'KEEP_SOURCE_DOCUMENT_NO' ||
    n.stock_effect !== 'NONE' ||
    c.document_number_assignment !==
      (n.schema_ready ? 'WITH_DRAFT_SAVE' : 'UNAVAILABLE') ||
    !s ||
    s.method !== 'PUT' ||
    s.path !== '/api/v1/mini-app/drafts/{draft_id}' ||
    s.operation !== 'OUTBOUND' ||
    s.headers?.[P05_NUMBERING_HEADER] !== P05_NUMBERING_CONTRACT ||
    s.response_field !== 'data.document.document_no'
  )
    invalid();
  return n as P05NumberingCapability;
}
export const p05CanNumber = (context: unknown) => {
  const c = object(context),
    p = object(c?.permissions),
    n = p05NumberingCapability(context);
  if (!n?.schema_ready) return false;
  if (n.revision === P05_NUMBERING_REVISION_R2) {
    return n.allowed === true;
  }
  return n.allowed || (p?.read === true && p?.save === true);
};
export function p05OfficialDraftNumber(
  draft: unknown,
  requireAssigned = false,
): string | null {
  const d = object(draft) ?? invalid();
  if (
    d.document_no === null &&
    d.numbering_status === 'AWAITING_EXPLICIT_SAVE' &&
    !requireAssigned
  )
    return null;
  if (
    !isValidP05DocumentNo(d.document_no) ||
    d.numbering_status !== 'ASSIGNED'
  )
    invalid();
  return d.document_no;
}
export function p05NumberingMeta(body: unknown) {
  const m = object(object(body)?.meta);
  if (
    m?.numbering_contract !== P05_NUMBERING_CONTRACT ||
    !P05_NUMBERING_REVISIONS.includes(m.numbering_revision as any)
  )
    invalid();
}
