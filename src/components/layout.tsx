import { ReactNode, Suspense, useEffect } from "react";
import { RouteProgress } from "@/components/route-progress";
import {
  AnimationRoutes,
  App,
  Route,
  SnackbarProvider,
  ZMPRouter,
  useLocation,
} from "zmp-ui";

import { AppShell, loadMiniCart } from "@/components/app-shell";
import { isDeviceOnline, lazyPart, PartBoundary, preloadParts } from "@/components/lazy-part";
import { SystemStatePanel } from "@/components/system-state-panel";
import { getFoundationRoute } from "@/routes";
import { useBack } from "@/motion/nav";
import { watchDoubleTaps } from "@/motion/tap-guard";
import { AppProvider } from "@/state/app-context";
import { ProductLibraryProvider } from "@/state/product-library-context";
import { QuoteWorkflowProvider } from "@/state/quote-workflow-context";
import { CompareProvider } from "@/state/compare-context";
import { NotFoundPage } from "@/pages/not-found";
import { OrderCartProvider } from "@/state/order-context";
import { MotionProvider } from "@/motion/motion-provider";
import { BrandLogo } from "@/components/brand-logo";

// Mỗi trang là một chunk riêng. Nạp sẵn tất cả khi app rảnh để bấm chuyển trang
// không phải chờ tải mã (trước đây cả màn hình bị thay bằng chữ "Đang mở…").
const routeLoaders = {
  FoundationScreen: () => import("@/pages/foundation-screen"),
  CategoryPage: () => import("@/pages/category"),
  GalleryPage: () => import("@/pages/gallery"),
  HomePage: () => import("@/pages/index"),
  LaunchPage: () => import("@/pages/launch"),
  ProductDetailPage: () => import("@/pages/product-detail"),
  ProductListPage: () => import("@/pages/product-list"),
  ProductLibraryPage: () => import("@/pages/product-library"),
  ProductSelectionPage: () => import("@/pages/product-selection"),
  ComparePage: () => import("@/pages/compare"),
  HelpPage: () => import("@/pages/help"),
  RequestReceiptsPage: () => import("@/pages/request-receipts"),
  SearchPage: () => import("@/pages/search"),
  QuoteRequestPage: () => import("@/pages/quote-request"),
  OrderCartPage: () => import("@/pages/order"),
  OrdersPage: () => import("@/pages/orders"),
  OrderDetailPage: () => import("@/pages/orders"),
};

const FoundationScreen = lazyPart(() => routeLoaders.FoundationScreen().then((module) => module.FoundationScreen));
const CategoryPage = lazyPart(() => routeLoaders.CategoryPage().then((module) => module.default));
const GalleryPage = lazyPart(() => routeLoaders.GalleryPage().then((module) => module.default));
const HomePage = lazyPart(() => routeLoaders.HomePage().then((module) => module.default));
const LaunchPage = lazyPart(() => routeLoaders.LaunchPage().then((module) => module.LaunchPage));
const ProductDetailPage = lazyPart(() => routeLoaders.ProductDetailPage().then((module) => module.default));
const ProductListPage = lazyPart(() => routeLoaders.ProductListPage().then((module) => module.default));
const ProductLibraryPage = lazyPart(() => routeLoaders.ProductLibraryPage().then((module) => module.default));
const ProductSelectionPage = lazyPart(() => routeLoaders.ProductSelectionPage().then((module) => module.default));
const ComparePage = lazyPart(() => routeLoaders.ComparePage().then((module) => module.default));
const HelpPage = lazyPart(() => routeLoaders.HelpPage().then((module) => module.default));
const RequestReceiptsPage = lazyPart(() => routeLoaders.RequestReceiptsPage().then((module) => module.default));
const SearchPage = lazyPart(() => routeLoaders.SearchPage().then((module) => module.default));
const QuoteRequestPage = lazyPart(() => routeLoaders.QuoteRequestPage().then((module) => module.default));
const OrderCartPage = lazyPart(() => routeLoaders.OrderCartPage().then((module) => module.OrderCartPage));
const OrdersPage = lazyPart(() => routeLoaders.OrdersPage().then((module) => module.OrdersPage));
const OrderDetailPage = lazyPart(() => routeLoaders.OrderDetailPage().then((module) => module.OrderDetailPage));

const preloadRoutes = () => preloadParts([...Object.values(routeLoaders), loadMiniCart]);

/** Màn chờ khi một trang chưa tải xong: logo với dấu chấm cam nhấp nháy, hiện mờ dần sau 120ms để không chớp. */
const RouteLoading = () => <div className="route-loading" role="status" aria-live="polite" aria-busy="true">
  <BrandLogo className="route-loading__logo" decorative />
  <span className="route-loading__text">Đang mở…</span>
</div>;

/**
 * Một trang không tải được mã (mạng rớt đúng lúc chuyển trang) hoặc hỏng lúc vẽ: vẫn còn đầu trang, thanh menu và lối
 * quay lại, khách thử lại tại chỗ. Thử mãi không được dù máy đang có mạng thì mở lại cả app.
 */
