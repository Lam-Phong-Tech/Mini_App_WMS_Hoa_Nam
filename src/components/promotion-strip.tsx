import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@/motion/nav";

import { useCartActions } from "@/components/order-controls";
import { UiIcon } from "@/components/ui-icon";
import { useAppContext } from "@/state/app-context";
import { useOrderCart } from "@/state/order-context";
import { isApiSuccess, PromotionDto } from "@/types/public-api";

const formatEnd = (iso: string) => {
  // Vietnam calendar date of the real campaign end, as dd/mm.
  const vn = new Date(Date.parse(iso) + 7 * 3_600_000);
  return `${String(vn.getUTCDate()).padStart(2, "0")}/${String(vn.getUTCMonth() + 1).padStart(2, "0")}`;
};

/**
 * Home promotions (P10). Shows only running campaigns with their real end
 * date: no countdown timers and no invented scarcity. "Dùng mã" keeps the
 * code for checkout, where P11 checks it against the cart.
 */
export const PromotionStrip = () => {
  const { api } = useAppContext();
  const cart = useOrderCart();
  const actions = useCartActions();
  const navigate = useNavigate();
  const [promotions, setPromotions] = useState<PromotionDto[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const listRef = useRef<HTMLUListElement | null>(null);
  const enabled = Boolean(cart);
  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    api.getPromotions().then((response) => { if (active && isApiSuccess(response)) setPromotions(response.data); }, () => undefined);
    return () => { active = false; };
  }, [api, enabled]);
  useEffect(() => {
    const list = listRef.current;
    if (!list) return undefined;
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const first = list.firstElementChild as HTMLElement | null;
        if (!first) return;
        const step = first.offsetWidth + parseFloat(getComputedStyle(list).columnGap || "0");
        const atEnd = list.scrollLeft + list.clientWidth >= list.scrollWidth - 4;
        setActiveIndex(atEnd ? list.children.length - 1 : Math.round(list.scrollLeft / step));
      });
    };
    list.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      list.removeEventListener("scroll", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [promotions.length]);
  // Tự chạy: mỗi 4 giây sang ưu đãi kế tiếp (lặp vòng); nghỉ 6 giây sau khi
  // người dùng tự vuốt, và chỉ chạy khi khối đang hiện trên màn hình.
  const lastTouchRef = useRef(0);
  useEffect(() => {
    const list = listRef.current;
    if (!list || promotions.length < 2) return undefined;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return undefined;
    const touched = () => { lastTouchRef.current = Date.now(); };
    list.addEventListener("pointerdown", touched, { passive: true });
    list.addEventListener("touchstart", touched, { passive: true });
    let inView = true;
    const observer = typeof IntersectionObserver === "undefined" ? null
      : new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; }, { threshold: 0.5 });
    observer?.observe(list);
    const timer = window.setInterval(() => {
      if (!inView || document.visibilityState === "hidden" || Date.now() - lastTouchRef.current < 6000) return;
      if (list.scrollWidth <= list.clientWidth + 4) return;
      const first = list.firstElementChild as HTMLElement | null;
      if (!first) return;
      const step = first.offsetWidth + parseFloat(getComputedStyle(list).columnGap || "0");
      const atEnd = list.scrollLeft + list.clientWidth >= list.scrollWidth - 4;
      list.scrollTo({ left: atEnd ? 0 : list.scrollLeft + step, behavior: "smooth" });
    }, 4000);
    return () => {
      window.clearInterval(timer);
      observer?.disconnect();
      list.removeEventListener("pointerdown", touched);
      list.removeEventListener("touchstart", touched);
    };
  }, [promotions.length]);
  if (!cart || !actions || !promotions.length) return null;

  const scrollToCard = (index: number) => {
    const card = listRef.current?.children[index] as HTMLElement | undefined;
    card?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "start" });
  };

  const applyCode = (code: string) => {
    cart.setDraft({ ...cart.draft, voucher_code: code });
    actions.notify(cart.lines.length ? `Đã chọn mã ${code}. Mã được kiểm tra khi bạn đặt hàng.` : `Đã lưu mã ${code}. Chọn sản phẩm rồi đặt hàng để dùng mã.`, cart.lines.length > 0);
  };
  const open = (link: NonNullable<PromotionDto["link"]>) => {
    const query = new URLSearchParams();
    if (link.domain) query.set("domain", link.domain);
    if (link.category) query.set("category", link.category);
    if (link.q) query.set("q", link.q);
    navigate(`/products${query.toString() ? `?${query.toString()}` : ""}`, { animate: false });
  };

  return <section className="promo-strip" aria-labelledby="promo-strip-title">
    <div className="promo-strip__head">
      <span className="promo-strip__icon" aria-hidden="true"><UiIcon name="ticket" size={20} /></span>
      <div>
        <h2 id="promo-strip-title">Ưu đãi đang diễn ra</h2>
        <p>{promotions.length} chương trình · mã được kiểm tra khi đặt hàng</p>
      </div>
    </div>
    <ul className="promo-strip__list" ref={listRef}>
      {promotions.map((promotion) => {
        const selected = cart.draft.voucher_code === promotion.voucher_code && Boolean(promotion.voucher_code);
        return <li key={promotion.id} className={`promo-card promo-card--${promotion.tone}${selected ? " is-selected" : ""}`}>
          <div className="promo-card__stub" aria-hidden="true">
            <UiIcon name={promotion.voucher_code ? "ticket" : promotion.tone === "success" ? "truck" : "tag"} size={18} />
            <strong>{promotion.badge ?? "Ưu đãi"}</strong>
          </div>
          <div className="promo-card__body">
            <h3>{promotion.title}</h3>
            {promotion.subtitle ? <p>{promotion.subtitle}</p> : null}
            <div className="promo-card__foot">
              <small><UiIcon name="clock" size={12} />{promotion.ends_at ? `Đến hết ${formatEnd(promotion.ends_at)}` : "Áp dụng thường xuyên"}</small>
              {promotion.voucher_code
                ? <button type="button" aria-pressed={selected} onClick={() => applyCode(promotion.voucher_code as string)}>{selected ? <><UiIcon name="check" size={15} />Đã chọn {promotion.voucher_code}</> : <><UiIcon name="ticket" size={15} />Dùng mã {promotion.voucher_code}</>}</button>
                : promotion.link ? <button type="button" onClick={() => open(promotion.link as NonNullable<PromotionDto["link"]>)}>Xem sản phẩm <UiIcon name="arrowRight" size={15} /></button> : null}
            </div>
          </div>
        </li>;
      })}
    </ul>
    {promotions.length > 1 ? <div className="promo-strip__dots" role="tablist" aria-label="Chọn ưu đãi">
      {promotions.map((promotion, index) => <button key={promotion.id} type="button" role="tab" aria-selected={activeIndex === index}
        aria-label={`Ưu đãi ${index + 1}`} className={activeIndex === index ? "is-active" : undefined} onClick={() => scrollToCard(index)} />)}
    </div> : null}
  </section>;
};
