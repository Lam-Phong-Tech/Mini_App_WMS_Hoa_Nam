import { useCallback, useState } from "react";

import { getNavKey } from "./nav";

/**
 * Chỗ khách đang vuốt tới trong một hàng ngang. Rời màn rồi bấm Quay lại thì hàng vẫn ở đúng chỗ đó, giống vị trí
 * cuộn dọc. Khóa có `location.key` nên mở mới cùng màn thì hàng bắt đầu lại từ đầu.
 */
const places = new Map<string, number>();
const MAX_PLACES = 80;

export const rememberPlace = (key: string, place: number): void => {
  places.delete(key);
  places.set(key, place);
  if (places.size > MAX_PLACES) places.delete(places.keys().next().value as string);
};
export const recallPlace = (key: string): number | undefined => places.get(key);

/** Khóa của một hàng trong lượt mở màn hiện tại, chốt lúc hàng được vẽ lần đầu. */
export const usePlaceKey = (name: string): string => {
  const [visit] = useState(getNavKey);
  return `${visit}|${name}`;
};

/** Gắn vào `ref` của một hàng cuộn ngang bằng trình duyệt. */
export const useRailMemory = (name: string) => {
  const key = usePlaceKey(name);
  return useCallback((rail: HTMLElement | null) => {
    if (!rail) return;
    const left = recallPlace(key);
    if (left) rail.scrollLeft = left;
    // Hàng của trang đang rời đi bị ẩn thì `scrollLeft` đọc ra 0, không được ghi đè.
    rail.addEventListener("scroll", () => { if (rail.offsetParent !== null) rememberPlace(key, rail.scrollLeft); }, { passive: true });
  }, [key]);
};
