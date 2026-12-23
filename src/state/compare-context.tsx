import { ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { updateToastClearance } from "@/hooks/use-app-snackbar";
import { ComparisonItem, CompareToggleOutcome, toggleComparisonProduct } from "@/library/product-compare";
import { ProductCardDto } from "@/types/public-api";

interface CompareContextValue {
  items: ComparisonItem[];
  toggle: (product: ProductCardDto) => CompareToggleOutcome;
  clear: () => void;
  notice: CompareNotice | null;
  dismissNotice: () => void;
}

export interface CompareNotice {
  message: string;
  canOpenComparison: boolean;
}

const CompareContext = createContext<CompareContextValue | null>(null);

/** Đủ lâu để đọc câu dài nhất (giới hạn 3 sản phẩm / khác danh mục) và bấm "Mở so sánh". */
const COMPARE_NOTICE_MS = 7000;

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
  const dismissNotice = useCallback(() => setNotice(null), []);
  // Thông báo tự tắt: trước đây nó nằm đè lên ảnh sản phẩm cho tới khi khách bấm đóng và
  // hiện lại ở mọi trang danh mục/chi tiết mở sau đó. Trạng thái "Đã chọn" trên nút vẫn còn.
  useEffect(() => {
    if (!notice) return undefined;
    // Thông báo nằm ngay trên thanh dính đang hiện (thanh tab hoặc thanh mua), không đè ảnh sản phẩm.
    updateToastClearance();
    const timer = window.setTimeout(() => setNotice(null), COMPARE_NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const value = useMemo(
    () => ({ items, toggle, clear, notice, dismissNotice }),
    [clear, dismissNotice, items, notice, toggle],
  );
  return <CompareContext.Provider value={value}>{children}</CompareContext.Provider>;
};

export const useCompare = () => {
  const context = useContext(CompareContext);
  if (!context) throw new Error("useCompare must be rendered inside CompareProvider");
  return context;
};
