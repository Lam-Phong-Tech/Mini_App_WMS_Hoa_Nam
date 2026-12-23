export type FoundationRouteKey =
  | "launch"
  | "home"
  | "categories"
  | "products"
  | "search"
  | "filters"
  | "product-detail"
  | "gallery"
  | "quote-request"
  | "contact"
  | "recent"
  | "saved"
  | "selection"
  | "compare"
  | "requests"
  | "orders"
  | "help"
  | "system-states";

export interface FoundationRoute {
  key: FoundationRouteKey;
  path: string;
  title: string;
  eyebrow: string;
}

export const FOUNDATION_ROUTES: FoundationRoute[] = [
  { key: "launch", path: "/", title: "Hoa Nam", eyebrow: "KHỞI ĐỘNG" },
  { key: "home", path: "/home", title: "Hoa Nam", eyebrow: "CATALOGUE CÔNG KHAI" },
  { key: "categories", path: "/categories", title: "Danh mục sản phẩm", eyebrow: "TRA CỨU" },
  { key: "products", path: "/products", title: "Sản phẩm", eyebrow: "DANH SÁCH" },
  { key: "search", path: "/search", title: "Tìm kiếm", eyebrow: "TRA CỨU" },
  { key: "filters", path: "/filters", title: "Lọc & sắp xếp", eyebrow: "TRA CỨU" },
  { key: "product-detail", path: "/products/:slug", title: "Chi tiết sản phẩm", eyebrow: "SẢN PHẨM" },
  { key: "gallery", path: "/products/:slug/gallery", title: "Hình ảnh", eyebrow: "SẢN PHẨM" },
  { key: "quote-request", path: "/products/:slug/quote", title: "Yêu cầu tư vấn", eyebrow: "SẢN PHẨM" },
  { key: "contact", path: "/contact", title: "Liên hệ", eyebrow: "HỖ TRỢ" },
  { key: "recent", path: "/recent", title: "Đã xem", eyebrow: "THƯ VIỆN" },
  { key: "saved", path: "/saved", title: "Đã lưu", eyebrow: "THƯ VIỆN" },
  { key: "selection", path: "/selection", title: "Chọn sản phẩm", eyebrow: "YÊU CẦU" },
  { key: "compare", path: "/compare", title: "So sánh", eyebrow: "THƯ VIỆN" },
  { key: "requests", path: "/requests", title: "Yêu cầu đã gửi", eyebrow: "THƯ VIỆN" },
  { key: "help", path: "/help", title: "Hướng dẫn", eyebrow: "HỖ TRỢ" },
  { key: "system-states", path: "/system", title: "Trạng thái hệ thống", eyebrow: "HỖ TRỢ" },
];

export const BOTTOM_NAVIGATION = [
  { key: "home", label: "Trang chủ", path: "/home" },
  { key: "categories", label: "Danh mục", path: "/categories" },
  { key: "contact", label: "Liên hệ", path: "/contact" },
] as const;

/**
 * Khi bật đặt hàng: tab thứ ba là giỏ hàng, tab thứ tư "Hỗ trợ" mở trang liên hệ
 * và thay cho nút hỗ trợ nổi (nút nổi che nội dung trên màn hình điện thoại).
 */
export const ORDER_BOTTOM_NAVIGATION = [
  { key: "home", label: "Trang chủ", path: "/home" },
  { key: "categories", label: "Danh mục", path: "/categories" },
  { key: "cart", label: "Giỏ hàng", path: "/cart" },
  { key: "support", label: "Hỗ trợ", path: "/contact" },
] as const;

export const getBottomNavigation = (ordering: boolean) => (ordering ? ORDER_BOTTOM_NAVIGATION : BOTTOM_NAVIGATION);

export const getBottomNavigationKey = (pathname: string): string => {
  if (pathname === "/home" || pathname === "/") return "home";
  // A quote below Product Detail is a contact task, even though its URL is
  // nested under /products.  Resolve it before the general catalogue branch
  // so the contact tab remains selected throughout the request form.
  if (pathname.startsWith("/contact") || pathname.startsWith("/quote") || pathname.startsWith("/system") || /^\/products\/[^/]+\/quote(?:\/|$)/.test(pathname)) return "contact";
  if (pathname === "/categories" || pathname.startsWith("/products") || pathname.startsWith("/filters") || pathname.startsWith("/search")) return "categories";
  return "";
};

/**
 * With ordering on, the third tab is the cart (active on the order screens
 * only) and the fourth is support: the contact hub and the pages it links to.
 * Quote forms light no tab: they are reached from product cards as well.
 */
export const getActiveNavigationKey = (pathname: string, ordering: boolean, routeKey: string): string => {
  const key = getBottomNavigationKey(pathname);
  if (!ordering) return key;
  // Đơn hàng mở từ tab Hỗ trợ; giỏ và thanh toán dùng chung khóa "orders" nhưng thuộc tab Giỏ hàng.
  if (pathname.startsWith("/orders")) return "support";
  if (routeKey === "orders") return "cart";
  if (routeKey === "contact" || routeKey === "help" || routeKey === "requests") return "support";
  return key === "contact" ? "" : key;
};

export const getFoundationRoute = (
  key: FoundationRouteKey,
): FoundationRoute => {
  const route = FOUNDATION_ROUTES.find((candidate) => candidate.key === key);
  if (!route) throw new Error(`Missing foundation route: ${key}`);
  return route;
};
