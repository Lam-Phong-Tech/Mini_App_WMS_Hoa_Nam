import { Suspense, lazy, useEffect } from "react";
import { RouteProgress } from "@/components/route-progress";
import {
  AnimationRoutes,
  App,
  Route,
  SnackbarProvider,
  ZMPRouter,
} from "zmp-ui";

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
  OrderCheckoutPage: () => import("@/pages/order"),
  OrdersPage: () => import("@/pages/orders"),
  OrderDetailPage: () => import("@/pages/orders"),
};

const FoundationScreen = lazy(() => routeLoaders.FoundationScreen().then((module) => ({ default: module.FoundationScreen })));
const CategoryPage = lazy(() => routeLoaders.CategoryPage());
const GalleryPage = lazy(() => routeLoaders.GalleryPage());
const HomePage = lazy(() => routeLoaders.HomePage());
const LaunchPage = lazy(() => routeLoaders.LaunchPage().then((module) => ({ default: module.LaunchPage })));
const ProductDetailPage = lazy(() => routeLoaders.ProductDetailPage());
const ProductListPage = lazy(() => routeLoaders.ProductListPage());
const ProductLibraryPage = lazy(() => routeLoaders.ProductLibraryPage());
const ProductSelectionPage = lazy(() => routeLoaders.ProductSelectionPage());
const ComparePage = lazy(() => routeLoaders.ComparePage());
const HelpPage = lazy(() => routeLoaders.HelpPage());
const RequestReceiptsPage = lazy(() => routeLoaders.RequestReceiptsPage());
const SearchPage = lazy(() => routeLoaders.SearchPage());
const QuoteRequestPage = lazy(() => routeLoaders.QuoteRequestPage());
const OrderCartPage = lazy(() => routeLoaders.OrderCartPage().then((module) => ({ default: module.OrderCartPage })));
const OrderCheckoutPage = lazy(() => routeLoaders.OrderCheckoutPage().then((module) => ({ default: module.OrderCheckoutPage })));
const OrdersPage = lazy(() => routeLoaders.OrdersPage().then((module) => ({ default: module.OrdersPage })));
const OrderDetailPage = lazy(() => routeLoaders.OrderDetailPage().then((module) => ({ default: module.OrderDetailPage })));

const preloadRoutes = () => { Object.values(routeLoaders).forEach((load) => { void load().catch(() => undefined); }); };

/** Màn chờ khi một trang chưa tải xong: logo với dấu chấm cam nhấp nháy, hiện mờ dần sau 120ms để không chớp. */
const RouteLoading = () => <div className="route-loading" role="status" aria-live="polite">
  <BrandLogo className="route-loading__logo" decorative />
  <span className="route-loading__text">Đang mở…</span>
</div>;

const Layout = () => {
  useEffect(() => {
    const win = window as Window & { requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number };
    if (win.requestIdleCallback) win.requestIdleCallback(preloadRoutes, { timeout: 2500 });
    else window.setTimeout(preloadRoutes, 1200);
  }, []);
  return (
    // The approved Preview baseline is a light surface.  Do not inherit Zalo's
    // dark theme here because it changes the locked colour contract; controls
    // remain explicitly readable with the shared token theme.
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
            <Suspense fallback={<RouteLoading />}>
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
                <Route path="/checkout" element={<OrderCheckoutPage />}></Route>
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
            </Suspense>
            {/* Nút hỗ trợ nổi (FloatingSupportWidget) không còn gắn vào app: nó che nội dung trên điện thoại.
                Ba kênh của nó nằm ở trang /contact (tab "Hỗ trợ" khi bật đặt hàng, tab "Liên hệ" khi chưa bật). */}
          </ZMPRouter>
          </CompareProvider>
          </QuoteWorkflowProvider>
          </ProductLibraryProvider>
          </OrderCartProvider>
        </AppProvider>
      </SnackbarProvider>
    </App>
    </MotionProvider>
  );
};
export default Layout;
