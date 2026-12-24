import { useEffect, useRef, useState } from "react";

import { getKeySpecs } from "@/catalogue/key-specs";
import { useAppContext } from "@/state/app-context";
import { isApiSuccess } from "@/types/public-api";

type KeySpecs = ReturnType<typeof getKeySpecs>;

/** Đọc trước máy kế tiếp sau chừng này, để lúc mở app chỉ gọi thêm đúng một lần. */
const PREFETCH_DELAY_MS = 2000;

/** Banner và các carousel thường hiện cùng một máy: đọc một lần, dùng chung cho cả lần mở app. */
const shared = new WeakMap<object, Map<string, Promise<KeySpecs>>>();
const readKeySpecs = (api: ReturnType<typeof useAppContext>["api"], slug: string): Promise<KeySpecs> => {
  const known = shared.get(api) ?? new Map<string, Promise<KeySpecs>>();
  shared.set(api, known);
  const found = known.get(slug);
  if (found) return found;
  const reading = api.getProduct(slug).then((response) => {
    if (isApiSuccess(response)) return getKeySpecs(response.data.spec_groups);
    known.delete(slug);
    return [];
  });
  known.set(slug, reading);
  reading.catch(() => { known.delete(slug); });
  return reading;
};

/**
 * Thông số nổi bật của máy đang hiện trên banner. Danh sách sản phẩm không kèm thông số nên đọc
 * từ API chi tiết; máy nào không có thông số ngắn gọn thì banner hiện tên máy như cũ.
 */
export const useKeySpecs = (slug: string | undefined, nextSlug: string | undefined): KeySpecs => {
  const { api } = useAppContext();
  const [specs, setSpecs] = useState<Record<string, KeySpecs>>({});
  const requested = useRef(new Set<string>());
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    const load = (target: string | undefined) => {
      if (!target || requested.current.has(target)) return;
      requested.current.add(target);
      void readKeySpecs(api, target).then((value) => {
        if (mounted.current) setSpecs((current) => ({ ...current, [target]: value }));
      }, () => { requested.current.delete(target); });
    };
    load(slug);
    const timer = window.setTimeout(() => load(nextSlug), PREFETCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [api, slug, nextSlug]);
  return specs[slug ?? ""] ?? [];
};
