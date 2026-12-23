import { useCallback } from "react";
import { useSnackbar } from "zmp-ui";

/**
 * Các thanh bám đáy màn hình: thanh tab, giỏ thu nhỏ, thanh "Tiếp tục" của giỏ, thanh mua của trang chi tiết.
 * Thông báo phải nằm ngay phía trên thanh cao nhất đang hiện, không đè lên nút nào.
 */
export const BOTTOM_BAR_SELECTOR = ".hn-bottom-navigation, .mini-cart, .order-sticky-bar, .detail-template__conversion:not(.is-tucked)";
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

/** `useSnackbar` của zmp-ui, thêm bước đặt chỗ cho thông báo trước khi hiện. */
export const useAppSnackbar = (): ReturnType<typeof useSnackbar> => {
  const snackbar = useSnackbar();
  const { openSnackbar } = snackbar;
  const open = useCallback<typeof openSnackbar>((options) => {
    updateToastClearance();
    return openSnackbar(options);
  }, [openSnackbar]);
  return { ...snackbar, openSnackbar: open };
};
