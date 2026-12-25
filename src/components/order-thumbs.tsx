import { useEffect, useState } from "react";

import type { OrderHistoryLine } from "@/order/order-history";
import { useAppContext } from "@/state/app-context";
import { isApiSuccess, MediaDto } from "@/types/public-api";

type Thumb = { media: MediaDto | null; name: string };
const cache = new Map<string, Thumb>();

/**
 * Ảnh sản phẩm của một đơn đã đặt. Lịch sử đơn chỉ lưu mã sản phẩm nên ảnh được
 * đọc lại từ catalogue công khai; sản phẩm đã ngừng bán thì bỏ qua ô ảnh.
 */
export const useOrderThumbs = (lines: OrderHistoryLine[] | null | undefined, limit = 3): Map<string, Thumb> => {
  const { api } = useAppContext();
  const slugs = Array.from(new Set((lines ?? []).map((line) => line.slug))).slice(0, limit);
  const key = slugs.join("|");
  const [, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    const missing = key.split("|").filter((slug) => slug && !cache.has(slug));
    if (!missing.length) return undefined;
    void Promise.all(missing.map((slug) => api.getProduct(slug).then((response) => {
      if (isApiSuccess(response)) cache.set(slug, { media: response.data.cover_media ?? null, name: response.data.name });
    }, () => undefined))).then(() => { if (active) setRevision((value) => value + 1); });
    return () => { active = false; };
  }, [api, key]);
  return new Map((lines ?? []).flatMap((line) => { const thumb = cache.get(line.slug); return thumb ? [[line.sku_id, thumb] as const] : []; }));
};

