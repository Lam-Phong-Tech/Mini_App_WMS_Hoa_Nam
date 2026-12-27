import { useCallback, useEffect } from "react";
import { flushSync } from "react-dom";
import { useNavigate as useZmpNavigate } from "zmp-ui";

import { runNavigation } from "./back-guard";
import { prefersReducedMotion } from "./reduced-motion";
import { DOUBLE_TAP_MS } from "./tap-guard";

export type NavDirection = "forward" | "back" | "fade";

/** Trang gốc của thanh tab: đổi qua lại chỉ mờ dần, không trượt. */
const TAB_ROOTS = new Set(["/", "/home", "/categories", "/cart", "/contact"]);
/** Luồng đặt hàng đi theo bước dù đường dẫn cùng độ sâu. */
const STEP_RANK: Record<string, number> = { "/cart": 0, "/checkout": 1 };

export const navDepth = (path: string): number => {
  const clean = (path.split(/[?#]/)[0] || "/").replace(/\/+$/, "") || "/";
  if (clean in STEP_RANK) return STEP_RANK[clean];
  if (TAB_ROOTS.has(clean)) return 0;
  return clean.split("/").filter(Boolean).length;
};

/** Đi sâu hơn thì trượt tới, về nông hơn thì trượt lui, ngang hàng thì mờ dần. */
export const navDirection = (from: string, to: string | number): NavDirection => {
  if (typeof to === "number") return to < 0 ? "back" : "forward";
  const delta = navDepth(to) - navDepth(from);
  return delta > 0 ? "forward" : delta < 0 ? "back" : "fade";
};

let currentPath = "/";
let currentKey = "";
/** AppShell báo đường dẫn đang mở (bản xem thử dùng router trong bộ nhớ nên không đọc được từ `window.location`). */
export const setNavPath = (path: string, key = ""): void => { currentPath = path; currentKey = key; };
/** Lượt mở màn đang hiện (`location.key`): bấm Quay lại thì về đúng khóa cũ, mở mới thì khóa mới. */
export const getNavKey = (): string => `${currentPath}#${currentKey}`;

type TransitionDocument = Document & { startViewTransition?: (update: () => void) => { ready: Promise<void>; finished: Promise<void> } };

let active = false;
/** Trang mới không tự mờ dần lần nữa khi trình duyệt đang chạy chuyển cảnh. */
export const isNavTransitionActive = (): boolean => active;

let lastBackAt = -Infinity;
const nowMs = (): number => (typeof performance === "undefined" ? Date.now() : performance.now());
/** Ghi nhận một lần quay lại (nút trong app, nút Back của máy hoặc của Zalo). */
export const markNavBack = (): void => { lastBackAt = nowMs(); };
/**
 * Vừa quay lại trang trước trong `withinMs` gần đây: nội dung khách đã xem phải hiện ngay,
 * không chạy lại hiệu ứng hiện dần (trông như màn hình chớp).
 */
export const isReturningFromBack = (withinMs = 900): boolean => nowMs() - lastBackAt < withinMs;

interface HeroPreview { slug: string; src: string; name: string }
let hero: HeroPreview | null = null;
/** Ảnh và tên của thẻ vừa bấm: trang chi tiết hiện ngay trong lúc chờ dữ liệu. */
export const getHeroPreview = (slug: string | undefined): HeroPreview | null => (hero && hero.slug === slug ? hero : null);

export const runNavTransition = (direction: NavDirection, update: () => void, source?: Element | null, preview?: HeroPreview): void => {
  const doc = typeof document === "undefined" ? null : (document as TransitionDocument);
  if (preview) hero = preview;
  if (direction === "back") markNavBack();
  if (!doc?.startViewTransition || prefersReducedMotion() || active) { update(); return; }
  const image = source instanceof HTMLElement ? (source.querySelector<HTMLElement>("img") ?? source) : null;
  const root = doc.documentElement;
  root.dataset.nav = image ? "hero" : direction;
  if (image) image.style.viewTransitionName = "hn-hero";
  active = true;
  const done = () => { active = false; delete root.dataset.nav; if (image) image.style.viewTransitionName = ""; };
  try {
    const transition = doc.startViewTransition(() => { flushSync(update); });
    // Trình duyệt bỏ hiệu ứng (trang ẩn, chuyển tiếp quá nhanh) thì `ready` cũng hỏng: màn mới vẫn hiện, không phải lỗi.
    transition.ready.catch(() => undefined);
    transition.finished.then(done, done);
  } catch { done(); update(); }
};

/** Trình duyệt tự chạy chuyển cảnh (hoặc máy bật giảm chuyển động) thì khung trang của zmp-ui không trượt thêm lần nữa. */
const zmpSlides = (): boolean =>
  typeof document !== "undefined" && !(document as TransitionDocument).startViewTransition && !prefersReducedMotion();

type ZmpNavigate = ReturnType<typeof useZmpNavigate>;
export interface AppNavigate extends ZmpNavigate {
  /** Mở trang chi tiết với ảnh thẻ "bay" thành ảnh lớn. */
  hero: (to: string, source: Element | null, preview: HeroPreview) => void;
}

/**
 * `useNavigate` của zmp-ui kèm chuyển cảnh trượt theo hướng đi (View Transitions; máy cũ lùi về mờ dần).
 * Đi qua `runNavigation` để bước lịch sử thừa của tấm đang mở không nằm kẹt giữa hai trang.
 */
export const useNavigate = (): AppNavigate => {
  const navigate = useZmpNavigate();
  return useCallback(Object.assign(
    ((to: never, options?: { replace?: boolean }) => runNavigation(
      typeof to === "number" ? "back" : options?.replace ? "replace" : "push",
      (overGuard) => runNavTransition(
        options?.replace ? "fade" : navDirection(currentPath, to),
        () => (navigate as (to: never, options?: object) => void)(to, overGuard ? { ...options, replace: true }
          : typeof to === "number" ? { animate: zmpSlides(), ...options } : options),
      ),
    )) as ZmpNavigate,
    { hero: (to: string, source: Element | null, preview: HeroPreview) => runNavigation("push", (overGuard) =>
      runNavTransition("forward", () => navigate(to, { animate: false, replace: overGuard }), source, preview)) },
  ), [navigate]) as AppNavigate;
};

let lastBackTapAt = -Infinity;
/** Chạm đúp nút "Quay lại" là một lần quay lại: cú thứ hai tới khi trang cũ chưa kịp đi thì bỏ qua, không lùi hai trang. */
export const isRepeatedBack = (at: number): boolean => {
  if (at - lastBackTapAt < DOUBLE_TAP_MS) return true;
  lastBackTapAt = at;
  return false;
};

/**
 * Nút "Quay lại" trên đầu trang: về đúng màn vừa rời; mở thẳng bằng liên kết thì `fallback` thay chỗ trang này (không
 * chồng thêm một bước, nếu không nút Back của máy cứ đưa khách qua lại giữa hai trang).
 */
export const useBack = (fallback: string): (() => void) => {
  const navigate = useNavigate();
  return useCallback(() => {
    if (isRepeatedBack(nowMs())) return;
    const index = (typeof window === "undefined" ? null : window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (index > 0) navigate(-1);
    else navigate(fallback, { animate: false, replace: true });
  }, [fallback, navigate]);
};

/**
 * Đổi phần `?…` của trang đang mở (bộ lọc, từ khóa đang gõ). Không chạy chuyển cảnh, không thêm bước lịch sử:
 * nút Back của máy rời trang ngay, còn quay lại từ trang sản phẩm thì bộ lọc và từ khóa vẫn còn.
 */
export const useReplaceSearch = (): ((path: string) => void) => {
  const navigate = useZmpNavigate();
  return useCallback((path) => runNavigation("replace", () => {
    searchReplaced = true;
    navigate(path, { replace: true, animate: false });
  }), [navigate]);
};

let quietEntry = true;
/**
 * Màn đầu tiên của app, và màn mở ra sau khi đổi địa chỉ ngầm, phải hiện ngay: mờ dần từ nền trắng
 * trên banner tối trông như app chớp một cái lúc mở.
 */
export const takeQuietEntry = (): boolean => { const value = quietEntry; quietEntry = false; return value; };

/** Chuyển địa chỉ ngay khi màn mở ra: không chuyển cảnh, không thêm bước lịch sử. */
export const useRedirect = (path: string): void => {
  const navigate = useZmpNavigate();
  useEffect(() => { quietEntry = true; navigate(path, { replace: true, animate: false }); }, [navigate, path]);
};

let searchReplaced = false;
/** Đường dẫn vừa đổi do chính màn đang mở (lọc, gõ từ khóa): trang giữ nguyên chỗ khách đang xem. */
export const takeSearchReplaced = (): boolean => { const value = searchReplaced; searchReplaced = false; return value; };

/** Mở màn Tìm kiếm với con trỏ đặt sẵn trong ô: khách vừa chạm vào ô tìm hoặc kính lúp là để gõ. */
export const useOpenSearch = (): (() => void) => {
  const navigate = useNavigate();
  return useCallback(() => navigate("/search", { animate: false, state: { focus: true } }), [navigate]);
};
