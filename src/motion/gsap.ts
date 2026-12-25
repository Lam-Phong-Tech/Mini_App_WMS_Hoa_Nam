import type { gsap as GsapInstance } from "gsap";

export interface GsapBundle {
  gsap: typeof GsapInstance;
}

let loading: Promise<GsapBundle> | null = null;

/** Nạp GSAP khi cần (ảnh bay vào giỏ), tách khỏi gói khởi động của app. */
export const loadGsap = (): Promise<GsapBundle> => {
  loading ??= import("gsap").then(({ gsap }) => {
    gsap.defaults({ ease: "power3.out", duration: 0.6 });
    return { gsap };
  });
  return loading;
};

export const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
