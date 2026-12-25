import { useEffect, useState } from "react";

import { getKeySpecs } from "@/catalogue/key-specs";
import { useAppContext } from "@/state/app-context";
import { isApiSuccess } from "@/types/public-api";

type KeySpecs = ReturnType<typeof getKeySpecs>;

/** Đọc trước máy kế tiếp sau chừng này, để lúc mở app chỉ gọi thêm đúng một lần. */
const PREFETCH_DELAY_MS = 2000;

/** Banner và các carousel thường hiện cùng một máy: đọc một lần, dùng chung cho cả lần mở app. */
const shared = new WeakMap<object, Map<string, Promise<KeySpecs>>>();
/** Thông số đã đọc xong: mở lại màn thì có ngay từ lượt vẽ đầu, banner không nở thêm sau đó. */
const settled = new WeakMap<object, Map<string, KeySpecs>>();
const readKeySpecs = (api: ReturnType<typeof useAppContext>["api"], slug: string): Promise<KeySpecs> => {
  const known = shared.get(api) ?? new Map<string, Promise<KeySpecs>>();
  shared.set(api, known);
  const found = known.get(slug);
  if (found) return found;
  const reading = api.getProduct(slug).then((response) => {
    if (isApiSuccess(response)) {
      const specs = getKeySpecs(response.data.spec_groups);
      settled.set(api, (settled.get(api) ?? new Map<string, KeySpecs>()).set(slug, specs));
      return specs;
    }
    known.delete(slug);
    return [];
  });
  known.set(slug, reading);
  reading.catch(() => { known.delete(slug); });
  return reading;
};

/**
 * Thông số nổi bật của một máy trên banner. Danh sách sản phẩm không kèm thông số nên đọc từ API chi tiết;
 * `eager` cho máy đang xem, máy kề bên đọc trễ hơn một nhịp để không tranh mạng lúc mở app.
 */
export const useKeySpecs = (slug: string | undefined, eager: boolean): KeySpecs => {
  const { api } = useAppContext();
  const [specs, setSpecs] = useState<KeySpecs>(() => (slug && settled.get(api)?.get(slug)) || []);
  useEffect(() => {
    if (!slug) return undefined;
    let mounted = true;
    const timer = window.setTimeout(() => {
      void readKeySpecs(api, slug).then((value) => { if (mounted) setSpecs(value); }, () => undefined);
    }, eager ? 0 : PREFETCH_DELAY_MS);
    return () => { mounted = false; window.clearTimeout(timer); };
  }, [api, slug, eager]);
  return specs;
};
