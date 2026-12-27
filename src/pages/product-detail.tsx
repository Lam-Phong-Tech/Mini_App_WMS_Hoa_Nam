import { useEffect, useState } from "react";
import { useLocation, useParams } from "zmp-ui";
import { useBack, useNavigate, useReplaceSearch } from "@/motion/nav";

import {
  createProductReturnPath,
  getVisibleVariants,
  getSafeReturnPath,
  isEligiblePublicProduct,
} from "@/catalogue/catalogue-utils";
import { createProductSelectionSnapshot } from "@/catalogue/product-identity";
import { DetailSkeleton } from "@/components/catalogue/catalogue-feedback";
import { ContactActions } from "@/components/catalogue/contact-actions";
import { ProductGallery } from "@/components/catalogue/product-gallery";
import { ProductDetailTemplate } from "@/components/catalogue/product-detail-template";
import { AppShell } from "@/components/app-shell";
import { SystemStatePanel } from "@/components/system-state-panel";
import { UiIcon } from "@/components/ui-icon";
import { useAppSnackbar } from "@/hooks/use-app-snackbar";
import { useProductDetail, useRelatedProducts } from "@/hooks/use-product-detail";
import { getSellable } from "@/order/cart-model";
import { getFoundationRoute } from "@/routes";
import { useAppContext } from "@/state/app-context";
import { useProductLibrary } from "@/state/product-library-context";
import { useCompare } from "@/state/compare-context";
import { useQuoteWorkflow } from "@/state/quote-workflow-context";
import { getSystemStateForFailure } from "@/state/system-state";

const detailRoute = getFoundationRoute("product-detail");

