/** Khách bật "Giảm chuyển động" trên máy thì mọi hiệu ứng trang trí đều tắt. */
export const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
