import { visibleText } from "@/catalogue/catalogue-utils";
import { ProductDetailDto } from "@/types/public-api";

/** Đầu dòng dạng "1. …", "2) …", "- …". Phải có chữ ngay sau dấu chấm: "1.5kW" là con số, không phải số thứ tự. */
const BULLET = /^\s*(?:[-•*]\s*|\d+[.)](?=\s|\p{L})\s*)/u;
const tidy = (line: string): string => {
  const text = line.replace(BULLET, "").trim();
  const open = /v\.v\.$/u.test(text) ? text : text.replace(/[\s.;]+$/u, "");
  return open.charAt(0).toLocaleUpperCase("vi") + open.slice(1);
};

/** Mô tả của máy chủ là nhiều ý nối bằng ";" (mỗi ý một dòng sau khi chuyển đổi): tách thành danh sách, ý nào cũng viết hoa đầu câu, không ý nào lẻ dấu chấm. */
export const splitHighlights = (text: string | null | undefined): string[] =>
  (visibleText(text)?.split(/\r?\n+/) ?? []).map(tidy).filter(Boolean);

/** Tên nhóm hàng đi kèm trong danh sách đặc điểm: khách đã thấy ở bảng thông tin, không phải ưu điểm của máy. */
const GROUP_LABELS = new Set(["máy công cụ", "dụng cụ điện", "dụng cụ cầm tay", "phụ kiện"]);

export const getProductTraits = (product: Pick<ProductDetailDto, "features" | "category">): string[] => {
  const category = visibleText(product.category.display_name)?.toLocaleLowerCase("vi");
  const labels = (product.features ?? []).map((feature) => visibleText(feature.label))
    .filter((label): label is string => label !== null && !GROUP_LABELS.has(label.toLocaleLowerCase("vi")) && label.toLocaleLowerCase("vi") !== category);
  return Array.from(new Set(labels));
};
