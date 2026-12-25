import { useEffect, useState } from "react";
import { useNavigate } from "@/motion/nav";

import { keepUnits } from "@/catalogue/catalogue-utils";
import { AutoCarousel } from "@/components/auto-carousel";
import { useCartActions } from "@/components/order-controls";
import { UiIcon, UiIconName } from "@/components/ui-icon";
import { getOfferBadge, isShortBadge } from "@/order/voucher-offers";
import { useAppContext } from "@/state/app-context";
import { useOrderCart } from "@/state/order-context";
import { isApiSuccess, PromotionDto } from "@/types/public-api";

const formatEnd = (iso: string) => {
  // Vietnam calendar date of the real campaign end, as dd/mm.
  const vn = new Date(Date.parse(iso) + 7 * 3_600_000);
  return `${String(vn.getUTCDate()).padStart(2, "0")}/${String(vn.getUTCMonth() + 1).padStart(2, "0")}`;
};

const OFFER_ICONS: Record<PromotionDto["tone"], UiIconName> = { primary: "ticket", warm: "package", success: "truck" };

/**
 * Home promotions (P10). Shows only running campaigns with their real end
 * date: no countdown timers and no invented scarcity. "Dùng mã" keeps the
 * code for checkout, where P11 checks it against the cart; tapping again drops it.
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

  const toggleCode = (code: string, selected: boolean) => {
    cart.setDraft({ ...cart.draft, voucher_code: selected ? "" : code });
    actions.notify(selected ? `Đã bỏ mã ${code}` : `Đã chọn mã ${code}. Mã sẽ dùng khi đặt hàng.`, false);
  };
  const open = (link: NonNullable<PromotionDto["link"]>) => {
    const query = new URLSearchParams();
    if (link.domain) query.set("domain", link.domain);
    if (link.category) query.set("category", link.category);
    if (link.q) query.set("q", link.q);
    navigate(`/products${query.toString() ? `?${query.toString()}` : ""}`, { animate: false });
  };

  return <section className="offer-strip" aria-labelledby="offer-strip-title">
    <h2 id="offer-strip-title">Ưu đãi đang diễn ra</h2>
    <AutoCarousel className="offer-rail" align="start" label="Ưu đãi đang diễn ra" slides={promotions.map((promotion) => {
      const code = promotion.voucher_code;
      const selected = Boolean(code) && cart.draft.voucher_code === code;
      const badge = getOfferBadge(promotion.badge, "Ưu đãi");
      return { key: promotion.id, label: promotion.title, render: () => <article className={`offer-ticket${selected ? " is-selected" : ""}`}>
        {/* Cuống vé rộng theo chữ dài nhất trong nhãn, nên nhãn nào cũng nằm gọn bên trong. */}
        <div className="offer-ticket__stub" aria-hidden="true"><UiIcon name={OFFER_ICONS[promotion.tone]} size={20} /><strong className={isShortBadge(badge) ? "is-short" : undefined}>{badge}</strong></div>
        <div className="offer-ticket__body">
          <h3>{keepUnits(promotion.title)}</h3>
          {promotion.subtitle ? <p>{keepUnits(promotion.subtitle)}</p> : null}
          <div className="offer-ticket__foot">
            <small>{promotion.ends_at ? `Đến\u00a0${formatEnd(promotion.ends_at)}` : "Thường xuyên"}</small>
            {code
              ? <button type="button" aria-pressed={selected} aria-label={selected ? `Đã chọn mã ${code}, bấm để bỏ` : `Dùng mã ${code}`} onClick={() => toggleCode(code, selected)}><span>{selected ? "Đã chọn" : "Dùng mã"}</span></button>
              : promotion.link ? <button type="button" aria-label={`Xem hàng: ${promotion.title}`} onClick={() => open(promotion.link as NonNullable<PromotionDto["link"]>)}><span>Xem hàng</span></button> : null}
          </div>
        </div>
      </article> };
    })} />
  </section>;
};
