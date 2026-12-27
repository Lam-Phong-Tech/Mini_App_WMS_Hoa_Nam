import { useCallback, useEffect, useRef, useState } from "react";

import { PublicApiAdapter } from "@/services/public-api";
import { ApiFailure, ProductCardDto, ProductDetailDto, isApiSuccess } from "@/types/public-api";

interface DetailState {
  phase: "loading" | "ready" | "error";
  product: ProductDetailDto | null;
  failure: ApiFailure | null;
}

const initialState: DetailState = { phase: "loading", product: null, failure: null };

export const useProductDetail = (
  api: PublicApiAdapter,
  slug: string | undefined,
): DetailState & { reload: () => Promise<void> } => {
  const [state, setState] = useState<DetailState>(initialState);

  // Đổi nhanh qua mấy mã liền: chỉ nhận câu trả lời của mã mở sau cùng.
  const latest = useRef(0);

  const load = useCallback(async () => {
    const turn = ++latest.current;
    if (!slug) {
      setState({ phase: "error", product: null, failure: { success: false, message: "", data: null, meta: {}, error_code: "PRODUCT_NOT_FOUND", errors: null } });
      return;
    }
    setState(initialState);
    const response = await api.getProduct(slug);
    if (turn !== latest.current) return;
    if (isApiSuccess(response)) setState({ phase: "ready", product: response.data, failure: null });
    // Máy chủ báo "không có sản phẩm" hay báo chung "không có tài nguyên": với trang sản phẩm đều là đã ngừng bán.
    else setState({ phase: "error", product: null, failure: response.error_code === "RESOURCE_NOT_FOUND" ? { ...response, error_code: "PRODUCT_NOT_FOUND" } : response });
  }, [api, slug]);

  useEffect(() => {
    void load();
  }, [load]);

  return { ...state, reload: load };
};

interface RelatedState {
  phase: "loading" | "ready" | "error";
  products: ProductCardDto[];
  failure: ApiFailure | null;
}

export const useRelatedProducts = (
  api: PublicApiAdapter,
  slug: string | undefined,
  /** Máy chủ trả tới 20 sản phẩm: hàng ngang chỉ cần vài thẻ, nhiều hơn thì hàng chấm tràn khỏi màn. */
  limit?: number,
): RelatedState => {
  const [state, setState] = useState<RelatedState>({ phase: "loading", products: [], failure: null });

  useEffect(() => {
    let active = true;
    if (!slug) {
      setState({ phase: "ready", products: [], failure: null });
      return () => { active = false; };
    }
    setState({ phase: "loading", products: [], failure: null });
    void api.getRelatedProducts(slug, undefined, limit).then((response) => {
      if (!active) return;
      if (isApiSuccess(response)) setState({ phase: "ready", products: limit ? response.data.slice(0, limit) : response.data, failure: null });
      else setState({ phase: "error", products: [], failure: response });
    });
    return () => { active = false; };
  }, [api, limit, slug]);

  return state;
};
