import { MutableRefObject, startTransition, useEffect, useState } from "react";

import { ProductGrid } from "@/components/catalogue/product-grid";
import { ProductCardDto } from "@/types/public-api";

/** Lượt đầu một hàng trên điện thoại, sau đó mỗi khung hình thêm chừng này thẻ (chẵn hàng ở cả 2 và 4 cột). */
export const FIRST_CARDS = 2;
export const CARDS_PER_STEP = 4;

/**
 * Lưới nằm dưới màn hình lúc mở trang: lượt đầu chỉ dựng một hàng, các khung hình sau dựng dần cho đủ.
 * Dựng cả lưới cùng lúc với banner và các hàng thẻ thì riêng lưới chiếm nửa thời gian dàn trang, đổi tab bị khựng;
 * dồn phần còn lại vào một lần thì lại khựng ở lần đó.
 * `wholeRef`: đang là `true` thì dựng đủ ngay; dựng đủ xong thì tự ghi `true`.
 */
export const GrowingProductGrid = ({ products, returnPath, label, wholeRef }: {
  products: ProductCardDto[]; returnPath: string; label: string; wholeRef: MutableRefObject<boolean>;
}) => {
  const [limit, setLimit] = useState(wholeRef.current ? Infinity : FIRST_CARDS);
  const whole = limit >= products.length;
  useEffect(() => {
    if (whole) { wholeRef.current = true; setLimit(Infinity); return undefined; }
    let timer = 0;
    const frame = window.requestAnimationFrame(() => {
      timer = window.setTimeout(() => startTransition(() => setLimit((current) => (current === FIRST_CARDS ? CARDS_PER_STEP : current) + CARDS_PER_STEP)), 0);
    });
    return () => { window.cancelAnimationFrame(frame); window.clearTimeout(timer); };
  }, [limit, whole, wholeRef]);
  const shown = whole ? products : products.slice(0, limit);
  return <ProductGrid products={shown} returnPath={returnPath} label={label} loadedCount={shown.length} />;
};
