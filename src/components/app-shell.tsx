import {
  ReactNode,
  Ref,
  Suspense,
  TouchEventHandler,
  useEffect,
  useRef,
  useState,
} from "react";
import { Page, useLocation } from "zmp-ui";
import { BottomSheet, useLingering } from "@/components/bottom-sheet";
import { CountBadge } from "@/components/count-badge";
import { BrandLogo } from "@/components/brand-logo";
import { lazyPart, PartBoundary } from "@/components/lazy-part";
import { SheetHostContext } from "@/components/sheet-portal";
import { getCartUnit } from "@/order/cart-model";
import { useLandedCount } from "@/motion/fly-to-cart";
import { isNavTransitionActive, takeQuietEntry, setNavPath, useNavigate, useOpenSearch } from "@/motion/nav";

import { expectsOrdering } from "@/config/ordering";
import { BOTTOM_NAVIGATION, FoundationRoute, getActiveNavigationKey, getBottomNavigation, ORDER_BOTTOM_NAVIGATION } from "@/routes";
import { ShortcutMenuButton } from "@/components/zalo-engage";
import { UiIcon, UiIconName } from "@/components/ui-icon";
import { useCompare } from "@/state/compare-context";
import { useProductLibrary } from "@/state/product-library-context";
import { useAppContext } from "@/state/app-context";
import type { BootstrapNotice } from "@/state/bootstrap-state";
import { SystemStatePanel } from "@/components/system-state-panel";
import { useAppSnackbar, useSnackbarPerPage } from "@/hooks/use-app-snackbar";
import { useNativeKeyboard } from "@/hooks/use-native-keyboard";
import { useRetryFeedback } from "@/hooks/use-retry-feedback";
import { useScrollRestoration } from "@/hooks/use-scroll-restoration";
import { useScrollReveal } from "@/hooks/use-scroll-reveal";
import { smoothScrollTo, useSmoothScroll } from "@/motion/smooth-scroll";
import { startsOnStage, useHeaderTone } from "@/hooks/use-header-tone";
import { useOrderCart } from "@/state/order-context";
import { useTabBarHeight } from "@/hooks/use-tab-bar-height";
import { keepWords } from "@/validation/text-input";

type BottomNavigationKey = (typeof BOTTOM_NAVIGATION)[number]["key"] | (typeof ORDER_BOTTOM_NAVIGATION)[number]["key"];

/** Ba ô lớn ở đầu tấm Tiện ích: những màn không có trên thanh menu dưới. */
const MENU_TILES = [
  { label: "Đã xem", path: "/recent", icon: "clock" },
  { label: "Đã lưu", path: "/saved", icon: "heart" },
  { label: "So sánh", path: "/compare", icon: "gitCompare" },
] as const satisfies ReadonlyArray<{ label: string; path: string; icon: UiIconName }>;

const MENU_ROWS = [
  { label: "Đơn hàng của tôi", path: "/orders", icon: "package" },
  { label: "Yêu cầu nhiều sản phẩm", path: "/selection", icon: "listPlus" },
  { label: "Yêu cầu đã gửi", path: "/requests", icon: "send" },
  { label: "Hướng dẫn", path: "/help", icon: "bookOpen" },
] as const satisfies ReadonlyArray<{ label: string; path: string; icon: UiIconName }>;

const BottomNavigationIcon = ({ itemKey }: { itemKey: BottomNavigationKey }) => {
  const iconByItemKey: Record<BottomNavigationKey, UiIconName> = {
    home: "home",
    categories: "grid",
    contact: "phone",
    cart: "shoppingCart",
    support: "headset",
  };
  return <UiIcon name={iconByItemKey[itemKey]} size={22} strokeWidth={1.8} />;
};

const STRIP_COPY: Record<NonNullable<BootstrapNotice>, { icon: UiIconName; text: string; failed: string }> = {
  offline: { icon: "wifiOff", text: "Đang mất mạng", failed: "Vẫn chưa có mạng" },
  // Máy chủ lỗi lúc tải lại: thứ trên màn là bản đã tải trước đó.
  stale: { icon: "refreshCw", text: "Chưa cập nhật được", failed: "Vẫn chưa cập nhật được" },
};

