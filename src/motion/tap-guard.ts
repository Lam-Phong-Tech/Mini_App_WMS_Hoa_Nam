/**
 * Chạm đúp. Nhiều người quen chạm hai cái liền nhau. Cái thứ hai rơi vào thứ vừa hiện ra ngay dưới ngón tay (trang mới,
 * thanh menu sau tấm vừa đóng, bộ − số + vừa thay nút Thêm), nên app làm một việc khách không hề chọn: tự thêm hàng,
 * tự sang Giỏ, tự rời trang.
 *
 * Luật cho cả app: vừa chạm một nút mà chạm lại đúng chỗ đó, trúng thứ khác, thì bỏ qua. Bấm liền tay cùng một nút
 * (tăng số lượng, ảnh kế tiếp) vẫn ăn từng lần.
 */
export const DOUBLE_TAP_MS = 450;
/** Chạm vào nhãn thì trình duyệt sinh thêm một cú bấm cho ô bên trong, gần như cùng lúc: vẫn là một cú chạm. */
const ONE_TAP_MS = 25;
/** Hai cú chạm liền nhau của một ngón tay lệch nhau không quá chừng này. */
const SAME_SPOT_PX = 32;
const PRESSABLE = "button, a[href], label, input, select, textarea, summary, [role='button']";

export interface Tap { at: number; x: number; y: number; target: unknown }

export const isStrayTap = (last: Tap | null, next: Tap): boolean => {
  if (!last || last.target === next.target) return false;
  const gap = next.at - last.at;
  return gap > ONE_TAP_MS && gap < DOUBLE_TAP_MS && Math.hypot(next.x - last.x, next.y - last.y) <= SAME_SPOT_PX;
};

/** Gắn một lần cho cả app; hàm trả về dùng để gỡ. */
export const watchDoubleTaps = (): (() => void) => {
  let last: Tap | null = null;
  const onClick = (event: MouseEvent) => {
    // `detail` bằng 0: bấm bằng bàn phím, trình đọc màn hình hoặc do mã gọi, không phải ngón tay.
    if (!event.isTrusted || event.detail === 0) return;
    const pressed = event.target instanceof Element ? event.target.closest(PRESSABLE) : null;
    // Nhãn và ô bên trong nhãn là một: bật tắt liền tay cùng một ô thì lần nào cũng ăn.
    const target = pressed?.closest("label") ?? pressed;
    const tap: Tap = { at: event.timeStamp, x: event.clientX, y: event.clientY, target };
    if (isStrayTap(last, tap)) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    last = target ? tap : null;
  };
  document.addEventListener("click", onClick, true);
  return () => document.removeEventListener("click", onClick, true);
};
