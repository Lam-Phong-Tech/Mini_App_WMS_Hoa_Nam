import { useEffect, useState } from "react";
import { useNavigate } from "@/motion/nav";

import { AutoCarousel } from "@/components/auto-carousel";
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
  const enabled = Boolean(cart);
  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    api.getPromotions().then((response) => { if (active && isApiSuccess(response)) setPromotions(response.data); }, () => undefined);
    return () => { active = false; };
  }, [api, enabled]);
  if (!cart || !actions || !promotions.length) return null;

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
    <div className="promo-strip__head"><h2 id="promo-strip-title">Ưu đãi đang diễn ra</h2></div>
    <AutoCarousel className="offer-carousel" label="Ưu đãi đang diễn ra" slides={promotions.map((promotion) => {
      const code = promotion.voucher_code;
      const selected = Boolean(code) && cart.draft.voucher_code === code;
      return { key: promotion.id, label: promotion.title, render: () => <article className={`offer-card offer-card--${promotion.tone}${selected ? " is-selected" : ""}`}>
        <div className="offer-card__stub" aria-hidden="true"><strong>{promotion.badge ?? "Ưu đãi"}</strong></div>
        <div className="offer-card__body">
          <h3>{promotion.title}</h3>
          {promotion.subtitle ? <p>{promotion.subtitle}</p> : null}
          <small>{promotion.ends_at ? `Đến hết ${formatEnd(promotion.ends_at)}` : "Áp dụng thường xuyên"}</small>
          {code
            ? <button type="button" aria-pressed={selected} onClick={() => applyCode(code)}>{selected ? <UiIcon name="check" size={18} /> : null}{selected ? `Đã chọn ${code}` : `Dùng mã ${code}`}</button>
            : promotion.link ? <button type="button" onClick={() => open(promotion.link as NonNullable<PromotionDto["link"]>)}>Xem sản phẩm <UiIcon name="arrowRight" size={18} /></button> : null}
        </div>
      </article> };
    })} />
  </section>;
};
