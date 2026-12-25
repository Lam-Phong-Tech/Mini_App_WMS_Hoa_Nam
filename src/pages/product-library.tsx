import { useEffect, useMemo, useRef, useState } from "react";
import { useBack, useNavigate } from "@/motion/nav";

import { CatalogueSkeleton } from "@/components/catalogue/catalogue-feedback";
import { ProductGrid } from "@/components/catalogue/product-grid";
import { AppShell } from "@/components/app-shell";
import { BottomSheet, useLingering } from "@/components/bottom-sheet";
import { SystemStatePanel } from "@/components/system-state-panel";
import { UiIcon } from "@/components/ui-icon";
import { useAppSnackbar } from "@/hooks/use-app-snackbar";
import { useBulkOrder } from "@/hooks/use-bulk-order";
import { useLibraryProducts } from "@/hooks/use-library-products";
import { getFoundationRoute } from "@/routes";
import { useAppContext } from "@/state/app-context";
import { useProductLibrary } from "@/state/product-library-context";
import { useQuoteWorkflow } from "@/state/quote-workflow-context";
import { createProductSelectionSnapshot } from "@/catalogue/product-identity";
import { getSystemStateForFailure } from "@/state/system-state";

export type ProductLibraryPageKind = "recent" | "saved";

const copy: Record<ProductLibraryPageKind, { title: string; path: string }> = {
  recent: { title: "Sản phẩm đã xem", path: "/recent" },
  saved: { title: "Sản phẩm đã lưu", path: "/saved" },
};

const ProductLibraryPage = ({ kind }: { kind: ProductLibraryPageKind }) => {
  const navigate = useNavigate();
  const goBack = useBack("/home");
  const { api, catalogueGeneration } = useAppContext();
  const { recentIds, savedIds, storageAvailable, clearRecent, reconcileMissing, restoreSaved } = useProductLibrary();
  const { openSnackbar } = useAppSnackbar();
  const { setSelectedItems, rememberSelectedProducts } = useQuoteWorkflow();
  const ids = kind === "recent" ? recentIds : savedIds;
  const stored = useLibraryProducts(api, ids, reconcileMissing, catalogueGeneration);
  // Bỏ tim là món đó rời danh sách ngay, không đợi máy chủ trả lời (và cả khi đang mất mạng).
  const library = useMemo(() => ({ ...stored, products: stored.products.filter((product) => ids.includes(product.product_id.toLowerCase())) }), [ids, stored]);
  const route = getFoundationRoute(kind === "recent" ? "recent" : "saved");
  const pageCopy = copy[kind];
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [confirmShown, confirmClosing] = useLingering(clearConfirmOpen || null);
  const bulkOrder = useBulkOrder(library.products);
  // Bỏ tim ở chính trang này là thẻ biến mất ngay: cho lấy lại như khi bỏ hàng khỏi giỏ.
  const lastSaved = useRef(savedIds);
  const shownIds = useRef<string[]>([]);
  useEffect(() => {
    const previous = lastSaved.current;
    const removed = previous.filter((id) => !savedIds.includes(id));
    lastSaved.current = savedIds;
    if (kind !== "saved" || removed.length !== 1 || !shownIds.current.includes(removed[0])) return;
    openSnackbar({ text: "Đã bỏ lưu sản phẩm", type: "default", icon: false, duration: 5000, action: { text: "Hoàn tác", close: true, onClick: () => restoreSaved(removed[0], previous.indexOf(removed[0])) } });
  }, [kind, openSnackbar, restoreSaved, savedIds]);
  useEffect(() => { shownIds.current = stored.products.map((product) => product.product_id.toLowerCase()); }, [stored.products]);
  const isReadyEmpty = !library.failure && library.phase === "ready" && !library.products.length;

  const clearRecentHistory = () => {
    clearRecent();
    setClearConfirmOpen(false);
  };
  const requestSavedProducts = () => {
    setSelectedItems(library.products.map((product) => ({ product_id: product.product_id, variant_id: null, quantity: null })));
    rememberSelectedProducts(library.products.map(createProductSelectionSnapshot));
    navigate("/selection", { animate: false });
  };

  return (
    <AppShell route={route} title={pageCopy.title} onBack={goBack}>
      {library.products.length ? <div className="library-head">
        <output>{library.products.length} sản phẩm</output>
        {kind === "recent"
          ? <button type="button" className="stage-link" onClick={() => setClearConfirmOpen(true)}>Xóa lịch sử xem</button>
          : <button type="button" className="stage-link" onClick={bulkOrder?.run ?? requestSavedProducts}>{bulkOrder?.label ?? "Gửi yêu cầu cho danh sách"}</button>}
      </div> : null}
      {library.phase === "loading" && !library.products.length ? <CatalogueSkeleton /> : null}
      {library.failure ? <SystemStatePanel state={getSystemStateForFailure(library.failure)} onRetry={library.reload} /> : null}
      {isReadyEmpty ? <section className="hn-empty" aria-labelledby="library-empty-title">
        <span className="hn-empty__icon"><UiIcon name={kind === "recent" ? "clock" : "heart"} size={32} /></span>
        <h2 id="library-empty-title">{kind === "recent" ? "Bạn chưa xem sản phẩm nào" : "Bạn chưa lưu sản phẩm nào"}</h2>
        <p>{kind === "recent" ? "Mở một sản phẩm trong danh mục để bắt đầu." : "Chạm hình trái tim trên sản phẩm để lưu lại."}</p>
        <button type="button" className="order-button" onClick={() => navigate("/products", { animate: false })}>Khám phá sản phẩm</button>
      </section> : null}
      {library.products.length ? <>
        <ProductGrid products={library.products} returnPath={pageCopy.path} label={pageCopy.title} loadedCount={library.products.length} />
        <footer className="library-foot">
          <p>Đã hiển thị {library.products.length} / {library.products.length} sản phẩm</p>
          <p>{storageAvailable ? "Danh sách chỉ lưu trên máy này, đổi điện thoại sẽ không thấy lại." : "Điện thoại đang chặn lưu trữ, danh sách chỉ giữ tới khi bạn đóng app."}</p>
        </footer>
      </> : null}
      {confirmShown ? <BottomSheet title="Xóa lịch sử xem?" hint="Danh sách đã lưu vẫn được giữ nguyên." closing={confirmClosing} onClose={() => setClearConfirmOpen(false)}
        foot={<>
          <button type="button" className="order-button order-button--secondary" onClick={() => setClearConfirmOpen(false)}>Giữ lại</button>
          <button type="button" className="order-button order-button--danger" onClick={clearRecentHistory}>Xóa lịch sử xem</button>
        </>} /> : null}
    </AppShell>
  );
};

export default ProductLibraryPage;
