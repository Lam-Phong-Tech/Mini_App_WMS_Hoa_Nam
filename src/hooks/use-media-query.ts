import { useCallback, useSyncExternalStore } from "react";

/** Đổi theo bề rộng màn (xoay máy tính bảng). Chỉ dùng khi hai bố cục là hai cấu trúc khác nhau; khác mỗi kích thước thì để CSS lo. */
export const useMediaQuery = (query: string): boolean => {
  const subscribe = useCallback((onChange: () => void) => {
    const list = window.matchMedia(query);
    list.addEventListener?.("change", onChange);
    return () => list.removeEventListener?.("change", onChange);
  }, [query]);
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
};
