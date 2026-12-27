import { getOwnVariant } from "@/services/backend-public-mappers";
import { VariantDto } from "@/types/public-api";

import { visibleText } from "./catalogue-utils";

/**
 * Phiên bản đang chọn của một trang: mã khách vừa chọn, rồi tới mã của chính sản phẩm. Máy chủ xếp các mã cùng dòng theo thứ tự
 * bất kỳ nên không được lấy phần tử đầu danh sách. `sure: false`: có nhiều phiên bản mà không biết cái nào là của sản phẩm này.
 */
export const pickVariant = (variants: VariantDto[], productId: string, chosenId?: string | null): { variant: VariantDto | null; sure: boolean } => {
  if (!variants.length) return { variant: null, sure: true };
  const known = variants.find((variant) => variant.variant_id === chosenId) ?? getOwnVariant(variants, productId) ?? (variants.length === 1 ? variants[0] : null);
  return { variant: known ?? variants[0], sure: known !== null };
};

/** Tên trên nút chọn. Nhiều mã trùng nhãn ("BK" cho cả chục máy) thì ghi kèm mã, để khách phân biệt được. */
export const getVariantLabels = (variants: VariantDto[]): string[] => {
  const names = variants.map((variant, index) => visibleText(variant.variant_name) ?? visibleText(variant.primary_code) ?? `Phiên bản ${index + 1}`);
  if (new Set(names.map((name) => name.toLocaleLowerCase("vi"))).size === names.length) return names;
  return names.map((name, index) => {
    const code = visibleText(variants[index].primary_code);
    return !code || name.includes(code) ? name : `${code}, ${name}`;
  });
};
