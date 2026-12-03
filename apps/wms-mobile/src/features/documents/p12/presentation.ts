import {HN_UI} from '../../../theme/uiKitV3';
import type { Document, Source } from './contract';
import {STOCK_WAITING_WEB_LABEL} from '../../../ui/stockWorkflowLabels';
export function documentSnapshotCaption(doc:Document):string{
  const version=doc.source.version;
  return 'Bản chứng từ đã tải · Phiên bản '+(typeof version==='string'||typeof version==='number'?String(version):'Chưa xác minh');
}

export interface DocumentStatusPresentation {
  label: string;
  color: string;
  background: string;
}
const neutral = { color: HN_UI.textMuted, background: HN_UI.canvas };
const positive = { color: HN_UI.success, background: HN_UI.successSoft };
const active = { color: HN_UI.textLink, background: HN_UI.canvas };

/** Flat warranty owner fields are not the nested stock-document projection. */
export function warrantyOwnerPresentation(doc: Document) {
  const r = doc.source;
  const value = (v: unknown) => typeof v === 'string' && v.trim() ? v.trim() : null;
  const scoped = r.warehouse_id === doc.warehouseId;
  const actorId = value(r.created_by);
  const creator = r.creator;
  const recordedName = actorId && creator && typeof creator === 'object' && !Array.isArray(creator) &&
    value((creator as Record<string, unknown>).user_id) === actorId
    ? value((creator as Record<string, unknown>).display_name)
    : null;
  return {
    warehouse: (scoped && (value(r.warehouse_name) ?? value(r.warehouse_code))) || doc.warehouseId,
    creator: recordedName ?? 'Chưa xác minh tên người tạo',
    creatorLabel: 'Người tạo',
    creatorNote: recordedName ? null : 'Nguồn hiện chỉ có mã người tạo; cần BE trả tên gắn đúng actor.',
  };
}
const stock: Record<string, string> = {
  DRAFT: 'Nháp',
  SCANNING: 'Chờ xử lý trên Web',
  WAITING_APPROVAL: STOCK_WAITING_WEB_LABEL,
  POSTED: 'Đã ghi sổ',
  CANCELLED: 'Đã hủy',
};
const warranty: Record<string, string> = {
  RECEIVED: 'Đã tiếp nhận',
  CHECKING: 'Đang kiểm tra',
  REPAIRING: 'Đang sửa chữa',
  COMPLETED: 'Chờ bàn giao',
  RETURNED: 'Đã trả khách',
  CANCELLED: 'Đã hủy',
};

/** Display only. Never changes canonical/readiness or establishes Web handoff. */
export function canonicalStatusPresentation(
  type: Source,
  canonical: string | null | undefined,
): DocumentStatusPresentation {
  const labels = type === 'warranty' ? warranty : stock;
  const label = labels[canonical ?? ''] ?? 'Chưa xác minh trạng thái';
  const palette =
    canonical === 'POSTED' || canonical === 'RETURNED'
      ? positive
      : canonical === 'CANCELLED' || !labels[canonical ?? '']
      ? neutral
      : active;
  return { label, ...palette };
}