const BrokenScreen = ({ onRetry, tries }: { onRetry: () => void; tries: number }) => {
  const goBack = useBack("/home");
  const online = isDeviceOnline();
  return <AppShell route={getFoundationRoute("system-states")} onBack={goBack} worksOffline>
    <div className="stage-sheet">
      <SystemStatePanel
        state={{ kind: online ? "api-error" : "no-network", title: "Chưa mở được trang này", message: online ? "Vui lòng thử lại." : "Vui lòng kiểm tra kết nối và thử lại." }}
        onRetry={() => { if (tries > 1 && isDeviceOnline()) window.location.reload(); else onRetry(); }}
      />
    </div>
  </AppShell>;
};

const Screens = ({ children }: { children: ReactNode }) => <PartBoundary
  resetKey={useLocation().pathname}
  fallback={(retry, tries) => <BrokenScreen onRetry={retry} tries={tries} />}
>
  <Suspense fallback={<RouteLoading />}>{children}</Suspense>
</PartBoundary>;

/** Lưới cuối cùng: lỗi nằm ngoài mọi trang. Không bao giờ để khách trước một màn trắng. */
const AppBroken = () => <div className="route-loading" role="alert">
  <BrandLogo className="route-loading__logo" decorative />
  <span className="route-loading__text">App đang gặp sự cố.</span>
  <button type="button" className="route-loading__again" onClick={() => window.location.reload()}>Mở lại app</button>
</div>;

const Layout = () => {
  useEffect(() => watchDoubleTaps(), []);
  useEffect(() => {
    const win = window as Window & { requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number };
    if (win.requestIdleCallback) win.requestIdleCallback(preloadRoutes, { timeout: 2500 });
    else window.setTimeout(preloadRoutes, 1200);
  }, []);
  return (
    // The approved Preview baseline is a light surface.  Do not inherit Zalo's
    // dark theme here because it changes the locked colour contract; controls
    // remain explicitly readable with the shared token theme.
    <PartBoundary fallback={() => <AppBroken />}>
    <MotionProvider>
    <App theme="light">
      <SnackbarProvider>
        <AppProvider>
          <OrderCartProvider>
          <ProductLibraryProvider>
          <QuoteWorkflowProvider>
          <CompareProvider>
          {/* A web preview hosted under another path (not Zalo) cannot use the browser path. */}
          <ZMPRouter memoryRouter={import.meta.env.VITE_MEMORY_ROUTER === "true"}>
            <RouteProgress />
            <Screens>
              <AnimationRoutes>
                <Route path="/" element={<LaunchPage />}></Route>
                <Route path="/home" element={<HomePage />}></Route>
                <Route path="/categories" element={<CategoryPage />}></Route>
                <Route path="/products" element={<ProductListPage />}></Route>
                <Route path="/search" element={<SearchPage />}></Route>
                <Route path="/filters" element={<ProductListPage openFilter />}></Route>
                <Route path="/products/:slug/gallery" element={<GalleryPage />}></Route>
                <Route path="/products/:slug/quote" element={<QuoteRequestPage />}></Route>
                <Route path="/products/:slug" element={<ProductDetailPage />}></Route>
                <Route path="/quote" element={<QuoteRequestPage />}></Route>
                <Route path="/selection" element={<ProductSelectionPage />}></Route>
                <Route path="/cart" element={<OrderCartPage />}></Route>
                {/* Đường dẫn cũ của màn nhận hàng: nay cùng một màn với giỏ. */}
                <Route path="/checkout" element={<OrderCartPage />}></Route>
                <Route path="/orders/:code" element={<OrderDetailPage />}></Route>
                <Route path="/orders" element={<OrdersPage />}></Route>
                <Route path="/compare" element={<ComparePage />}></Route>
                <Route path="/help" element={<HelpPage />}></Route>
                <Route path="/requests" element={<RequestReceiptsPage />}></Route>
                <Route path="/recent" element={<ProductLibraryPage kind="recent" />}></Route>
                <Route path="/saved" element={<ProductLibraryPage kind="saved" />}></Route>
                <Route path="/contact" element={<FoundationScreen routeKey="contact" />}></Route>
                <Route path="/system" element={<FoundationScreen routeKey="system-states" />}></Route>
                <Route path="*" element={<NotFoundPage />}></Route>
              </AnimationRoutes>
            </Screens>
            {/* App không có nút hỗ trợ nổi (đã xóa vì che nội dung trên điện thoại). Ba kênh hỗ trợ nằm ở trang
                /contact: tab "Hỗ trợ" khi bật đặt hàng, tab "Liên hệ" khi chưa bật. */}
          </ZMPRouter>
          </CompareProvider>
          </QuoteWorkflowProvider>
          </ProductLibraryProvider>
          </OrderCartProvider>
        </AppProvider>
      </SnackbarProvider>
    </App>
    </MotionProvider>
    </PartBoundary>
  );
};
export default Layout;
