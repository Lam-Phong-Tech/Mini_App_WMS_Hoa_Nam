/**
 * Chuẩn hoá lỗi cho toàn ứng dụng.
 *
 * Nguồn của `error_code` / `code` / `error.code`: docs/migration/01-api-inventory.md —
 * client hiện đọc cả ba dạng. Đây là `CLIENT_EXPECTED_CONTRACT` (GATE_01 §4),
 * KHÔNG phải contract đã được chủ sở hữu WMS xác nhận.
 */

import type { PasswordPolicy } from '../contracts/p11Security';

export type AppErrorKind =
  | 'network'
  | 'timeout'
  | 'cancelled'
  | 'http'
  | 'parse'
  | 'auth'
  | 'blocked_by_gate'
  /**
   * Bị **lớp biên** (Cloudflare) chặn, chưa tới ứng dụng. Tách khỏi `auth` vì
   * với thủ kho hai thứ này trông giống hệt nhau — "không vào được" — nhưng
   * cách xử lý khác hẳn: cái này phải gọi quản trị hạ tầng, không phải đăng
   * nhập lại. Xem `docs/migration/03-api-contract-delta.md` §4c.
   */
  | 'blocked_by_edge'
  /**
   * Máy chủ khai **tier khác** với tier bản dựng này nhắm tới, hoặc không khai
   * gì cả.
   *
   * Tách khỏi `blocked_by_gate` vì cách xử lý ngược nhau: `blocked_by_gate` là
   * "chưa được duyệt, duyệt xong sẽ gửi được" ⇒ giữ lại chờ. Còn cái này là
   * "bản dựng này đang nói chuyện với sai stack" ⇒ gửi lại bao nhiêu lần cũng
   * sai y như vậy. Người dùng chốt 2026-09-06 mục 4: *"khóa thao tác ghi và báo
   * 'Sai môi trường', không retry."*
   */
  | 'wrong_environment'
  | 'config'
  | 'unknown';

export interface AppErrorInit {
  kind: AppErrorKind;
  message: string;
  /** HTTP status khi kind === 'http'. */
  status?: number;
  /** Mã lỗi nghiệp vụ do server trả về, nếu đọc được. */
  code?: string;
  /** Route API đã trả lỗi, không kèm dữ liệu nhạy cảm trong request. */
  route?: string;
  /** X-Request-ID hoặc request_id từ phản hồi WMS, nếu có. */
  requestId?: string;
  /** Số giây Retry-After đã xác minh từ HTTP 429. */
  retryAfterSeconds?: number;
  /** Vân tay một chiều của lô mã, chỉ gắn cho conflict inbound/record. */
  scanFingerprint?: string;
  /** Số mã trong lô tạo ra scanFingerprint. */
  scanCount?: number;
  fieldErrors?: Readonly<Record<string, readonly string[]>>;
  /** Allowlisted non-secret P11 policy from a 422 error envelope. */
  passwordPolicy?: PasswordPolicy;
  cause?: unknown;
}

export class AppError extends Error {
  readonly kind: AppErrorKind;
  readonly status?: number;
  readonly code?: string;
  readonly route?: string;
  readonly requestId?: string;
  readonly retryAfterSeconds?: number;
  readonly scanFingerprint?: string;
  readonly scanCount?: number;
  readonly fieldErrors?: Readonly<Record<string, readonly string[]>>;
  readonly passwordPolicy?: PasswordPolicy;
  readonly cause?: unknown;

  constructor(init: AppErrorInit) {
    super(init.message);
    this.name = 'AppError';
    this.kind = init.kind;
    this.status = init.status;
    this.code = init.code;
    this.route = init.route;
    this.requestId = init.requestId;
    this.retryAfterSeconds = init.retryAfterSeconds;
    this.scanFingerprint = init.scanFingerprint;
    this.scanCount = init.scanCount;
    this.fieldErrors = init.fieldErrors;
    this.passwordPolicy = init.passwordPolicy;
    this.cause = init.cause;
  }
}

/** Đọc mã lỗi nghiệp vụ theo cả ba dạng mà client đang gặp. */
export function extractErrorCode(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null) {
    return undefined;
  }
  const record = body as Record<string, unknown>;
  if (typeof record.error_code === 'string') {
    return record.error_code;
  }
  if (typeof record.code === 'string') {
    return record.code;
  }
  const nested = record.error;
  if (typeof nested === 'object' && nested !== null) {
    const nestedCode = (nested as Record<string, unknown>).code;
    if (typeof nestedCode === 'string') {
      return nestedCode;
    }
  }
  return undefined;
}

