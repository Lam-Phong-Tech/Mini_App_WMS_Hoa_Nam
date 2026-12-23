import { useEffect, useState } from "react";
import { Button, useLocation, useParams } from "zmp-ui";
import { useNavigate } from "@/motion/nav";

import {
  createProductReturnPath,
  getVisibleVariants,
  getSafeReturnPath,
  isEligiblePublicProduct,
} from "@/catalogue/catalogue-utils";
import { createProductSelectionSnapshot } from "@/catalogue/product-identity";
import { CatalogueFailure, DetailSkeleton } from "@/components/catalogue/catalogue-feedback";
import { ContactActions } from "@/components/catalogue/contact-actions";
import { ProductGallery } from "@/components/catalogue/product-gallery";
import { ProductDetailTemplate } from "@/components/catalogue/product-detail-template";
import { AppShell } from "@/components/app-shell";
import { SystemStatePanel } from "@/components/system-state-panel";
import { useProductDetail, useRelatedProducts } from "@/hooks/use-product-detail";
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
  const { recordViewed, savedIds, toggleSaved } = useProductLibrary();
  const { items: compared, toggle: toggleCompare } = useCompare();
  const { setSelectedItems, rememberSelectedProducts } = useQuoteWorkflow();
  const detail = useProductDetail(api, slug);
  const related = useRelatedProducts(api, detail.product?.slug);
  const [galleryVariantId, setGalleryVariantId] = useState<string | null>(null);

  // Keep hook order stable while the detail query moves between loading and
  // ready. Recording is a no-op until a current, eligible product exists.
  useEffect(() => {
    if (detail.product && isEligiblePublicProduct(detail.product)) {
      recordViewed(detail.product.product_id);
    }
  }, [detail.product, recordViewed]);

  const goBack = () => navigate(getSafeReturnPath(location.search) ?? "/products", { animate: false });

  if (phase === "loading") {
    return <AppShell stage onBack={goBack} route={detailRoute} showNavigation={false}><DetailSkeleton slug={slug} /></AppShell>;
  }
  if (systemState) {
    return <AppShell stage onBack={goBack} route={detailRoute} showNavigation={false}><div className="stage-sheet"><SystemStatePanel state={systemState} onRetry={() => void refresh()} /></div></AppShell>;
  }
  if (detail.phase === "loading") {
    return <AppShell stage onBack={goBack} route={detailRoute} showNavigation={false}><DetailSkeleton slug={slug} /></AppShell>;
  }
  if (!detail.product || detail.failure || !isEligiblePublicProduct(detail.product)) {
    const state = detail.failure
      ? getSystemStateForFailure(detail.failure)
      : { kind: "unavailable" as const, title: "Sản phẩm hiện không khả dụng", message: "Sản phẩm này không còn trong Catalogue công khai." };
    return (
      <AppShell stage onBack={goBack} route={detailRoute} showNavigation={false}>
        <div className="stage-sheet">
        <SystemStatePanel state={state} onRetry={() => void detail.reload()} />
        <section className="unavailable-actions">
          <Button variant="secondary" onClick={() => navigate("/products", { animate: false })}>Xem danh mục khác</Button>
          <ContactActions config={config} />
        </section>
        </div>
      </AppShell>
    );
  }

  const product = detail.product;
  const productReturnPath = createProductReturnPath(location.pathname, location.search);
  const requestConsultation = (variantId?: string, preorder = false) => {
    setSelectedItems([{ product_id: product.product_id, variant_id: variantId ?? null, quantity: null }]);
    rememberSelectedProducts([{ ...createProductSelectionSnapshot(product), preorder }]);
    // Đặt trước: sản phẩm đã chọn sẵn, vào thẳng form đăng ký.
    if (preorder) { navigate("/quote", { animate: false }); return; }
    navigate("/selection", { animate: false });
  };
  const onToggleCompare = () => {
    // Cards and detail share the same light notice in AppShell. Do not create
    // an additional bottom snackbar for this entry point.
    toggleCompare(product);
  };

  return (
    <AppShell stage onBack={goBack} route={detailRoute} showNavigation={false}>
      <ProductDetailTemplate
        product={product}
        config={config}
        relatedProducts={related.products}
        onOpenGallery={(variantId) => setGalleryVariantId(variantId ?? "")}
        onOpenProduct={(relatedSlug) => navigate(`/products/${relatedSlug}?from=${encodeURIComponent(productReturnPath)}`, { animate: false })}
        onRequestConsultation={requestConsultation}
        onRequestSpecification={() => navigate("/contact", { animate: false })}
        isSaved={savedIds.includes(product.product_id.toLowerCase())}
        onToggleSaved={() => toggleSaved(product.product_id)}
        isCompared={compared.some((item) => item.product_id === product.product_id)}
        onToggleCompare={onToggleCompare}
      />
      {galleryVariantId !== null ? <ProductGallery
        product={product}
        variant={getVisibleVariants(product.variants).find((variant) => variant.variant_id === galleryVariantId) ?? null}
        galleryMode
        onClose={() => setGalleryVariantId(null)}
      /> : null}
      {related.failure ? <CatalogueFailure failure={related.failure} onRetry={() => void detail.reload()} /> : null}
    </AppShell>
  );
};

export default ProductDetailPage;
