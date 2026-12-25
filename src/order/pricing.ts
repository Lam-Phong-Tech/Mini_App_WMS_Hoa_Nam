import { PriceTierDto } from "@/types/public-api";

/**
 * Quantity price breaks ("giá sỉ"). The customer always orders pieces; a tier
 * simply lowers the price per piece from `min_quantity` pieces up. Tiers come
 * from the mapper already sorted, cheaper as quantity grows.
 */
export const getTierPrice = (basePrice: number | null, tiers: PriceTierDto[] | null | undefined, quantity: number): number | null => {
  if (basePrice === null) return null;
  let price = basePrice;
  for (const tier of tiers ?? []) {
    if (quantity >= tier.min_quantity && tier.unit_price < price) price = tier.unit_price;
  }
  return price;
};

export interface NextTier {
  tier: PriceTierDto;
  /** Extra pieces needed to reach the tier. */
  missing: number;
  /** Money saved on the whole line once the tier is reached. */
  saving: number;
}

/** The next cheaper tier above `quantity`, or null when already at the best. */
export const getNextTier = (basePrice: number | null, tiers: PriceTierDto[] | null | undefined, quantity: number): NextTier | null => {
  if (basePrice === null || !tiers?.length) return null;
  const current = getTierPrice(basePrice, tiers, quantity) ?? basePrice;
  const tier = tiers.find((candidate) => candidate.min_quantity > quantity && candidate.unit_price < current);
  if (!tier) return null;
  return {
    tier,
    missing: tier.min_quantity - quantity,
    saving: (basePrice - tier.unit_price) * tier.min_quantity - (basePrice - current) * tier.min_quantity,
  };
};

/** Whole percent off, e.g. 1_290_000 vs 1_490_000 → 13. Null below 1%. */
export const getDiscountPercent = (price: number | null | undefined, reference: number | null | undefined): number | null => {
  if (typeof price !== "number" || typeof reference !== "number" || reference <= 0 || price >= reference) return null;
  const percent = Math.round((1 - price / reference) * 100);
  return percent >= 1 ? percent : null;
};

/** "Từ 20 chiếc" or "Từ 1 thùng (20 chiếc)" when the break is a whole carton. */
export const formatTierThreshold = (tier: PriceTierDto, unit: string, packSize?: number | null): string => {
  const piece = unit.toLocaleLowerCase("vi");
  const from = tier.min_quantity.toLocaleString("vi-VN");
  if (packSize && packSize >= 2 && tier.min_quantity % packSize === 0) {
    return `Từ ${(tier.min_quantity / packSize).toLocaleString("vi-VN")} thùng (${from} ${piece})`;
  }
  return `Từ ${from} ${piece}`;
};
