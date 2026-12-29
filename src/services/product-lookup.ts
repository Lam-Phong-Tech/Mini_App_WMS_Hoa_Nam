import type { PublicApiAdapter } from "@/services/public-api";
import { isApiSuccess, ProductIdLookupDto } from "@/types/public-api";

/** Máy chủ nhận nhiều nhất chừng này mã trong một lượt tra theo id. */
export const LOOKUP_BATCH = 50;

/**
 * Tra theo id cho danh sách dài hơn một lượt. Một lượt hỏng thì trả `null` như khi chỉ có một lượt: có nửa câu trả lời
 * mà vẫn dùng thì một mã chưa hỏi được dễ bị báo nhầm là ngừng bán.
 */
export const lookupProducts = async (api: Pick<PublicApiAdapter, "getProductsByIds">, ids: string[]): Promise<ProductIdLookupDto | null> => {
  const batches = Array.from({ length: Math.ceil(ids.length / LOOKUP_BATCH) }, (_, index) => ids.slice(index * LOOKUP_BATCH, (index + 1) * LOOKUP_BATCH));
  const responses = await Promise.all(batches.map((batch) => api.getProductsByIds(batch)));
  const found = responses.filter(isApiSuccess);
  return found.length && found.length === responses.length
    ? { items: found.flatMap((response) => response.data.items), missing_ids: found.flatMap((response) => response.data.missing_ids) }
    : null;
};

/** Chạy lần lượt từng nhóm nhỏ: đơn 50 sản phẩm không dội 50 lượt đọc chi tiết vào máy chủ cùng một lúc. */
export const mapInBatches = async <Item, Result>(items: Item[], run: (item: Item) => Promise<Result>, size = 10): Promise<Result[]> => {
  const results: Result[] = [];
  for (let index = 0; index < items.length; index += size) results.push(...await Promise.all(items.slice(index, index + size).map(run)));
  return results;
};
