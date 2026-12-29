import { useEffect, useState } from "react";

import type { OrderHistoryLine } from "@/order/order-history";
import { lookupProducts, mapInBatches } from "@/services/product-lookup";
import { useAppContext } from "@/state/app-context";
import { isApiSuccess, MediaDto } from "@/types/public-api";

type Thumb = { media: MediaDto | null; name: string };
/** Theo mã hàng đã đặt (`sku_id`). */
const cache = new Map<string, Thumb>();

/**
 * Ảnh sản phẩm của một đơn đã đặt. Lịch sử đơn chỉ lưu mã sản phẩm nên ảnh được
 * đọc lại từ catalogue công khai; sản phẩm đã ngừng bán thì bỏ qua ô ảnh.
 * Hỏi một lượt theo id trước; mã nào không có (phiên bản nằm trong sản phẩm khác) mới đọc trang chi tiết.
 */
export const useOrderThumbs = (lines: OrderHistoryLine[] | null | undefined, limit = 3): Map<string, Thumb> => {
  const { api } = useAppContext();
  const wanted = (lines ?? []).filter((line, index, all) => all.findIndex((item) => item.slug === line.slug) === index).slice(0, limit).map((line) => line.slug);
  const shown = (lines ?? []).filter((line) => wanted.includes(line.slug));
  const key = shown.map((line) => line.sku_id).join("|");
  const [, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    const missing = shown.filter((line) => !cache.has(line.sku_id));
    if (!missing.length) return undefined;
    const redraw = () => { if (active) setRevision((value) => value + 1); };
    const remember = (id: string, product: { cover_media?: MediaDto | null; name: string }) => cache.set(id, { media: product.cover_media ?? null, name: product.name });
    void (async () => {
      const found = await lookupProducts(api, Array.from(new Set(missing.map((line) => line.sku_id)))).catch(() => null);
      missing.forEach((line) => {
        const card = found?.items.find((item) => item.product_id.toLowerCase() === line.sku_id.toLowerCase());
        if (card) remember(line.sku_id, card);
      });
      redraw();
      const rest = missing.filter((line) => !cache.has(line.sku_id));
      await mapInBatches(Array.from(new Set(rest.map((line) => line.slug))), (slug) => api.getProduct(slug).then((response) => {
        if (isApiSuccess(response)) rest.filter((line) => line.slug === slug).forEach((line) => remember(line.sku_id, response.data));
      }, () => undefined));
      if (rest.length) redraw();
    })();
    return () => { active = false; };
  }, [api, key]);
  return new Map((lines ?? []).flatMap((line) => { const thumb = cache.get(line.sku_id); return thumb ? [[line.sku_id, thumb] as const] : []; }));
};

