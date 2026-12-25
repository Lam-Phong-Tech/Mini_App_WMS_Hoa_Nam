/**
 * Số phiếu nhập hiển thị trên P04 (thông tin, quét, kiểm tra).
 *
 * Chỉ số do máy chủ cấp (`document_no` trong phản hồi SAVE/đọc lại của chính
 * nháp này) mới được hiển thị là số phiếu. Máy chủ đánh số theo kho (ví dụ
 * `NK00003`) và có thể đổi định dạng, nên client không lọc theo mẫu PN/PX và
 * không tự sinh số theo đồng hồ máy: một số tự sinh trông như số chính thức
 * nhưng không tồn tại trong WMS. Số PN cũ do máy chủ trả về vẫn hiển thị
 * nguyên văn, không đổi.
 */
export const P04_DOCUMENT_NO_UNASSIGNED = 'Chưa có số phiếu';

export function p04OfficialDocumentNo(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

export function p04DocumentNoLabel(value: unknown): string {
  return p04OfficialDocumentNo(value) ?? P04_DOCUMENT_NO_UNASSIGNED;
}
