import { useCallback, useEffect } from "react";
import { useSnackbar } from "zmp-ui";

/**
 * Các thanh bám đáy màn hình: thanh menu (kèm giỏ thu nhỏ), thanh đặt hàng của giỏ, thanh nút của So sánh / Chọn sản phẩm / Đặt trước, thanh mua của trang chi tiết, hàng nút của tấm đang mở.
 * Thông báo phải nằm ngay phía trên thanh cao nhất đang hiện, không đè lên nút nào.
 */
export const BOTTOM_BAR_SELECTOR = ".tab-bar, .order-sticky-bar, .action-bar, .detail-template__conversion:not(.is-tucked), .hn-sheet:not(.is-closing) .hn-sheet__foot";
export const TOAST_GAP_PX = 10;
export const TOAST_EDGE_PX = 16;

/** Khoảng cách từ đáy màn hình tới đáy thông báo, tính từ các thanh đang hiện. */
export const getToastBottom = (viewportHeight: number, barTops: readonly number[]): number => {
  const top = Math.min(viewportHeight, ...barTops);
  return top >= viewportHeight ? TOAST_EDGE_PX : Math.round(viewportHeight - top + TOAST_GAP_PX);
};

export const updateToastClearance = (): void => {
  if (typeof document === "undefined" || typeof window === "undefined") return;
  const viewport = window.innerHeight;
  const tops: number[] = [];
  document.querySelectorAll<HTMLElement>(BOTTOM_BAR_SELECTOR).forEach((bar) => {
    const style = window.getComputedStyle(bar);
    if (style.display === "none" || style.visibility === "hidden") return;
    const rect = bar.getBoundingClientRect();
    // Chỉ tính thanh đang thật sự bám đáy (thanh dính đã trôi lên giữa trang thì không tính).
    if (rect.height < 1 || rect.bottom < viewport - 96 || rect.top < viewport * 0.45) return;
    tops.push(rect.top);
  });
  document.documentElement.style.setProperty("--hn-toast-bottom", `${getToastBottom(viewport, tops)}px`);
};

/**
 * Đo lại khi thông báo đã hiện: chính thao tác vừa báo có thể làm thanh ở đáy xuất hiện hoặc biến mất
 * (thêm món đầu tiên thì hiện giỏ thu nhỏ, bỏ món cuối cùng thì mất thanh Đặt hàng).
 */
const REMEASURE_AT_MS = [60, 360];
/** Thông báo mở ngay trước hoặc sau lệnh chuyển trang là nói về trang mới, không phải trang vừa rời. */
const FOR_NEXT_PAGE_MS = 700;
let openedAt = -Infinity;

/** `useSnackbar` của zmp-ui, thêm bước đặt chỗ cho thông báo trước khi hiện. */
export const useAppSnackbar = (): ReturnType<typeof useSnackbar> => {
  const snackbar = useSnackbar();
  const { openSnackbar } = snackbar;
  const open = useCallback<typeof openSnackbar>((options) => {
    openedAt = Date.now();
    updateToastClearance();
    if (typeof window !== "undefined") REMEASURE_AT_MS.forEach((delay) => window.setTimeout(updateToastClearance, delay));
    return openSnackbar(options);
  }, [openSnackbar]);
  return { ...snackbar, openSnackbar: open };
};

/** Sang trang khác thì cất thông báo của trang trước ("Xem giỏ" không còn nghĩa khi đã ở trong giỏ). */
export const useSnackbarPerPage = (pathname: string): void => {
  const { closeSnackbar } = useSnackbar();
  useEffect(() => { if (Date.now() - openedAt > FOR_NEXT_PAGE_MS) closeSnackbar(); }, [closeSnackbar, pathname]);
};
