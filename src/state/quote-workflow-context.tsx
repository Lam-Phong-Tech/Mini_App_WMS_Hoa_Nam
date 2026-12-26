import { ReactNode, createContext, useCallback, useContext, useMemo, useState } from "react";

import { QuoteRequestItemInput } from "@/types/public-api";
import { createQuoteIdempotencyKeyTracker, getQuoteLimits } from "@/services/quote-service";
import { useAppContext } from "@/state/app-context";

export interface QuoteRamDraft {
  full_name: string;
  phone: string;
  note: string;
  consent: boolean;
}

export interface QuoteReceipt {
  request_id: string;
  status: "RECEIVED";
  items: QuoteRequestItemInput[];
  products: Array<{ product_id: string; name: string; model: string | null; variant_name?: string }>;
  /** Giờ gửi (ISO) và loại yêu cầu, để khách nhận ra yêu cầu nào là yêu cầu nào. */
  sent_at?: string;
  kind?: "preorder" | "bulk" | "order" | "advice";
}

/** Public product display data retained only while the Mini App remains open.
 * It lets a consultation draft stay readable if the optional ID revalidation
 * request is briefly unavailable after the customer comes from Compare. */
export interface QuoteProductSnapshot {
  product_id: string;
  name: string;
  model: string | null;
  /** Chosen through "Đặt trước": the request is tagged so staff can tell. */
  preorder?: boolean;
  /** Phiên bản khách đã chọn (máy có nhiều phiên bản) cùng giá và đơn vị của chính phiên bản đó. */
  variant_name?: string;
  price?: number | null;
  unit?: string;
}

interface QuoteWorkflowContextValue {
  selectedItems: QuoteRequestItemInput[];
  selectedProductSnapshots: QuoteProductSnapshot[];
  draft: QuoteRamDraft;
  receipts: QuoteReceipt[];
  maxItems: number;
  maxQuantity: number | null;
  setSelectedItems: (items: QuoteRequestItemInput[]) => void;
  addSelectedItem: (item: QuoteRequestItemInput) => boolean;
  removeSelectedItem: (productId: string) => void;
  rememberSelectedProducts: (products: QuoteProductSnapshot[]) => void;
  setDraft: (draft: QuoteRamDraft) => void;
  addReceipt: (receipt: QuoteReceipt) => void;
  removeReceipt: (requestId: string) => void;
  /** Khóa chống trùng sống suốt lần mở app: thoát form rồi vào gửi lại cùng nội dung vẫn là một yêu cầu. */
  idempotencyKeys: ReturnType<typeof createQuoteIdempotencyKeyTracker>;
}

const EMPTY_DRAFT: QuoteRamDraft = { full_name: "", phone: "", note: "", consent: false };
const normalizeItem = (item: QuoteRequestItemInput): QuoteRequestItemInput | null => {
  const productId = item.product_id.trim();
  if (!productId) return null;
  return { product_id: productId, variant_id: item.variant_id?.trim() || null, quantity: item.quantity ?? null };
};

const normalizeItems = (items: QuoteRequestItemInput[], maxItems: number) => {
  const seen = new Set<string>();
  const normalized: QuoteRequestItemInput[] = [];
  items.forEach((item) => {
    const value = normalizeItem(item);
    if (!value || seen.has(value.product_id) || normalized.length >= maxItems) return;
    seen.add(value.product_id);
    normalized.push(value);
  });
  return normalized;
};

const normalizeSnapshot = (snapshot: QuoteProductSnapshot): QuoteProductSnapshot | null => {
  const productId = snapshot.product_id.trim();
  const name = snapshot.name.trim();
  if (!productId || !name) return null;
  const model = snapshot.model?.trim() || null;
  const variantName = snapshot.variant_name?.trim();
  return {
    product_id: productId, name, model, ...(snapshot.preorder ? { preorder: true } : {}),
    ...(variantName ? { variant_name: variantName, price: snapshot.price ?? null, unit: snapshot.unit } : {}),
  };
};

