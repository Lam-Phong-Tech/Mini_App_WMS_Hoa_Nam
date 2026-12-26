import { getProductDisplayName } from "@/catalogue/catalogue-utils";
import { MACHINE_IMAGES, type MachineImageCode } from "@/catalogue/machine-images";
import type { CategoryDto, ProductCardDto } from "@/types/public-api";

export interface HomeJob {
  label: string;
  categoryCodes: readonly string[];
  image: MachineImageCode;
  homeCategory?: "CONCRETE";
  /** Ảnh máy dáng đứng, cần cao hơn mới cân với các ô khác. */
  tall?: boolean;
  /** Câu mở đầu của banner khi sản phẩm nổi bật thuộc nhóm này (hai dòng). */
  headline: readonly [string, string];
}

/**
 * "Hôm nay bạn làm gì?": khách chọn theo việc cần làm thay vì theo tên nhóm hàng.
 * Mỗi việc gắn với một danh mục thật; danh mục không có trong API thì thẻ không hiện.
 */
export const HOME_JOBS: readonly HomeJob[] = [
  { label: "Khoan bê\u00a0tông", categoryCodes: ["PT_CONCRETE", "DEV_CONCRETE"], image: "DCZC02-26", homeCategory: "CONCRETE", headline: ["Khoan bê\u00a0tông,", "chắc từng mũi."] },
  { label: "Siết bu\u00a0lông", categoryCodes: ["PT_IMPACT"], image: "DCPB968", headline: ["Siết chặt", "mọi bu\u00a0lông."] },
  { label: "Khoan, bắt\u00a0vít", categoryCodes: ["PT_DRILL_DRIVER", "DEV_DRILL_FASTEN"], image: "DCPL2045", tall: true, headline: ["Bắt vít gọn", "trong một tay."] },
  { label: "Cưa, cắt", categoryCodes: ["PT_SAW", "DEV_CUTTING"], image: "DCMY125", headline: ["Đường cắt thẳng,", "việc xong nhanh."] },
  { label: "Mài, đánh\u00a0bóng", categoryCodes: ["PT_GRINDING", "DEV_GRINDING"], image: "DCSM03-100", headline: ["Mài phẳng", "mọi mối hàn."] },
  { label: "Đo đạc", categoryCodes: ["PT_MEASURE_LIGHT", "DEV_MEASURING"], image: "DDF07-100", tall: true, headline: ["Đo chuẩn", "trong một chạm."] },
  { label: "Làm vườn", categoryCodes: ["PT_GARDEN", "DEV_GARDEN"], image: "DCPR16351", headline: ["Tỉa cành", "nhẹ tay hơn."] },
  { label: "Vặn cờ\u00a0lê", categoryCodes: ["WRENCHES", "DEV_WRENCH"], image: "D051612B", headline: ["Đủ cỡ cờ lê", "trong một bộ."] },
];

const DEFAULT_HEADLINE: readonly [string, string] = ["Đúng dụng cụ,", "tốt công việc."];

/** Tên máy nói rõ việc hơn mã nhóm: nhóm "Khoan, siết vít" của dữ liệu thật có cả máy khoan búa. */
export const getStageHeadline = (product: ProductCardDto): readonly string[] => {
  if (/khoan búa|khoan bê tông|đầm búa/iu.test(product.name ?? "")) return /pin|không dây/iu.test(product.name) ? ["Khoan bê\u00a0tông,", "không cần dây."] : ["Khoan bê\u00a0tông,", "chắc từng mũi."];
  return HOME_JOBS.find((job) => job.categoryCodes.includes(product.category.code))?.headline ?? DEFAULT_HEADLINE;
};

/** Máy lên banner kèm câu mở đầu: mỗi loại việc một máy trước, câu đã dùng rồi thì máy sau hiện tên của nó. */
export const getHeroSlides = (products: ProductCardDto[], limit: number): Array<{ product: ProductCardDto; headline: readonly string[] }> => {
  const used = new Set<string>();
  const fresh: Array<{ product: ProductCardDto; headline: readonly string[] }> = [];
  const repeated: typeof fresh = [];
  for (const product of products) {
    const headline = getStageHeadline(product);
    if (used.has(headline.join(" "))) repeated.push({ product, headline: [getProductDisplayName(product) ?? product.name] });
    else { used.add(headline.join(" ")); fresh.push({ product, headline }); }
  }
  return [...fresh, ...repeated].slice(0, limit);
};

/** Chỉ giữ những việc có danh mục thật đang hiển thị. */
export const getVisibleHomeJobs = (categories: Iterable<CategoryDto>): Array<HomeJob & { category: CategoryDto }> => {
  const byCode = new Map(Array.from(categories, (category) => [category.code, category]));
  return HOME_JOBS.flatMap((job) => {
    const category = job.categoryCodes.map((code) => byCode.get(code)).find(Boolean);
    return category ? [{ ...job, category }] : [];
  });
};

/** Ảnh cho những danh mục không nằm trong "Hôm nay bạn làm gì?" nhưng có máy thật trong bộ ảnh đóng gói. */
const EXTRA_CATEGORY_IMAGES: Readonly<Record<string, MachineImageCode>> = {
  DEV_FASTENING: "D020501", DEV_HAND_MEASURING: "D130109", MEASURING_TOOLS: "D130109", DEV_WALL_FINISHING: "D211508",
};

/** Ảnh máy thật đại diện cho một danh mục; không có thì trang Danh mục dùng biểu tượng. */
export const getCategoryImage = (code: string): string | null => {
  const image = HOME_JOBS.find((job) => job.categoryCodes.includes(code))?.image ?? EXTRA_CATEGORY_IMAGES[code];
  return image ? MACHINE_IMAGES[image] : null;
};
