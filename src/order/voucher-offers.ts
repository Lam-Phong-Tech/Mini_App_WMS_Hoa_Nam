import type { PromotionDto, VoucherQuoteDto } from "@/types/public-api";

export type VoucherCheck = { quote: VoucherQuoteDto } | { reason: string };

export interface VoucherOffer {
  code: string;
  title: string;
  /** Chữ lớn bên trái vé: "-5%", "Ship"… */
  badge: string;
  ends_at: string | null;
  quote: VoucherQuoteDto | null;
  /** Lý do chưa dùng được, lấy nguyên từ P11. */
  reason: string | null;
}

/** Số tiền khách bớt được, gồm cả phí giao được miễn. */
export const getVoucherSaving = (quote: Pick<VoucherQuoteDto, "discount" | "shipping_discount">): number => quote.discount + quote.shipping_discount;

/** Mã dùng được lên trước, giảm nhiều nhất đứng đầu; mã chưa dùng được xếp sau kèm lý do. */
export const buildVoucherOffers = (
  promotions: PromotionDto[],
  checks: ReadonlyMap<string, VoucherCheck>,
): { usable: VoucherOffer[]; blocked: VoucherOffer[] } => {
  const offers: VoucherOffer[] = [];
  checks.forEach((check, code) => {
    const promotion = promotions.find((item) => item.voucher_code === code);
    const quote = "quote" in check ? check.quote : null;
    offers.push({
      code,
      title: promotion?.title ?? quote?.title ?? code,
      badge: promotion?.badge?.replace(/^freeship$/i, "Ship") ?? "Mã",
      ends_at: quote?.ends_at ?? promotion?.ends_at ?? null,
      quote,
      reason: "reason" in check ? check.reason : null,
    });
  });
  return {
    usable: offers.filter((offer) => offer.quote).sort((a, b) => getVoucherSaving(b.quote!) - getVoucherSaving(a.quote!)),
    blocked: offers.filter((offer) => !offer.quote),
  };
};
