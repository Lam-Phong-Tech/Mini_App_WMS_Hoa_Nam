/**
 * Chiều cao thật của từng hàng trong danh sách dài. Danh sách dựng lại (tải thêm, quay lại từ trang sản phẩm) thì mỗi hàng
 * đứng đúng chỗ cũ ngay từ khung hình đầu, không phải đoán chiều cao rồi nhảy trang khi đo xong.
 * `scope` gồm loại danh sách, số cột và bề rộng: đổi một trong ba thì chiều cao cũ không dùng lại được.
 */
interface ScopeHeights { rows: Map<string, number>; sum: number }

const scopes = new Map<string, ScopeHeights>();
/** Ít hàng quá thì số trung bình chưa đáng tin. */
const ENOUGH_ROWS = 4;

export const rememberRowHeight = (scope: string, row: string, height: number): void => {
  if (!(height > 0)) return;
  const known = scopes.get(scope) ?? { rows: new Map<string, number>(), sum: 0 };
  known.sum += height - (known.rows.get(row) ?? 0);
  known.rows.set(row, height);
  scopes.set(scope, known);
};

/** Hàng đã đo thì trả đúng số đo; chưa thì trung bình của những hàng đã đo, chưa có nữa mới dùng số ước lượng. */
export const estimateRowHeight = (scope: string, row: string, fallback: number): number => {
  const known = scopes.get(scope);
  if (!known) return fallback;
  return known.rows.get(row) ?? (known.rows.size >= ENOUGH_ROWS ? Math.round(known.sum / known.rows.size) : fallback);
};