const QuoteWorkflowContext = createContext<QuoteWorkflowContextValue | null>(null);

/** PII draft and receipt live only in React RAM for the current app-open session. */
export const QuoteWorkflowProvider = ({ children }: { children: ReactNode }) => {
  const { config } = useAppContext();
  const { maxItems, maxQuantity } = getQuoteLimits(config);
  const [selectedItems, setSelectedItemsState] = useState<QuoteRequestItemInput[]>([]);
  const [selectedProductSnapshots, setSelectedProductSnapshots] = useState<QuoteProductSnapshot[]>([]);
  const [draft, setDraft] = useState<QuoteRamDraft>(EMPTY_DRAFT);
  const [receipts, setReceipts] = useState<QuoteReceipt[]>([]);
  const [idempotencyKeys] = useState(() => createQuoteIdempotencyKeyTracker());

  const setSelectedItems = useCallback((items: QuoteRequestItemInput[]) => {
    const normalized = normalizeItems(items, maxItems);
    const selectedIds = new Set(normalized.map((item) => item.product_id));
    setSelectedItemsState(normalized);
    setSelectedProductSnapshots((current) => current.filter((product) => selectedIds.has(product.product_id)));
  }, [maxItems]);
  const addSelectedItem = useCallback((item: QuoteRequestItemInput) => {
    const value = normalizeItem(item);
    if (!value) return false;
    let added = false;
    setSelectedItemsState((current) => {
      if (current.some((entry) => entry.product_id === value.product_id) || current.length >= maxItems) return current;
      added = true;
      return [...current, value];
    });
    return added;
  }, [maxItems]);
  const removeSelectedItem = useCallback((productId: string) => {
    setSelectedItemsState((current) => current.filter((item) => item.product_id !== productId));
    setSelectedProductSnapshots((current) => current.filter((product) => product.product_id !== productId));
  }, []);
  const rememberSelectedProducts = useCallback((products: QuoteProductSnapshot[]) => {
    setSelectedProductSnapshots((current) => {
      const snapshots = new Map(current.map((product) => [product.product_id, product]));
      products.forEach((product) => {
        const normalized = normalizeSnapshot(product);
        if (normalized) snapshots.set(normalized.product_id, normalized);
      });
      return Array.from(snapshots.values());
    });
  }, []);
  const addReceipt = useCallback((receipt: QuoteReceipt) => setReceipts((current) => current.some((item) => item.request_id === receipt.request_id) ? current
    // Mới nhất trước, nên "Hoàn tác" đưa yêu cầu về đúng chỗ cũ.
    : [receipt, ...current].sort((first, second) => (second.sent_at ?? "").localeCompare(first.sent_at ?? ""))), []);
  const removeReceipt = useCallback((requestId: string) => setReceipts((current) => current.filter((item) => item.request_id !== requestId)), []);

  const value = useMemo<QuoteWorkflowContextValue>(() => ({
    selectedItems,
    selectedProductSnapshots,
    draft,
    receipts,
    maxItems,
    maxQuantity,
    setSelectedItems,
    addSelectedItem,
    removeSelectedItem,
    rememberSelectedProducts,
    setDraft,
    addReceipt,
    removeReceipt,
    idempotencyKeys,
  }), [addReceipt, addSelectedItem, draft, idempotencyKeys, maxItems, maxQuantity, receipts, rememberSelectedProducts, removeReceipt, removeSelectedItem, selectedItems, selectedProductSnapshots, setSelectedItems]);

  return <QuoteWorkflowContext.Provider value={value}>{children}</QuoteWorkflowContext.Provider>;
};

export const useQuoteWorkflow = () => {
  const context = useContext(QuoteWorkflowContext);
  if (!context) throw new Error("useQuoteWorkflow must be rendered inside QuoteWorkflowProvider");
  return context;
};

/** Như useQuoteWorkflow nhưng trả `null` khi không có provider (thẻ sản phẩm dùng lại ở nhiều nơi). */
export const useOptionalQuoteWorkflow = () => useContext(QuoteWorkflowContext);