/** Data loader for the shared ProductDetailTemplate. */
const ProductDetailPage = () => {
  const { slug } = useParams<{ slug: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { api, config, phase, systemState, refresh } = useAppContext();
  const { recordViewed, restoreSaved, savedIds, toggleSaved } = useProductLibrary();
  const { items: compared, toggle: toggleCompare } = useCompare();
  const { setSelectedItems, rememberSelectedProducts } = useQuoteWorkflow();
  const detail = useProductDetail(api, slug);
  const related = useRelatedProducts(api, detail.product?.slug, 8);
  const [galleryVariantId, setGalleryVariantId] = useState<string | null>(null);
  const [photo, setPhoto] = useState(0);
  const replaceSearch = useReplaceSearch();
  const variantId = new URLSearchParams(location.search).get("variant_id");
  const { openSnackbar } = useAppSnackbar();
  // Quay lại từ sản phẩm liên quan, giỏ hay form thì về đúng chỗ đang xem; mở lần mới thì ở đầu trang.

  // Keep hook order stable while the detail query moves between loading and
  // ready. Recording is a no-op until a current, eligible product exists.
  useEffect(() => {
    if (detail.product && isEligiblePublicProduct(detail.product)) {
      recordViewed(detail.product.product_id);
    }
  }, [detail.product, recordViewed]);

  // Lùi đúng một bước để danh sách còn nguyên chỗ đang xem; mở thẳng bằng liên kết thì về trang ghi trong `from`.
  const goBack = useBack(getSafeReturnPath(location.search) ?? "/products");

  if (phase === "loading") {
    return <AppShell onBack={goBack} route={detailRoute}><DetailSkeleton slug={slug} /></AppShell>;
  }
  if (systemState) {
    return <AppShell onBack={goBack} route={detailRoute}><div className="stage-sheet"><SystemStatePanel state={systemState} onRetry={refresh} /></div></AppShell>;
  }
  if (detail.phase === "loading") {
    return <AppShell onBack={goBack} route={detailRoute}><DetailSkeleton slug={slug} /></AppShell>;
  }
  if (!detail.product || detail.failure || !isEligiblePublicProduct(detail.product)) {
    const state = detail.failure ? getSystemStateForFailure(detail.failure) : null;
    // Lỗi mạng thì mời thử lại; hàng đã ngừng bán thì thử lại vô ích, nút chính là xem sản phẩm khác.
    if (state && state.kind !== "unavailable") {
      return <AppShell onBack={goBack} route={detailRoute}><div className="stage-sheet"><SystemStatePanel state={state} onRetry={detail.reload} /></div></AppShell>;
    }
    return (
      <AppShell onBack={goBack} route={detailRoute}>
        <div className="stage-sheet">
          <section className="hn-empty" aria-labelledby="detail-gone-title">
            <span className="hn-empty__icon"><UiIcon name="packageX" size={28} /></span>
            <h2 id="detail-gone-title">Sản phẩm này đã ngừng bán</h2>
            <p>Bạn xem máy khác, hoặc hỏi Hoa&nbsp;Nam để được chỉ loại tương đương.</p>
            <button type="button" className="order-button" onClick={() => navigate("/products", { animate: false })}>Xem sản phẩm khác</button>
            <ContactActions config={config} />
          </section>
        </div>
      </AppShell>
    );
  }

  const product = detail.product;
  const variants = getVisibleVariants(product.variants);
  const selectVariant = (id: string, quantity: number) => {
    setPhoto(0);
    // Mỗi mã cùng dòng là một sản phẩm riêng: mở đúng trang của mã đó để tên, ảnh, giá và số lượng còn đều là của nó.
    const target = variants.find((variant) => variant.variant_id === id)?.slug;
    if (target && target !== product.slug) {
      const from = getSafeReturnPath(location.search);
      navigate(`/products/${encodeURIComponent(target)}${from ? `?from=${encodeURIComponent(from)}` : ""}`, { animate: false, replace: true, state: { quantity } });
      return;
    }
    const search = new URLSearchParams(location.search);
    search.set("variant_id", id);
    replaceSearch(`${location.pathname}?${search.toString()}`);
  };
  /** Tên, giá, đơn vị của đúng phiên bản khách đang chọn, để form và màn xong ghi lại y như trên trang này. */
  const describeVariant = (id?: string) => {
    const variant = variants.length > 1 ? variants.find((item) => item.variant_id === id) : undefined;
    if (!variant) return {};
    const { unitPrice, unit } = getSellable(product, variant);
    return { variant_name: variant.variant_name, price: unitPrice, unit };
  };
  const productReturnPath = createProductReturnPath(location.pathname, location.search);
  const requestConsultation = (variantId?: string, preorder = false) => {
    setSelectedItems([{ product_id: product.product_id, variant_id: variantId ?? null, quantity: null }]);
    rememberSelectedProducts([{ ...createProductSelectionSnapshot(product), ...describeVariant(variantId), preorder }]);
    // Đặt trước: sản phẩm đã chọn sẵn, vào thẳng form đăng ký.
    if (preorder) { navigate("/quote", { animate: false }); return; }
    navigate("/selection", { animate: false });
  };
  // Hỏi thông số: form tư vấn đã chọn sẵn đúng máy đang xem, khách không phải kể lại từ đầu.
  const requestSpecification = () => {
    setSelectedItems([{ product_id: product.product_id, variant_id: null, quantity: null }]);
    rememberSelectedProducts([createProductSelectionSnapshot(product)]);
    navigate("/quote?topic=advice", { animate: false });
  };
  const isSaved = savedIds.includes(product.product_id.toLowerCase());
  const onToggleSaved = () => {
    const id = product.product_id.toLowerCase();
    const place = savedIds.indexOf(id);
    toggleSaved(product.product_id);
    openSnackbar(isSaved
      ? { text: "Đã bỏ lưu", type: "default", icon: false, duration: 5000, action: { text: "Hoàn tác", close: true, onClick: () => restoreSaved(id, place) } }
      : { text: "Đã lưu sản phẩm", type: "default", icon: false, duration: 3500, action: { text: "Xem đã lưu", close: true, onClick: () => navigate("/saved", { animate: false }) } });
  };

  return (
    <AppShell onBack={goBack} route={detailRoute}>
      <ProductDetailTemplate
        product={product}
        config={config}
        relatedProducts={related.products}
        variantId={variantId}
        startQuantity={(location.state as { quantity?: number } | null)?.quantity}
        onSelectVariant={selectVariant}
        photo={photo}
        onPhoto={setPhoto}
        onOpenGallery={(variantId) => setGalleryVariantId(variantId ?? "")}
        onOpenProduct={(relatedSlug) => navigate(`/products/${relatedSlug}?from=${encodeURIComponent(productReturnPath)}`, { animate: false })}
        onRequestConsultation={requestConsultation}
        onRequestSpecification={requestSpecification}
        isSaved={isSaved}
        onToggleSaved={onToggleSaved}
        isCompared={compared.some((item) => item.product_id === product.product_id)}
        onToggleCompare={() => toggleCompare(product)}
      />
      {galleryVariantId !== null ? <ProductGallery
        product={product}
        variant={variants.find((variant) => variant.variant_id === galleryVariantId) ?? null}
        index={photo}
        onIndexChange={setPhoto}
        galleryMode
        asLayer
        onClose={() => setGalleryVariantId(null)}
      /> : null}
    </AppShell>
  );
};

export default ProductDetailPage;