/** Dải báo ngay trên thanh menu; phần đang xem vẫn dùng được. Có mạng lại, tải lại được thì tự mất. */
const OfflineStrip = ({ notice, onRetry }: { notice: NonNullable<BootstrapNotice>; onRetry: () => unknown }) => {
  const { busy, failed, retry } = useRetryFeedback(onRetry);
  const copy = STRIP_COPY[notice];
  return <p className="offline-strip" role="status"><UiIcon name={copy.icon} size={18} /><span>{failed ? copy.failed : copy.text}</span>
    <button type="button" aria-busy={busy} disabled={busy} onClick={retry}>{busy ? "Đang thử lại…" : "Thử lại"}</button></p>;
};

interface AppShellProps {
  route: FoundationRoute;
  children: ReactNode;
  showNavigation?: boolean;
  /** Đang gửi đơn: thanh tab vẫn hiện nhưng không cho rời trang. */
  navigationLocked?: boolean;
  /** Có thì nút trái đầu trang là "Quay lại"; không có thì là nút Tìm (trang Danh mục: nút Menu). */
  onBack?: () => void;
  /** Tiêu đề trên nền tối; nội dung trang nằm trong tấm trắng bên dưới. */
  title?: ReactNode;
  titleId?: string;
  titleRef?: Ref<HTMLHeadingElement>;
  subtitle?: ReactNode;
  /** Phần thêm dưới tiêu đề, vẫn trên nền tối: ô tìm, thanh tiến độ… */
  headExtra?: ReactNode;
  /** Thay cả khối tiêu đề (màn Hỗ trợ, đặt hàng thành công). */
  head?: ReactNode;
  /** Tab sáng ở thanh dưới, khi không theo đường dẫn (vừa đặt hàng xong vẫn là "Giỏ hàng"). */
  activeTab?: BottomNavigationKey;
  /** Màn không cần dữ liệu từ máy chủ (Hỗ trợ, Hướng dẫn): mất mạng vẫn hiện đủ, chỉ báo một dòng trên thanh menu. */
  worksOffline?: boolean;
  onContentTouchStart?: TouchEventHandler<HTMLElement>;
  /** Dải chờ khi kéo để tải lại, nằm trên cùng, phía trên đầu trang. */
  topStrip?: ReactNode;
}

// Tải riêng: giỏ trống thì không cần, gói khởi động nhẹ hơn.
export const loadMiniCart = () => import("@/components/mini-cart");
const MiniCart = lazyPart(() => loadMiniCart().then((module) => module.MiniCart));
const MINI_CART_ROUTES = new Set<FoundationRoute["key"]>(["home", "categories", "products", "search", "saved", "recent"]);
/** Trang gốc của từng tab; mọi màn khác giữ sáng tab mà khách đã đi vào từ đó. */
const TAB_ROOTS = new Set(["/home", "/categories", "/cart", "/checkout", "/contact"]);
let lastTab = "";
/** Tab sáng của từng bước lịch sử: quay lại một trang thì tab cũng sáng đúng như lúc rời trang đó. */
const tabOfEntry = new Map<string, string>();
const COMPARE_NOTICE_ROUTES = new Set<FoundationRoute["key"]>(["home", "categories", "products", "search", "product-detail", "saved", "recent"]);

/**
 * Shared G2 shell. ZaUI Page remains the only scroll owner until D06's
 * compatibility evidence approves a different controller.
 */