/** Đọc thông điệp lỗi do server trả về, nếu có. */
export function extractErrorMessage(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null) {
    return undefined;
  }
  const record = body as Record<string, unknown>;

  // Đọc danh sách lỗi chi tiết từ errors object (Laravel / WMS validation)
  let validationDetails: string | undefined;
  const errorsObj = record.errors;
  if (typeof errorsObj === 'object' && errorsObj !== null && !Array.isArray(errorsObj)) {
    const list: string[] = [];
    for (const [key, val] of Object.entries(errorsObj as Record<string, unknown>)) {
      if (Array.isArray(val)) {
        const msgs = val.filter((m) => typeof m === 'string' && m.trim().length > 0);
        if (msgs.length > 0) {
          list.push(`${key}: ${msgs.join(', ')}`);
        }
      } else if (typeof val === 'string' && val.trim().length > 0) {
        list.push(`${key}: ${val.trim()}`);
      }
    }
    if (list.length > 0) {
      validationDetails = list.join('; ');
    }
  }

  let primaryMessage: string | undefined;
  if (typeof record.message === 'string' && record.message.trim().length > 0) {
    primaryMessage = record.message.trim();
  } else {
    const nested = record.error;
    if (typeof nested === 'object' && nested !== null) {
      const nestedMessage = (nested as Record<string, unknown>).message;
      if (typeof nestedMessage === 'string' && nestedMessage.trim().length > 0) {
        primaryMessage = nestedMessage.trim();
      }
    } else if (typeof record.error === 'string' && record.error.trim().length > 0) {
      primaryMessage = record.error.trim();
    }
  }

  if (!primaryMessage) {
    for (const key of ['detail', 'description', 'error_description', 'msg', 'title']) {
      const val = record[key];
      if (typeof val === 'string' && val.trim().length > 0) {
        primaryMessage = val.trim();
        break;
      }
    }
  }

  if (validationDetails) {
    if (
      primaryMessage &&
      !primaryMessage.toLowerCase().includes('the given data was invalid') &&
      !primaryMessage.toLowerCase().includes('validation error')
    ) {
      return `${primaryMessage} (${validationDetails})`;
    }
    return validationDetails;
  }

  return primaryMessage;
}

/**
 * Request ID là chìa khoá đối chiếu đúng một request trong log WMS. Backend có
 * thể trả nó bằng header hoặc đặt trong envelope; đọc cả các shape không gây
 * đoán nhầm dữ liệu nghiệp vụ.
 */
export function extractRequestId(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null) {
    return undefined;
  }
  const record = body as Record<string, unknown>;
  for (const candidate of [record.request_id, record.requestId]) {
    if (typeof candidate === 'string' && candidate.trim() !== '') {
      return candidate.trim();
    }
  }
  const meta = record.meta;
  if (typeof meta === 'object' && meta !== null) {
    const metaRecord = meta as Record<string, unknown>;
    for (const candidate of [metaRecord.request_id, metaRecord.requestId]) {
      if (typeof candidate === 'string' && candidate.trim() !== '') {
        return candidate.trim();
      }
    }
  }
  return undefined;
}

export function toAppError(value: unknown): AppError {
  if (value instanceof AppError) {
    return value;
  }
  if (value instanceof Error) {
    if (value.name === 'AbortError') {
      return new AppError({
        kind: 'cancelled',
        message: 'Yêu cầu đã bị huỷ.',
        cause: value,
      });
    }
    return new AppError({
      kind: 'unknown',
      message: value.message,
      cause: value,
    });
  }
  return new AppError({
    kind: 'unknown',
    message: 'Lỗi không xác định.',
    cause: value,
  });
}

