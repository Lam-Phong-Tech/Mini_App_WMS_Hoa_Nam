import { AppError, type AppErrorKind } from '../../errors/AppError';

export type P04BootstrapStage =
  | 'session' | 'context' | 'types' | 'local-drafts' | 'draft-capacity'
  | 'restore-draft' | 'document-status' | 'prepare-draft';
export interface P04BootstrapFailure {
  stage: P04BootstrapStage;
  kind: AppErrorKind;
  code?: string;
  status?: number;
}
const subjects: Record<P04BootstrapStage, string> = {
  session: 'phiên làm việc', context: 'kho và quyền nhập', types: 'loại phiếu nhập',
  'local-drafts': 'dữ liệu phiếu đã lưu trên máy', 'draft-capacity': 'danh sách phiếu nháp',
  'restore-draft': 'phiếu nháp trên Web', 'document-status': 'trạng thái phiếu trên Web',
  'prepare-draft': 'thông tin phiếu nhập',
};

/** GET/local initialization failures do not prove that any command was sent. */
export function p04BootstrapError(error: AppError, stage: P04BootstrapStage) {
  const diagnostic: P04BootstrapFailure = {
    stage, kind: error.kind,
    ...(error.code && /^[A-Z][A-Z0-9_]{0,63}$/.test(error.code) ? { code: error.code } : {}),
    ...(Number.isInteger(error.status) && error.status! >= 100 && error.status! <= 599 ? { status: error.status } : {}),
  };
  if (['auth', 'config', 'blocked_by_gate', 'wrong_environment'].includes(error.kind) ||
      (error.kind === 'http' && (error.status ?? 0) < 500) ||
      ['P04_SESSION_CHANGED', 'P03_SESSION_CHANGED'].includes(error.code ?? '')) {
    return { message: error.message, diagnostic };
  }
  const detail = error.kind === 'parse'
    ? 'Phản hồi từ Web chưa hợp lệ.'
    : error.kind === 'http'
    ? 'Web chưa trả được dữ liệu. Thử tải lại thông tin phiếu.'
    : ['network', 'timeout', 'blocked_by_edge'].includes(error.kind)
    ? 'Kiểm tra kết nối rồi tải lại thông tin phiếu.'
    : 'Quay lại rồi mở lại phiếu; nếu vẫn lỗi, cần kiểm tra dữ liệu đã lưu.';
  return { message: `Chưa đọc được ${subjects[stage]}. ${detail} Dữ liệu hiện có được giữ nguyên.`, diagnostic };
}

function object(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}
const nonempty = (value: unknown): value is string => typeof value === 'string' && value.length > 0;
const optionalText = (value: unknown) => value === undefined || typeof value === 'string';
const outcome = (value: unknown) => ['IN_FLIGHT', 'UNKNOWN', 'FAILED', 'CONFLICT'].includes(String(value));
function readablePending(value: unknown) {
  const p = object(value);
  return !!p && ['SAVE', 'RECORD', 'CANCEL'].includes(String(p.command)) &&
    nonempty(p.key) && Number.isSafeInteger(p.version) && (p.version as number) >= 0 &&
    !!object(p.body) && outcome(p.outcome) &&
    optionalText(p.requestId) && optionalText(p.shiftId) && optionalText(p.message) &&
    (p.retryAllowed === undefined || typeof p.retryAllowed === 'boolean');
}
function readableOwnerCheck(value: unknown) {
  const c = object(value);
  return !!c && ['VALIDATE', 'REVIEW'].includes(String(c.command)) &&
    ['IN_FLIGHT', 'UNKNOWN', 'FAILED', 'SUCCEEDED'].includes(String(c.outcome)) &&
    Number.isSafeInteger(c.version) && (c.version as number) >= 0 && !!object(c.body) &&
    optionalText(c.requestId) && optionalText(c.shiftId);
}

/** A damaged checkpoint is retained and blocks entry; never treat it as empty. */
export function assertReadableP04Run(value: unknown, storageId: string): void {
  const r = object(value), identity = object(r?.identity), scope = object(r?.scope), ui = object(r?.ui);
  if (!r || typeof r.id !== 'string' || !r.id || r.id !== storageId || r.id.includes('/') ||
      typeof identity?.documentId !== 'string' || !identity.documentId ||
      identity.documentId !== r.id ||
      typeof identity.scanSessionId !== 'string' || !identity.scanSessionId ||
      !scope || ['actorId', 'authSessionId', 'warehouseId'].some(k => typeof scope[k] !== 'string' || !scope[k]) ||
      !ui || typeof ui.name !== 'string' || !Array.isArray(ui.codes) ||
      ![0, 1, 2].includes(ui.step as number) ||
      !optionalText(ui.note) || !optionalText(ui.supplierId) || !optionalText(ui.docDate) ||
      !Array.isArray(r.items) || !Array.isArray(r.rows) ||
      (r.pending !== undefined && !readablePending(r.pending)) ||
      (r.ownerChecks !== undefined && (!Array.isArray(r.ownerChecks) || !r.ownerChecks.every(readableOwnerCheck))) ||
      typeof r.closed !== 'boolean' || typeof r.updatedAt !== 'number' || !Number.isFinite(r.updatedAt)) {
    throw new AppError({ kind: 'blocked_by_gate', code: 'P04_LOCAL_RECOVERY_REQUIRED',
      message: 'Dữ liệu phiếu đã lưu trên máy chưa đọc được. Giữ nguyên dữ liệu để khôi phục và đối chiếu; chưa tạo hoặc gửi phiếu mới.' });
  }
}
