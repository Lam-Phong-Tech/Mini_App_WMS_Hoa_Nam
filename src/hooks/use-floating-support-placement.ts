import { useLayoutEffect, useState } from "react";

/** Measure the active page's actual fixed footer, rather than assuming every
 * route has the same BottomNavigation (Detail has a different action bar). */
export const useFloatingSupportPlacement = (routeKey: string) => {
  const [placement, setPlacement] = useState({ bottom: 88, blocked: false });
  useLayoutEffect(() => {
    let frame = 0;
    const observed = new Set<Element>();
    const measure = () => {
      const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
      const pages = Array.from(document.querySelectorAll<HTMLElement>(".hn-page"));
      const activePage = pages.find((page) => !page.classList.contains("page-previous") && page.getBoundingClientRect().width > 0)
        ?? pages[pages.length - 1];
      let clearance = 0;
      document.querySelectorAll<HTMLElement>(".hn-bottom-navigation, .detail-template__conversion").forEach((footer) => {
        const rect = footer.getBoundingClientRect();
        const style = getComputedStyle(footer);
        if (rect.height && style.display !== "none" && style.visibility !== "hidden" && style.position === "fixed") {
          clearance = Math.max(clearance, viewportHeight - rect.top);
        }
        if (!observed.has(footer)) { resize.observe(footer); observed.add(footer); }
      });
      const blocked = Boolean(activePage?.classList.contains("hn-page--keyboard-open"))
        || Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"], [aria-modal="true"], .zaui-sheet-content')).some((dialog) => {
          const rect = dialog.getBoundingClientRect();
          const style = getComputedStyle(dialog);
          return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
        });
      const bottom = Math.max(16, clearance + 16);
      setPlacement((current) => current.bottom === bottom && current.blocked === blocked ? current : { bottom, blocked });
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); };
    const resize = new ResizeObserver(schedule);
    const mutations = new MutationObserver(schedule);
    // Ignore the portal itself; measure only the app's changing footer/modal.
    const app = document.getElementById("app");
    if (app) mutations.observe(app, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "aria-modal"] });
    window.addEventListener("resize", schedule);
    window.visualViewport?.addEventListener("resize", schedule);
    schedule();
    return () => { cancelAnimationFrame(frame); resize.disconnect(); mutations.disconnect(); window.removeEventListener("resize", schedule); window.visualViewport?.removeEventListener("resize", schedule); };
  }, [routeKey]);
  return placement;
};
