import { useEffect, useRef, useState } from "react";

import { getKeySpecs } from "@/catalogue/key-specs";
import { useAppContext } from "@/state/app-context";
import { isApiSuccess } from "@/types/public-api";

type KeySpecs = ReturnType<typeof getKeySpecs>;

/** Đọc trước máy kế tiếp sau chừng này, để lúc mở app chỉ gọi thêm đúng một lần. */
const PREFETCH_DELAY_MS = 2000;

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
      void api.getProduct(target).then((response) => {
        if (mounted.current && isApiSuccess(response)) setSpecs((current) => ({ ...current, [target]: getKeySpecs(response.data.spec_groups) }));
      }, () => { requested.current.delete(target); });
    };
    load(slug);
    const timer = window.setTimeout(() => load(nextSlug), PREFETCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [api, slug, nextSlug]);
  return specs[slug ?? ""] ?? [];
};
