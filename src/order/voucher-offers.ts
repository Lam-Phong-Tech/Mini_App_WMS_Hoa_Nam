import type { PromotionDto, VoucherQuoteDto } from "@/types/public-api";

/** `failed`: chưa hỏi được máy chủ (mất mạng, lỗi 5xx), khác với mã bị từ chối có lý do. */
export type VoucherCheck = { quote: VoucherQuoteDto } | { reason: string; failed?: boolean };

export interface VoucherOffer {
  code: string;
  title: string;
  /** Chữ lớn bên trái vé: "−5%", "Miễn phí ship"… */
  badge: string;
  ends_at: string | null;
  quote: VoucherQuoteDto | null;
  /** Lý do chưa dùng được, lấy nguyên từ P11. */
  reason: string | null;
}

/** Số tiền khách bớt được, gồm cả phí giao được miễn. */
export const getVoucherSaving = (quote: Pick<VoucherQuoteDto, "discount" | "shipping_discount">): number => quote.discount + quote.shipping_discount;

/**
 * Mã chỉ miễn phí giao hàng. Đơn vốn không mất phí giao thì mã này không áp dụng được mà khách cũng không thiệt gì,
 * nên không bắt bỏ mã mới cho đặt. Chưa từng tính thử được mã thì dựa vào lý do máy chủ trả về.
 */
export const isShippingVoucher = (quote: Pick<VoucherQuoteDto, "discount" | "shipping_discount"> | null, reason = ""): boolean =>
  quote ? quote.discount === 0 && quote.shipping_discount > 0 : /giao hàng|phí giao|phí ship|freeship/iu.test(reason);

/** Chữ trên cuống vé: dấu trừ viết cùng kiểu với nhãn giảm giá trên thẻ sản phẩm, "Freeship" viết bằng tiếng Việt như mọi nơi khác. */
export const getOfferBadge = (badge: string | null | undefined, fallback: string): string =>
  badge?.trim().replace(/^-(?=\d)/, "−").replace(/^free\s*ship(ping)?$/i, "Miễn phí ship") || fallback;

/** Nhãn ngắn ("−5%") in cỡ lớn trên cuống vé; nhãn chữ ("Miễn phí ship") in cỡ thường cho vừa cuống. */
export const isShortBadge = (badge: string): boolean => badge.length <= 4;

/** Mã dùng được lên trước, giảm nhiều nhất đứng đầu; mã chưa dùng được xếp sau kèm lý do. Mã chưa hỏi được thì không xếp vào đâu cả, chỉ báo `failed`. */
export const buildVoucherOffers = (
  promotions: PromotionDto[],
  checks: ReadonlyMap<string, VoucherCheck>,
): { usable: VoucherOffer[]; blocked: VoucherOffer[]; failed: boolean } => {
  const offers: VoucherOffer[] = [];
  let failed = false;
  checks.forEach((check, code) => {
    if ("failed" in check && check.failed) { failed = true; return; }
    const promotion = promotions.find((item) => item.voucher_code === code);
    const quote = "quote" in check ? check.quote : null;
    offers.push({
      code,
      title: promotion?.title ?? quote?.title ?? code,
      badge: getOfferBadge(promotion?.badge, "Mã"),
      ends_at: quote?.ends_at ?? promotion?.ends_at ?? null,
      quote,
      reason: "reason" in check ? check.reason : null,
    });
  });
  return {
    usable: offers.filter((offer) => offer.quote).sort((a, b) => getVoucherSaving(b.quote!) - getVoucherSaving(a.quote!)),
    blocked: offers.filter((offer) => !offer.quote),
    failed,
  };
};