/** Thông điệp cho người dùng kho — tiếng Việt, không lộ chi tiết kỹ thuật. */
export function messageForUser(error: AppError): string {
  switch (error.kind) {
    case 'network':
      return 'Không có kết nối mạng. Kiểm tra Wi-Fi hoặc dữ liệu di động rồi thử lại.';
    case 'timeout':
      return 'Máy chủ phản hồi quá lâu. Thử lại sau giây lát.';
    case 'cancelled':
      return 'Yêu cầu đã bị huỷ.';
    case 'auth':
      if (error.code === 'AUTH_SESSION_REPLACED')
        return 'Phiên này đã được thay thế bởi một lần đăng nhập khác. Vui lòng đăng nhập lại; dữ liệu chưa gửi được giữ nguyên.';
      if (error.code === 'AUTH_SESSION_REQUIRED')
        return 'Phiên này cần được xác thực lại. Vui lòng đăng nhập; dữ liệu chưa gửi được giữ nguyên.';
      return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
    case 'blocked_by_gate':
      return error.message;
    case 'blocked_by_edge':
      // Cố ý KHÔNG nói "đăng nhập lại": thủ kho có đăng nhập mười lần cũng
      // không qua được, vì request chưa từng tới ứng dụng.
      return (
        'Máy chủ chặn ứng dụng ở lớp bảo vệ mạng. Đăng nhập lại không giải ' +
        'quyết được — báo quản trị hệ thống kèm mã yêu cầu hiển thị bên dưới.'
      );
    case 'config':
      if(error.code==='P08_STATUS_GROUP_NOT_APPLICABLE')
        return 'Nhóm trạng thái không áp dụng cho loại nghiệp vụ hoặc nguồn đang chọn. Hãy chọn lại bộ lọc.';
      if(error.code==='P08_STATUS_GROUP_UNAVAILABLE')
        return 'Nhóm trạng thái chưa được nguồn đang chọn xác nhận. Hãy chọn Tất cả trạng thái hoặc tải lại dữ liệu.';
      return 'Ứng dụng chưa được cấu hình máy chủ. Liên hệ quản trị.';
    case 'parse':
      return 'Máy chủ trả về dữ liệu không đọc được.';
    case 'http':
      // Compatibility diagnostic while the backend rollback is still pending.
      if (
        error.status === 409 &&
        ['AUTH_SESSION_LIMIT_REACHED', 'AUTH_SESSION_ADMISSION_DRAINING'].includes(error.code ?? '')
      )
        return 'Máy chủ chưa chuyển về cơ chế phiên v1. Vui lòng liên hệ quản trị để hoàn tất cập nhật.';
      if (error.status === 503 && error.code === 'AUTH_SESSION_POLICY_NOT_READY')
        return 'Chính sách phiên đăng nhập trên máy chủ chưa sẵn sàng. Vui lòng liên hệ quản trị.';
      if (error.status === 409) {
        const detail = error.message.trim();
        return detail === ''
          ? 'Dữ liệu đã xung đột trên WMS. Tải lại phiếu trước khi thao tác tiếp.'
          : detail;
      }
      if (error.status === 413) {
        // 🔴 Đo thật 2026-09-06: nginx trả 413 với thân HTML, KHÔNG có
        // `X-Request-ID` — request chưa từng tới Laravel. Ngưỡng đo được là
        // **1 MB** (`client_max_body_size` mặc định, chưa ai đặt).
        //
        // Câu "Yêu cầu không hợp lệ" ở đây là vô dụng: người dùng chọn một ảnh
        // hợp lệ, app đã kiểm nó dưới 10MB, rồi máy chủ từ chối vì một lý do
        // không ai nhìn thấy được. Phải nói đúng nguyên nhân và chỉ đúng người
        // sửa được — thủ kho không tự nâng giới hạn nginx.
        return (
          'Tệp vượt giới hạn dung lượng của máy chủ (khoảng 1MB). Ảnh chụp ' +
          'bằng điện thoại thường lớn hơn mức này — báo quản trị hạ tầng nâng ' +
          'giới hạn tải lên.'
        );
      }
      if (
        error.status === 412 ||
        (error.status === 428 && error.code !== 'POW_REQUIRED')
      ) {
        // Optimistic locking. Bấm lại KHÔNG giải quyết — phải mở lại bản ghi
        // để lấy phiên bản mới.
        return (
          'Dữ liệu trên WMS đã thay đổi từ lúc bạn mở. Mở lại rồi thao tác ' +
          'tiếp — bấm lại ngay sẽ bị từ chối tương tự.'
        );
      }
      const rawMsg = error.message?.trim() ?? '';
      const isGeneric =
        rawMsg === '' ||
        rawMsg === 'HTTP ' + String(error.status) ||
        /^HTTP\s+\d+$/i.test(rawMsg) ||
        rawMsg === 'Yêu cầu không hợp lệ.' ||
        rawMsg === 'Lỗi không xác định.';

      if (error.fieldErrors && Object.keys(error.fieldErrors).length > 0) {
        const fieldList = Object.entries(error.fieldErrors)
          .map(([k, v]) => `${k}: ${v.join(', ')}`)
          .join('\n');
        return isGeneric ? fieldList : `${rawMsg}\n${fieldList}`;
      }

      if (!isGeneric) {
        const codeSuffix =
          error.code && !rawMsg.includes(error.code) ? ` (${error.code})` : '';
        return `${rawMsg}${codeSuffix}`;
      }

      return error.status !== undefined && error.status >= 500
        ? 'Máy chủ đang gặp sự cố. Thử lại sau.'
        : 'Yêu cầu không hợp lệ.';
    default:
      if (
        error.message &&
        error.message.trim() !== '' &&
        error.message !== 'Lỗi không xác định.'
      ) {
        return error.message;
      }
      return 'Đã xảy ra lỗi. Thử lại hoặc báo quản trị.';
  }
}

