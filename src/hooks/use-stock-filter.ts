import { useCallback, useEffect, useMemo } from "react";

import type { AvailabilityFilterValue } from "@/catalogue/availability-presentation";
import { ProductResults } from "@/hooks/use-product-results";
import { ProductCardDto } from "@/types/public-api";

/** Vừa kín một khung màn: mỗi lần tải thêm phải ra ít nhất chừng này thẻ mới (nếu còn). */
const FILL_CARDS = 8;
/** Đã có vài thẻ thì chỉ tự đọc thêm trong chừng này món đầu; sau đó để khách bấm "Xem thêm". */
const FILL_WITHIN = 60;
const FILL_PAGES = 3;

/**
 * Lọc theo tình trạng hàng làm trong app vì máy chủ không có tham số này. Món cần tìm có thể nằm ở những trang sau,
 * nên phải tải tiếp cho tới khi khách thật sự thấy thẻ mới; không báo "0 sản phẩm" khi còn trang chưa đọc.
 */
export const useStockFilter = (results: ProductResults, products: ProductCardDto[], availability: AvailabilityFilterValue, enabled = true) => {
  const filtering = enabled && availability !== "ALL";
  const accept = useCallback((product: ProductCardDto) => availability === "ALL" || product.availability === availability, [availability]);
  const visible = useMemo(() => products.filter(accept), [accept, products]);
  const hasMore = enabled && (results.renderedCount < results.loadedCount || results.hasMore);
  const settled = results.kind === "success-data" || results.kind === "success-empty";
  const lacking = FILL_CARDS - visible.length;
  const needsFill = filtering && hasMore && settled && lacking > 0 && (!visible.length || results.loadedCount < FILL_WITHIN);
  const load = results.loadMore;
  useEffect(() => {
    if (needsFill) void load({ accept, atLeast: lacking, maxPages: FILL_PAGES });
  }, [accept, lacking, load, needsFill, results.loadedCount]);
  const loadMore = useCallback(() => load(filtering ? { accept, atLeast: FILL_CARDS } : undefined), [accept, filtering, load]);
  return {
    visible,
    hasMore,
    loadMore,
    /** Chưa thấy món nào nhưng còn trang để đọc. */
    scanning: filtering && hasMore && !visible.length && results.kind !== "load-more-error",
  };
};
