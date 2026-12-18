import type { gsap as GsapInstance } from "gsap";
import type { ScrollTrigger as ScrollTriggerType } from "gsap/ScrollTrigger";

export interface GsapBundle {
  gsap: typeof GsapInstance;
  ScrollTrigger: typeof ScrollTriggerType;
}

let loading: Promise<GsapBundle> | null = null;

/** Nạp GSAP + ScrollTrigger khi cần (tách khỏi gói khởi động của app). */
export const loadGsap = (): Promise<GsapBundle> => {
  loading ??= Promise.all([import("gsap"), import("gsap/ScrollTrigger")]).then(([core, scroll]) => {
    core.gsap.registerPlugin(scroll.ScrollTrigger);
    core.gsap.defaults({ ease: "power3.out", duration: 0.6 });
    return { gsap: core.gsap, ScrollTrigger: scroll.ScrollTrigger };
  });
  return loading;
};

export const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