/**
 * Máy chủ đã **trả lời** hay app **chưa hỏi được**?
 *
 * 🔴 Ranh giới này bị nhầm hai lần trong cùng một tuần — ở luồng bảo hành rồi
 * lại ở luồng xuất kho — nên tách thành một hàm dùng chung thay vì viết lại
 * điều kiện ở mỗi chỗ.
 *
 * | Loại lỗi | Nghĩa | Nói với người dùng |
 * |---|---|---|
 * | 4xx | máy chủ **kết luận** về dữ liệu | *"WMS không nhận ra mã …"* |
 * | 5xx, mất mạng, hết giờ, bị chặn biên | máy chủ **chưa kết luận gì** | *"Chưa hỏi được WMS …"* |
 *
 * Vì sao quan trọng: gộp hai thứ lại thì thủ kho đi kiểm tra mạng trong khi vấn
 * đề nằm ở cái tem — hoặc ngược lại, họ bỏ một kiện hàng tốt ra vì tưởng mã
 * hỏng, trong khi thật ra chỉ là rớt sóng.
 *
 * ⚠️ 5xx cố ý xếp vào *"chưa hỏi được"*: máy chủ lỗi thì nó **chưa hề đánh giá**
 * dữ liệu, nên kết luận gì về mã cũng là bịa.
 */
export function serverAnswered(error: AppError): boolean {
  return (
    error.kind === 'http' &&
    error.status !== undefined &&
    error.status >= 400 &&
    error.status < 500
  );
}

/**
 * Câu giải thích khi một phép `resolve-code` thất bại.
 *
 * @param subject "mã" hoặc thứ đang được hỏi, để ghép vào câu.
 */
export interface PowChallenge {
  readonly challenge_id: string;
  readonly nonce: string;
  readonly difficulty: number;
  readonly algorithm?: string;
  readonly expires_in?: number;
}

export interface AuthErrorMeta {
  readonly attemptsLeft?: number;
  readonly powChallenge?: PowChallenge;
  readonly retryAfter?: number;
}

const authErrorMetaMap = new WeakMap<object, AuthErrorMeta>();

export function attachAuthErrorMeta(error: AppError, meta: AuthErrorMeta): void {
  if (
    meta.attemptsLeft === undefined &&
    meta.powChallenge === undefined &&
    meta.retryAfter === undefined
  ) {
    return;
  }
  authErrorMetaMap.set(error, meta);
}

export function readAuthErrorMeta(error: unknown): AuthErrorMeta | undefined {
  if (typeof error !== 'object' || error === null) {
    return undefined;
  }
  return authErrorMetaMap.get(error);
}

export function resolveFailureReason(
  error: AppError,
  rawCode: string,
): string {
  if (serverAnswered(error)) {
    return (
      'WMS không nhận ra mã "' +
      rawCode +
      '"' +
      (error.code === undefined ? '' : ' (' + error.code + ')') +
      '.'
    );
  }
  return (
    'Chưa hỏi được WMS về mã "' +
    rawCode +
    '": ' +
    messageForUser(error) +
    ' Quét lại khi có mạng.'
  );
}