export const AppShell = ({
  route,
  children,
  showNavigation = true,
  navigationLocked = false,
  onBack,
  title,
  titleId,
  titleRef,
  subtitle,
  headExtra,
  head,
  activeTab,
  worksOffline = false,
  onContentTouchStart,
  topStrip,
}: AppShellProps) => {
  const location = useLocation();
  setNavPath(location.pathname, location.key);
  const navigate = useNavigate();
  const openSearch = useOpenSearch();
  const orderCart = useOrderCart();
  const { recentIds, savedIds } = useProductLibrary();
  const { notice: compareNotice, dismissNotice, items: comparisonItems } = useCompare();
  const { config, systemState, notice, refresh } = useAppContext();
  // Chưa có cấu hình (đang mở app, mất mạng, máy chủ lỗi) thì khung app vẽ theo lần trước.
  const ordering = orderCart !== null || (!config && expectsOrdering());
  const offlineState = !worksOffline && systemState?.kind === "no-network" ? systemState : null;
  // Tấm báo lỗi đã chiếm cả màn thì không báo thêm lần nữa ở thanh menu.
  const strip = worksOffline || !systemState ? notice : null;
  const ownTab = getActiveNavigationKey(location.pathname, ordering, route.key);
  const isTabRoot = TAB_ROOTS.has(location.pathname);
  const activeKey = activeTab ?? (isTabRoot ? ownTab : tabOfEntry.get(location.key) ?? (lastTab || ownTab));
  useEffect(() => {
    if (!activeKey) return;
    tabOfEntry.set(location.key, activeKey);
    lastTab = activeKey;
  }, [activeKey, location.key]);
  const bottomNavigation = getBottomNavigation(ordering);
  const cartCount = useLandedCount(orderCart?.count ?? 0);
  const [menuOpen, setMenuOpen] = useState(false);
  // Trang mới mờ dần vào, trừ khi trình duyệt đang tự chạy hiệu ứng chuyển trang (View Transitions).
  const [fadeIn] = useState(() => !takeQuietEntry() && !isNavTransitionActive());
  const shellRef = useRef<HTMLDivElement | null>(null);
  const keyboardOpen = useNativeKeyboard(shellRef);
  useScrollRestoration(shellRef, location.key);
  useScrollReveal(shellRef);
  useSmoothScroll(shellRef);
  // Nền tối chỉ ở khu ảnh máy (trang chủ, chi tiết); cuộn qua khu ảnh hoặc ở màn khác thì đầu trang sáng.
  const tone = useHeaderTone(shellRef, startsOnStage(route.key));
  // Giỏ thu nhỏ ở các màn chọn hàng: khách thấy ngay tổng tiền và vào giỏ bằng một chạm.
  const showsMiniCart = MINI_CART_ROUTES.has(route.key) && !keyboardOpen && Boolean(orderCart?.lines.length) && cartCount > 0;
  // Danh mục có sẵn ô tìm ngay dưới tiêu đề nên nút trái mở menu tiện ích.
  const showsMenu = !onBack && route.key === "categories";
  const navRef = useTabBarHeight(showNavigation && !keyboardOpen);
  const hasHead = head !== undefined || title !== undefined;

  const closeMenu = () => setMenuOpen(false);
  const [menuShown, menuClosing] = useLingering(menuOpen || null);
  // Tấm trượt nằm ngoài nội dung trang nên phủ được cả thanh menu dưới.
  const [sheetHost, setSheetHost] = useState<HTMLElement | null>(null);
  const menuCounts: Record<string, string | number> = { "/recent": recentIds.length, "/saved": savedIds.length, "/compare": comparisonItems.length ? `${comparisonItems.length}/3` : 0 };

  const navigateFromMenu = (path: string) => {
    closeMenu();
    if (path !== location.pathname) navigate(path, { animate: false });
  };
  // Kết quả của nút "So sánh" dùng chung kiểu thông báo với giỏ hàng. Trang So sánh tự hiện kết quả nên không nhắc.
  const { openSnackbar } = useAppSnackbar();
  useSnackbarPerPage(location.pathname);
  const announcesCompare = COMPARE_NOTICE_ROUTES.has(route.key);
  useEffect(() => {
    if (!compareNotice) return;
    dismissNotice();
    if (!announcesCompare) return;
    const long = compareNotice.message.length > 48;
    openSnackbar({
      text: compareNotice.message, type: "default", icon: false, duration: long ? 6000 : 3500, verticalAction: long,
      ...(compareNotice.canOpenComparison ? { action: { text: "Mở so sánh", close: true, onClick: () => navigate("/compare", { animate: false }) } } : {}),
    });
  }, [announcesCompare, compareNotice, dismissNotice, navigate, openSnackbar]);

  return (
    <SheetHostContext.Provider value={sheetHost}>
    <Page
      className={`hn-page hn-page--${route.key} hn-page--stage hn-page--tone-${tone}${showsMiniCart ? " hn-page--mini-cart" : ""}${keyboardOpen ? " hn-page--keyboard-open" : ""}`}
      hideScrollbar
    >
      <div className={`hn-shell hn-theme${ordering ? " order-preview-host" : ""} hn-stage`} data-tone={tone} ref={shellRef}>
        {topStrip}
        <div className="app-bar">
          <header className="app-bar__row" aria-label="Điều hướng Hoa Nam Tools">
            {showsMenu ? <button
              className="app-bar__button"
              type="button"
              aria-label="Mở menu"
              aria-expanded={menuOpen}
              aria-controls="hn-navigation-menu"
              onClick={() => setMenuOpen(true)}
            >
              <UiIcon name="menu" size={22} />
            </button> : <button className="app-bar__button" type="button" aria-label={onBack ? "Quay lại" : "Tìm sản phẩm"}
              onClick={onBack ?? openSearch}>
              <UiIcon name={onBack ? "chevronLeft" : "search"} size={22} />
            </button>}
            <button className="app-bar__logo" type="button" onClick={() => navigate("/home", { animate: false })} aria-label="Hoa Nam, về Trang chủ">
              <BrandLogo className="hn-wordmark__lockup" decorative />
            </button>
          </header>
        </div>
        <main
          // Chuyển trang: mờ dần vào bằng CSS (chỉ opacity để thanh dính cố định không bị lệch).
          className={`hn-content${fadeIn ? " hn-content--fade" : ""}`}
          onTouchStart={onContentTouchStart}
        >
          {hasHead ? <>
            {head ?? <header className="stage-head">
              <h1 id={titleId} ref={titleRef} tabIndex={titleRef ? -1 : undefined}>{typeof title === "string" ? keepWords(title) : title}</h1>
              {subtitle ? <p>{subtitle}</p> : null}
              {offlineState ? null : headExtra}
            </header>}
            <div className="stage-sheet stage-sheet--page">{offlineState ? <SystemStatePanel state={offlineState} onRetry={refresh} /> : children}</div>
          </> : offlineState ? <div className="stage-sheet"><SystemStatePanel state={offlineState} onRetry={refresh} /></div> : children}
        </main>
      </div>

      {showNavigation && !keyboardOpen ? (
        <nav ref={navRef} className="tab-bar" aria-label="Điều hướng chính">
          {strip ? <OfflineStrip key={strip} notice={strip} onRetry={refresh} /> : null}
          {showsMiniCart ? <PartBoundary fallback={() => null}><Suspense fallback={null}><MiniCart count={cartCount} /></Suspense></PartBoundary> : null}
          <div className="tab-bar__items">{bottomNavigation.map((item) => (
            <button
              key={item.key}
              type="button"
              className={`tab-bar__item${activeKey === item.key ? " is-active" : ""}`}
              aria-current={activeKey === item.key ? "page" : undefined}
              data-cart-target={item.key === "cart" ? "" : undefined}
              aria-disabled={navigationLocked || undefined}
              onClick={() => {
                if (navigationLocked) return;
                // A highlighted section can contain child routes (quote or
                // product detail). Its tab must still return to the section.
                // Bấm lại tab đang mở: cuộn mượt lên đầu trang (Lenis).
                if (location.pathname !== item.path) navigate(item.path, { animate: false });
                else smoothScrollTo(0);
              }}
            >
              <BottomNavigationIcon itemKey={item.key} />
              <span>{item.label}</span>
              {item.key === "cart" ? <CountBadge count={cartCount} label={`${getCartUnit(orderCart?.lines ?? [])} trong giỏ`} className="tab-bar__badge" /> : null}
            </button>
          ))}</div>
        </nav>
      ) : null}

      <div className={`hn-shell hn-theme${ordering ? " order-preview-host" : ""} hn-stage hn-sheet-root`} ref={setSheetHost} />
      {menuShown ? <BottomSheet id="hn-navigation-menu" className="menu-sheet" title="Tiện ích" closing={menuClosing} onClose={closeMenu}>
        <div className="menu-tiles">
          {MENU_TILES.map((item) => <button key={item.path} type="button" aria-current={location.pathname === item.path ? "page" : undefined} onClick={() => navigateFromMenu(item.path)}>
            <UiIcon name={item.icon} size={24} /><span>{item.label}</span>
            {menuCounts[item.path] ? <output>{menuCounts[item.path]}</output> : null}
          </button>)}
        </div>
        <div className="menu-rows">
          {MENU_ROWS.filter((item) => ordering || item.path !== "/orders").map((item) => <button key={item.path} type="button" aria-current={location.pathname === item.path ? "page" : undefined} onClick={() => navigateFromMenu(item.path)}>
            <UiIcon name={item.icon} size={22} /><span>{item.label}</span><UiIcon name="chevronRight" size={20} />
          </button>)}
          <ShortcutMenuButton onDone={closeMenu} />
        </div>
      </BottomSheet> : null}
    </Page>
    </SheetHostContext.Provider>
  );
};
