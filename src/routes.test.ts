import { describe, expect, it } from "vitest";

import {
  BOTTOM_NAVIGATION,
  FOUNDATION_ROUTES,
  getBottomNavigationKey,
} from "@/routes";

describe("foundation routing", () => {
  it("exposes only the three agreed bottom-navigation destinations", () => {
    expect(BOTTOM_NAVIGATION).toEqual([
      { key: "home", label: "Trang chủ", path: "/home" },
      { key: "categories", label: "Danh mục", path: "/categories" },
      { key: "contact", label: "Liên hệ", path: "/contact" },
    ]);
  });

  it("keeps foundation screens addressable without adding account or commerce routes", () => {
    expect(FOUNDATION_ROUTES.map((route) => route.path)).toEqual([
      "/",
      "/home",
      "/categories",
      "/products",
      "/search",
      "/filters",
      "/products/:slug",
      "/products/:slug/gallery",
      "/products/:slug/quote",
      "/contact",
      "/recent",
      "/saved",
      "/selection",
      "/compare",
      "/requests",
      "/help",
      "/system",
    ]);
    expect(getBottomNavigationKey("/products/example")).toBe("categories");
    expect(getBottomNavigationKey("/products/example/quote")).toBe("contact");
    expect(getBottomNavigationKey("/search")).toBe("categories");
    expect(getBottomNavigationKey("/contact")).toBe("contact");
  });
});

describe("active bottom tab with ordering", async () => {
  const { getActiveNavigationKey } = await import("./routes");
  it("lights the cart tab only on order screens", () => {
    expect(getActiveNavigationKey("/quote", true, "quote-request")).toBe("");
    expect(getActiveNavigationKey("/cart", true, "orders")).toBe("cart");
    expect(getActiveNavigationKey("/orders", true, "orders")).toBe("support");
    expect(getActiveNavigationKey("/products/x", true, "product-detail")).toBe("categories");
    expect(getActiveNavigationKey("/contact", false, "contact")).toBe("contact");
  });

  it("adds a fourth support tab that owns the contact hub and its self-service pages", async () => {
    const { ORDER_BOTTOM_NAVIGATION, getBottomNavigation, BOTTOM_NAVIGATION: base } = await import("./routes");
    expect(ORDER_BOTTOM_NAVIGATION).toEqual([
      { key: "home", label: "Trang chủ", path: "/home" },
      { key: "categories", label: "Danh mục", path: "/categories" },
      { key: "cart", label: "Giỏ hàng", path: "/cart" },
      { key: "support", label: "Hỗ trợ", path: "/contact" },
    ]);
    expect(getBottomNavigation(true)).toBe(ORDER_BOTTOM_NAVIGATION);
    expect(getBottomNavigation(false)).toBe(base);
    expect(getActiveNavigationKey("/contact", true, "contact")).toBe("support");
    expect(getActiveNavigationKey("/help", true, "help")).toBe("support");
    expect(getActiveNavigationKey("/requests", true, "requests")).toBe("support");
    expect(getActiveNavigationKey("/help", false, "help")).toBe("");
  });
});
