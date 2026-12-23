import { visibleText } from "@/catalogue/catalogue-utils";
import type { ProductDetailDto } from "@/types/public-api";

const MAX_KEY_SPECS = 3;
const MAX_VALUE_LENGTH = 10;

/**
 * Tối đa ba thông số ngắn, có con số, để đọc lướt ngay dưới giá. Lấy nguyên giá
 * trị từ bảng thông số; ít hơn hai thông số thì không hiện hàng này.
 */
export const getKeySpecs = (groups: ProductDetailDto["spec_groups"]): Array<{ code: string; label: string; value: string }> => {
  const specs = (groups ?? []).flatMap((group) => group.items).flatMap((item) => {
    const label = visibleText(item.label);
    const text = visibleText(item.value);
    const unit = visibleText(item.unit);
    const value = text && unit ? `${text} ${unit}` : text;
    return label && value && value.length <= MAX_VALUE_LENGTH && /\d/.test(value) ? [{ code: item.code, label, value }] : [];
  }).slice(0, MAX_KEY_SPECS);
  return specs.length >= 2 ? specs : [];
};
