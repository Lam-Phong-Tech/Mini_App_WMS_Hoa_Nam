import { useEffect, useState } from "react";

import { getKeySpecs } from "@/catalogue/key-specs";
import { useAppContext } from "@/state/app-context";
import { isApiSuccess } from "@/types/public-api";

type KeySpecs = ReturnType<typeof getKeySpecs>;

/** Đọc trước máy kế tiếp sau chừng này: xong lượt gọi lúc mở app, và kịp trước khi khách vuốt sang. */
const PREFETCH_DELAY_MS = 700;
/** Máy chủ chậm thì banner vẫn hiện sau chừng này, không để cả màn đầu chờ hai dòng thông số. */
const READY_DEADLINE_MS = 1500;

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
 * `near`: chỉ khi đó mới gọi mạng (thông số đã đọc rồi thì luôn có ngay từ lượt vẽ đầu); `eager` cho máy đang xem, máy kề bên đọc trễ hơn một nhịp để không tranh mạng lúc mở app.
 * `null`: chưa đọc xong (nơi gọi vẽ chỗ chờ); mảng rỗng: máy này không có thông số để nêu.
 */
export const useKeySpecs = (slug: string, near: boolean, eager: boolean): KeySpecs | null => {
  const { api } = useAppContext();
  const [specs, setSpecs] = useState<KeySpecs | null>(() => settled.get(api)?.get(slug) ?? null);
  useEffect(() => {
    if (!near) return undefined;
    let mounted = true;
    const timer = window.setTimeout(() => {
      void readKeySpecs(api, slug).then((value) => { if (mounted) setSpecs(value); }, () => { if (mounted) setSpecs([]); });
    }, eager ? 0 : PREFETCH_DELAY_MS);
    return () => { mounted = false; window.clearTimeout(timer); };
  }, [api, slug, near, eager]);
  return specs;
};

/** Thông số của mọi banner đã đọc xong (hoặc đã chờ đủ lâu): vuốt sang banner nào cũng đủ ngay, không hiện vạch chờ. Đúng một lần rồi thì giữ, làm mới trang không quay lại khung chờ. */
export const useKeySpecsReady = (slugs: string[]): boolean => {
  const { api } = useAppContext();
  const [ready, setReady] = useState(() => slugs.length > 0 && slugs.every((slug) => settled.get(api)?.has(slug)));
  const wanted = slugs.join("|");
  useEffect(() => {
    if (!wanted || ready) return undefined;
    const done = () => setReady(true);
    const timer = window.setTimeout(done, READY_DEADLINE_MS);
    let mounted = true;
    void Promise.all(wanted.split("|").map((slug) => readKeySpecs(api, slug).catch(() => null))).then(() => { if (mounted) done(); });
    return () => { mounted = false; window.clearTimeout(timer); };
  }, [api, ready, wanted]);
  return ready;
};
