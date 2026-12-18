import { loadGsap, prefersReducedMotion } from "./gsap";

/**
 * "Bay vào giỏ" (GSAP): một bản sao ảnh sản phẩm bay theo đường cong tới
 * biểu tượng giỏ hàng, rồi biểu tượng nảy lên. Chỉ là hiệu ứng trang trí,
 * không ảnh hưởng thao tác thêm vào giỏ.
 */
export const flyToCart = (source: Element | null | undefined): void => {
  if (!source || prefersReducedMotion()) return;
  const target = document.querySelector<HTMLElement>("[data-cart-target]");
  const image = source instanceof HTMLImageElement ? source : source.querySelector("img");
  if (!target || !image) return;

  const from = image.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  if (!from.width || !to.width) return;

  const size = Math.min(from.width, from.height, 120);
  const ghost = document.createElement("div");
  ghost.className = "fly-to-cart";
  ghost.setAttribute("aria-hidden", "true");
  Object.assign(ghost.style, {
    left: `${from.left + from.width / 2 - size / 2}px`,
    top: `${from.top + from.height / 2 - size / 2}px`,
    width: `${size}px`,
    height: `${size}px`,
  });
  const clone = image.cloneNode(true) as HTMLImageElement;
  clone.removeAttribute("style");
  clone.className = "";
  ghost.appendChild(clone);
  document.body.appendChild(ghost);

  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height / 2 - (from.top + from.height / 2);

  void loadGsap().then(({ gsap }) => {
    const timeline = gsap.timeline({ onComplete: () => ghost.remove() });
    timeline
      .fromTo(ghost, { scale: 0.6, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 0.18, ease: "back.out(2)" })
      .to(ghost, { x: dx, duration: 0.7, ease: "power1.inOut" })
      .to(ghost, { y: Math.min(-60, dy * 0.15), duration: 0.28, ease: "power2.out" }, "<")
      .to(ghost, { y: dy, duration: 0.42, ease: "power2.in" }, ">")
      .to(ghost, { scale: 0.18, autoAlpha: 0.7, duration: 0.7, ease: "power2.in" }, "<-0.28")
      .fromTo(target, { scale: 1 }, { scale: 1.22, duration: 0.14, yoyo: true, repeat: 1, ease: "power2.out", clearProps: "transform" });
  }).catch(() => ghost.remove());
};
