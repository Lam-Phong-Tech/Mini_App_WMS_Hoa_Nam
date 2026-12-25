import {AppError} from '../../../errors/AppError';

// Exact public codes only. Never display an arbitrary server code or message.
const messages = Object.freeze({
  P19_CHECK_FAILED: 'Chưa kiểm tra được kết quả. Kiểm tra kết nối hoặc liên hệ hỗ trợ.',
  P19_CHECK_NETWORK: 'Chưa kết nối được máy chủ để đối chiếu. Kiểm tra kết nối mạng.',
  P19_CHECK_TIMEOUT: 'Máy chủ chưa phản hồi kịp khi đối chiếu. Chờ rồi kiểm tra lại kết quả.',
  P19_CHECK_HTTP: 'Máy chủ chưa cung cấp được kết quả đối chiếu. Liên hệ hỗ trợ nếu lỗi tiếp diễn.',
  P19_CHECK_AUTH: 'Chưa xác minh được phiên hiện tại để đối chiếu. Giữ phiên và liên hệ hỗ trợ.',
  P19_CHECK_GATE: 'Điều kiện đối chiếu hiện tại chưa được xác minh. Liên hệ hỗ trợ.',
  P19_CHECK_BUSY: 'Một lượt kiểm tra đang thực hiện. Chờ lượt đó kết thúc.',
  P19_CHECK_NOT_READY: 'Chưa đủ điều kiện kiểm tra yêu cầu gốc. Giữ phiếu và liên hệ hỗ trợ.',
  P19_DEV_ONLY: 'Môi trường đối chiếu chưa được xác minh. Liên hệ hỗ trợ.',
  P19_RUNTIME_UNVERIFIED: 'Chưa xác minh được máy chủ đúng môi trường để đối chiếu.',
  P19_SCOPE_CHANGED: 'Phiên hoặc kho không còn khớp yêu cầu gốc. Giữ phiếu và liên hệ hỗ trợ.',
  P19_PATH_NOT_OWNED: 'Đường đối chiếu không khớp yêu cầu gốc. Liên hệ hỗ trợ.',
  P19_RECONCILE_MODE_INVALID: 'Không xác minh được loại yêu cầu cần đối chiếu.',
  P19_RESPONSE_INVALID: 'Phản hồi đối chiếu chưa đúng hợp đồng được hỗ trợ. Liên hệ hỗ trợ.',
  P19_CHECK_IDENTITY: 'Phản hồi đối chiếu không khớp định danh yêu cầu gốc.',
  P19_CHECK_RECEIPT: 'Chưa xác minh được biên nhận của yêu cầu gốc.',
  P19_CURRENT_VERSION_MISMATCH: 'Phiên bản đọc lại chưa khớp biên nhận của yêu cầu gốc.',
  P19_CURRENT_BUSINESS_MISMATCH: 'Phiếu đọc lại chưa khớp biên nhận của yêu cầu gốc.',
  P19_CURRENT_SNAPSHOT_CONFLICT: 'Dữ liệu đọc lại chưa khớp nội dung yêu cầu gốc.',
  P19_JOURNAL_FAILED: 'Chưa xác minh được dữ liệu giữ yêu cầu trên thiết bị. Giữ dữ liệu và liên hệ hỗ trợ.',
  P21_ORIGINAL_REQUEST_CHANGED: 'Yêu cầu trên thiết bị không còn khớp yêu cầu đã chọn. Liên hệ hỗ trợ.',
  P21_ORIGINAL_OWNER_CHANGED: 'Chủ sở hữu yêu cầu không còn khớp. Giữ dữ liệu và liên hệ hỗ trợ.',
  P21_OWNER_UNVERIFIED: 'Chưa xác minh được chủ sở hữu để đọc kết quả yêu cầu gốc.',
  P21_CHECK_ONLY: 'Đối chiếu chỉ cho phép đọc đúng yêu cầu gốc.',
});
type SafeCode = keyof typeof messages;
export interface P19ReadDiagnostic {
  code: SafeCode;
  message: string;
  httpStatus?: number;
}
const record = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === 'object' ? v as Record<string, unknown> : {};
const safeCode = (v: unknown): v is SafeCode => typeof v === 'string' &&
  v.length <= 64 && /^[A-Z][A-Z0-9_]*$/.test(v) && Object.hasOwn(messages, v);
const httpStatus = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 100 && v <= 599;
function diagnostic(code: SafeCode, status?: number): P19ReadDiagnostic {
  return {
    code,
    message: messages[code] + ' Mã: ' + code + '.' +
      (status === undefined ? '' : ' HTTP ' + status + '.') +
      ' Kết quả yêu cầu gốc vẫn chưa rõ; chỉ đối chiếu, không gửi lại.',
    ...(status === undefined ? {} : {httpStatus: status}),
  };
}
/** Called at the current read failure; only typed HTTP metadata survives. */
export function captureP19ReadFailure(cause: unknown): P19ReadDiagnostic {
  const raw = record(cause);
  let code: SafeCode = safeCode(raw.code) ? raw.code : 'P19_CHECK_FAILED';
  if (!safeCode(raw.code) && cause instanceof AppError) {
    switch (cause.kind) {
      case 'network': code = 'P19_CHECK_NETWORK'; break;
      case 'timeout': code = 'P19_CHECK_TIMEOUT'; break;
      case 'http': code = 'P19_CHECK_HTTP'; break;
      case 'auth': code = 'P19_CHECK_AUTH'; break;
      case 'parse': code = 'P19_RESPONSE_INVALID'; break;
      case 'blocked_by_gate': case 'blocked_by_edge': case 'wrong_environment':
        code = 'P19_CHECK_GATE'; break;
    }
  }
  return diagnostic(code, cause instanceof AppError && httpStatus(cause.status) ? cause.status : undefined);
}
function asError(d: P19ReadDiagnostic): AppError {
  return new AppError({kind:'unknown',code:d.code,status:d.httpStatus,message:d.message});
}
/** Decode only the sanitized current-check projection emitted by the owner. */
export function p19ReadFailureFromState(value: unknown): AppError {
  const v = record(value), code = safeCode(v.code) ? v.code : 'P19_CHECK_FAILED';
  return asError(diagnostic(code, safeCode(v.code) && httpStatus(v.httpStatus) ? v.httpStatus : undefined));
}
export function p19ReadFailureError(cause: unknown): AppError {
  return asError(captureP19ReadFailure(cause));
}
