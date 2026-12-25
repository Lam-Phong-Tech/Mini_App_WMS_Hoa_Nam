import { ReactNode, createContext, useCallback, useContext, useMemo, useState } from "react";

import { ComparisonItem, CompareToggleOutcome, toggleComparisonProduct } from "@/library/product-compare";
import { ProductCardDto } from "@/types/public-api";

interface CompareContextValue {
  items: ComparisonItem[];
  toggle: (product: ProductCardDto) => CompareToggleOutcome;
  clear: () => void;
  /** Hoàn tác "Xóa lựa chọn". */
  restore: (items: ComparisonItem[]) => void;
  /** Lời báo chờ hiện: khung app đọc một lần rồi xóa (xem `AppShell`). */
  notice: CompareNotice | null;
  dismissNotice: () => void;
}

export interface CompareNotice {
  message: string;
  canOpenComparison: boolean;
}

const CompareContext = createContext<CompareContextValue | null>(null);

/** Comparison choice is RAM only; it stores public product identity metadata, never PII. */
export const CompareProvider = ({ children }: { children: ReactNode }) => {
  const [items, setItems] = useState<ComparisonItem[]>([]);
  const [notice, setNotice] = useState<CompareNotice | null>(null);
  const toggle = useCallback((product: ProductCardDto): CompareToggleOutcome => {
    const result = toggleComparisonProduct(items, product);
    if (result.outcome === "added" || result.outcome === "removed") setItems(result.items);
    if (result.outcome === "added") {
      setNotice({ message: "Đã thêm sản phẩm vào danh sách so sánh.", canOpenComparison: true });
    }
    // Thông báo "đã thêm" có thể còn trên màn hình: thay bằng kết quả đúng.
    if (result.outcome === "removed") setNotice({ message: "Đã bỏ khỏi danh sách so sánh.", canOpenComparison: false });
    if (result.outcome === "limit") {
      setNotice({ message: "Bạn có thể so sánh tối đa 3 sản phẩm. Hãy bỏ một sản phẩm để chọn thêm.", canOpenComparison: true });
    }
    if (result.outcome === "category") {
      setNotice({
        message: "Hãy chọn các sản phẩm cùng danh mục để so sánh. Bạn có thể xóa lựa chọn hiện tại để đổi danh mục.",
        canOpenComparison: true,
      });
    }
    return result.outcome;
  }, [items]);
  const clear = useCallback(() => {
    setItems([]);
    setNotice(null);
  }, []);
  const restore = useCallback((previous: ComparisonItem[]) => setItems((current) => current.length ? current : previous), []);
  const dismissNotice = useCallback(() => setNotice(null), []);
  const value = useMemo(
    () => ({ items, toggle, clear, restore, notice, dismissNotice }),
    [clear, dismissNotice, items, notice, restore, toggle],
  );
  return <CompareContext.Provider value={value}>{children}</CompareContext.Provider>;
};

export const useCompare = () => {
  const context = useContext(CompareContext);
  if (!context) throw new Error("useCompare must be rendered inside CompareProvider");
  return context;
};