export function documentOwnerStatusPresentation(
  doc: Document,
): DocumentStatusPresentation {
  if(doc.displayStatus?.availability==='STALE')return {label:'Cần đọc lại phiên bản',color:HN_UI.warning,background:HN_UI.warningSoft};
  const current = canonicalStatusPresentation(
    doc.type,
    doc.p12.status.canonical,
  );
  // Only normalized projection from the strict aggregate parser is accepted.
  // Do not trust arbitrary detail/source.display_status or reuse a list label
  // for a newer detail response with a different canonical state.
  if (doc.displayStatus?.availability === 'MAPPED')
    return {
      ...current,
      ...(['SCANNING', 'WAITING_APPROVAL', 'READY_TO_ISSUE'].includes(
        doc.displayStatus.value ?? '',
      )
        ? { color: HN_UI.warning, background: HN_UI.warningSoft }
        : {}),
      label: doc.type!=='warranty'&&['SCANNING','WAITING_APPROVAL','READY_TO_ISSUE'].includes(doc.displayStatus.value??'')?STOCK_WAITING_WEB_LABEL:doc.displayStatus.label!,
    };
  if (doc.displayStatus)
    return { ...neutral, label: 'Chờ xác minh trạng thái' };
  if(doc.type!=='warranty'&&!['POSTED','CANCELLED'].includes(doc.p12.status.canonical??'')&&(
    doc.p12.status.mini_app==='WAITING_APPROVAL'||doc.type==='outbound'&&doc.p12.status.mini_app==='READY_TO_ISSUE'&&doc.p12.status.readiness.ready_for_issue===true
  ))return {label:STOCK_WAITING_WEB_LABEL,color:HN_UI.warning,background:HN_UI.warningSoft};
  return current;
}
/** The visible Web label is a separate validated handoff axis, never readiness. */
export function documentStatusPresentation(doc:Document):DocumentStatusPresentation{
  const owner=documentOwnerStatusPresentation(doc);
  if(doc.displayStatus?.availability==='STALE'||doc.displayStatus?.availability==='UNAVAILABLE')return owner;
  if(doc.p12.status.canonical==='POSTED')return canonicalStatusPresentation(doc.type,'POSTED');
  if(doc.type!=='warranty'&&doc.webHandoff?.state==='WAITING_WEB_POST')return {label:doc.webHandoff.label,color:HN_UI.warning,background:HN_UI.warningSoft};
  return owner;
}
export function documentPartnerLabel(doc:Document):string{
  const p=doc.partnerSnapshot;
  if(p){
    if(p.role==='WITHHELD')return 'Thông tin khách trong hồ sơ';
    if(p.displayName!==null)return p.displayName;
    if(p.supplier?.status==='NOT_SELECTED')return 'Không chọn nhà cung cấp';
    if(p.supplier?.status==='SOURCE_UNAVAILABLE')return 'Nguồn nhà cung cấp chưa sẵn sàng';
    return p.role==='SUPPLIER'?'Chưa ghi nhận tên nhà cung cấp':'Chưa ghi nhận người nhận';
  }
  if(doc.type==='warranty')return 'Thông tin khách trong hồ sơ';
  // The older detail contract is also a validated, persisted supplier snapshot.
  // An explicit missing/empty choice must not be replaced by a legacy name.
  const supplier=doc.type==='inbound'?doc.ownerProjection?.supplier:undefined;
  if(supplier){
    if(supplier.status==='NOT_SELECTED')return 'Không chọn nhà cung cấp';
    if(supplier.name_status==='SNAPSHOT_RECORDED'&&supplier.name!==null)return supplier.name;
    if(supplier.status==='SOURCE_UNAVAILABLE')return 'Nguồn nhà cung cấp chưa sẵn sàng';
    return 'Chưa ghi nhận tên nhà cung cấp';
  }
  if (doc.partnerReadIssue === 'READ_UNAVAILABLE') return 'Chưa xác minh nhà cung cấp';
  const partner = doc.source.partner as { display_name?: unknown; name?: unknown } | undefined;
  const raw = doc.source as Record<string, unknown>;
  const name = partner?.display_name || partner?.name || raw?.recipient_name || raw?.partner_name || raw?.customer_name || raw?.supplier_name;
  if (typeof name === 'string' && name.trim()) return name.trim();
  return 'Chưa xác minh đối tác';
}

export function documentReferenceLabel(doc:Document):string|null{
  const s=doc.source as Record<string,unknown>|undefined;
  if(!s||s.free_text_redacted)return null;
  const number=doc.number?.trim()||'';
  for(const candidate of [s.source_reference,s.document_name,s.title]){
    if(typeof candidate!=='string')continue;
    const trimmed=candidate.trim();
    if(trimmed&&trimmed!==number)return trimmed;
  }
  return null;
}
