import { RefObject, useEffect, useRef } from "react";

const BUY_BAR = ".detail-template__conversion, .order-sticky-bar, .action-bar";

/**
 * Đo khoảng thanh tab chiếm ở đáy màn hình và ghi vào `--hn-tabbar-h` của trang, để thanh
 * "Đặt hàng" và thanh mua của trang chi tiết đứng ngay trên thanh tab. Phải đo vì thanh tab
 * cao theo cỡ chữ của máy, vạch vuốt của iPhone và là thanh nổi trên máy tính bảng.
 */
export const useTabBarHeight = (shown: boolean): RefObject<HTMLElement> => {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const nav = ref.current;
    const page = nav?.closest<HTMLElement>(".hn-page");
    if (!shown || !nav || !page) return undefined;
    // Thanh mua cũng cao theo cỡ chữ: đo để cuối trang chừa đúng chỗ.
    const measure = () => {
      const buyBar = page.querySelector<HTMLElement>(BUY_BAR);
      page.style.setProperty("--hn-buybar-h", `${buyBar?.offsetHeight ?? 0}px`);
      const bottom = parseFloat(getComputedStyle(nav).bottom) || 0;
      page.style.setProperty("--hn-tabbar-h", `${nav.offsetHeight ? Math.round(nav.offsetHeight + bottom) : 0}px`);
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(nav, { box: "border-box" });
    // Thanh mua hiện sau khi tải xong sản phẩm.
    const content = page.querySelector(".hn-content");
    if (content) observer?.observe(content);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
      page.style.removeProperty("--hn-tabbar-h");
      page.style.removeProperty("--hn-buybar-h");
    };
  }, [shown]);
  return ref;
};
