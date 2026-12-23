/**
 * Ảnh máy thật đã tách nền, đóng gói cùng app (public/machines). Dùng cho thẻ
 * "Hôm nay bạn làm gì?" ở trang chủ và cho dữ liệu mẫu; sản phẩm thật vẫn lấy
 * ảnh từ máy chủ. Mỗi đường dẫn là một chuỗi nguyên vẹn để bản xem thử một tệp
 * (scripts/build-web-preview.mjs) thay được bằng ảnh nhúng.
 */
export const MACHINE_IMAGES = {
  DCPB968: `${import.meta.env.BASE_URL}machines/DCPB968.webp`,
  DCPL2045: `${import.meta.env.BASE_URL}machines/DCPL2045.webp`,
  "DCZC02-26": `${import.meta.env.BASE_URL}machines/DCZC02-26.webp`,
  "DCSM03-100": `${import.meta.env.BASE_URL}machines/DCSM03-100.webp`,
  DCMY125: `${import.meta.env.BASE_URL}machines/DCMY125.webp`,
  "DDF07-100": `${import.meta.env.BASE_URL}machines/DDF07-100.webp`,
  DCPR16351: `${import.meta.env.BASE_URL}machines/DCPR16351.webp`,
  "DJZ03-6": `${import.meta.env.BASE_URL}machines/DJZ03-6.webp`,
  "DZC05-26B": `${import.meta.env.BASE_URL}machines/DZC05-26B.webp`,
  D053808: `${import.meta.env.BASE_URL}machines/D053808.webp`,
  D020501: `${import.meta.env.BASE_URL}machines/D020501.webp`,
  D130109: `${import.meta.env.BASE_URL}machines/D130109.webp`,
  D211508: `${import.meta.env.BASE_URL}machines/D211508.webp`,
} as const;

export type MachineImageCode = keyof typeof MACHINE_IMAGES;

/**
 * Ảnh đóng gói cùng app luôn đã tách nền nên đặt thẳng lên nền tối được. Ảnh từ
 * máy chủ là JPG nền trắng: phải nằm trong khung trắng, nếu không sẽ lộ ô vuông.
 */
export const isCutoutImage = (url: string | null | undefined): boolean =>
  Boolean(url && (/^\.?\/(?!\/)/.test(url) || url.startsWith("data:image/webp") || url.startsWith("data:image/png")));
