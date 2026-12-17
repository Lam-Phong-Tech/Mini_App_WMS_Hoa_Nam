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
 * With ordering on, the third tab is the cart: it is active on the order
 * screens only, never on the contact/quote pages that own it otherwise.
 */
export const getActiveNavigationKey = (pathname: string, ordering: boolean, routeKey: string): string => {
  const key = getBottomNavigationKey(pathname);
  if (!ordering) return key;
  if (routeKey === "orders") return "contact";
  return key === "contact" ? "" : key;
};

export const getFoundationRoute = (
  key: FoundationRouteKey,
): FoundationRoute => {
  const route = FOUNDATION_ROUTES.find((candidate) => candidate.key === key);
  if (!route) throw new Error(`Missing foundation route: ${key}`);
  return route;
};
