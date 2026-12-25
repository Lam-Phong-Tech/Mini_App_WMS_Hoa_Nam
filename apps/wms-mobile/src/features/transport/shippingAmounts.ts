/** VND amounts only. The server's limits/capabilities remain authoritative. */
export type ShippingDiscountKind = 'PERCENT' | 'AMOUNT';
export interface ShippingAmountInput {
  fee: string;
  discountKind: ShippingDiscountKind;
  discount: string;
}
export interface ShippingAmounts {
  feeVnd: number;
  discountKind: ShippingDiscountKind;
  /** PERCENT uses basis points: 100 = 1%; AMOUNT uses integer VND. */
  discountValue: number;
  discountVnd: number;
  netFeeVnd: number;
}
export type ShippingAmountResult =
  | {valid: true; amounts: ShippingAmounts; errors: Record<string, never>}
  | {valid: false; amounts: null; errors: Partial<Record<'fee' | 'discount', string>>};

function wholeVnd(raw: string): number | null {
  const text = raw.trim();
  if (!/^\d+$/.test(text)) return null;
  const value = Number(text);
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}
export function percentBasisPoints(raw: string): number | null {
  const parts = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(raw.trim());
  if (!parts) return null;
  const whole = Number(parts[1]);
  if (!Number.isSafeInteger(whole) || whole > 100) return null;
  const value = whole * 100 + Number((parts[2] ?? '').padEnd(2, '0'));
  return value <= 10000 ? value : null;
}
/** Avoid fee * basisPoints overflowing the safe integer range. HALF_UP to 1 VND. */
function percentageDiscount(fee: number, basisPoints: number): number {
  return Math.floor(fee / 10000) * basisPoints +
    Math.floor(((fee % 10000) * basisPoints + 5000) / 10000);
}
export function shippingAmounts(input: ShippingAmountInput, maxFeeVnd: number): ShippingAmountResult {
  if (!Number.isSafeInteger(maxFeeVnd) || maxFeeVnd < 0)
    return {valid: false, amounts: null, errors: {fee: 'Chưa xác minh giới hạn phí vận chuyển.'}};
  const fee = wholeVnd(input.fee), errors: Partial<Record<'fee' | 'discount', string>> = {};
  if (fee === null || fee > maxFeeVnd)
    errors.fee = 'Phí vận chuyển phải là số nguyên VND trong giới hạn cho phép.';
  let value: number | null = null;
  if (input.discountKind === 'PERCENT') {
    value = percentBasisPoints(input.discount);
    if (value === null) errors.discount = 'Chiết khấu từ 0 đến 100%, tối đa hai số thập phân.';
  } else if (input.discountKind === 'AMOUNT') {
    value = wholeVnd(input.discount);
    if (value === null || (fee !== null && value > fee))
      errors.discount = 'Số tiền giảm phải là số nguyên VND và không vượt phí vận chuyển.';
  } else errors.discount = 'Chọn loại chiết khấu hợp lệ.';
  if (fee === null || value === null || Object.keys(errors).length)
    return {valid: false, amounts: null, errors};
  const discountVnd = input.discountKind === 'PERCENT' ? percentageDiscount(fee, value) : value;
  return {valid: true, errors: {}, amounts: {
    feeVnd: fee, discountKind: input.discountKind, discountValue: value,
    discountVnd, netFeeVnd: fee - discountVnd,
  }};
}
