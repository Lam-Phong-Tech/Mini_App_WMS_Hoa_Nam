/**
 * Ảnh máy thật đã tách nền, đóng gói cùng app (public/machines). Dùng cho thẻ
 * "Hôm nay bạn làm gì?" ở trang chủ và cho dữ liệu mẫu; sản phẩm thật vẫn lấy
 * ảnh từ máy chủ. Mỗi đường dẫn là một chuỗi nguyên vẹn để bản xem thử một tệp
 * (scripts/build-web-preview.mjs) thay được bằng ảnh nhúng.
 *
 * Trong Zalo thật, trang nằm ở h5.zdn.vn/zapps/<app> còn tệp đóng gói nằm ở
 * h5.zadn.vn/zapps/<app>/<bản>/: đường dẫn "./machines/…" tính theo trang là 404.
 * Vì vậy bản phát hành tính theo vị trí tệp mã (luôn nằm trong assets/).
 */
const moduleUrl = import.meta.url;
export const resolvePackagedAsset = (path: string, scriptUrl: string): string =>
  path.startsWith("./") ? new URL(`../${path.slice(2)}`, scriptUrl).href : path;

const packaged = {
  DCPB968: `${import.meta.env.BASE_URL}machines/DCPB968.webp`,
  DCPL2045: `${import.meta.env.BASE_URL}machines/DCPL2045.webp`,
  "DCZC02-26": `${import.meta.env.BASE_URL}machines/DCZC02-26.webp`,
  "DCSM03-100": `${import.meta.env.BASE_URL}machines/DCSM03-100.webp`,
  DCMY125: `${import.meta.env.BASE_URL}machines/DCMY125.webp`,
  "DDF07-100": `${import.meta.env.BASE_URL}machines/DDF07-100.webp`,
  DCPR16351: `${import.meta.env.BASE_URL}machines/DCPR16351.webp`,
  "DJZ03-6": `${import.meta.env.BASE_URL}machines/DJZ03-6.webp`,
  "DZC05-26B": `${import.meta.env.BASE_URL}machines/DZC05-26B.webp`,
  D051612B: `${import.meta.env.BASE_URL}machines/D051612B.webp`,
  D020501: `${import.meta.env.BASE_URL}machines/D020501.webp`,
  D130109: `${import.meta.env.BASE_URL}machines/D130109.webp`,
  D211508: `${import.meta.env.BASE_URL}machines/D211508.webp`,
} as const;

export type MachineImageCode = keyof typeof packaged;

export const MACHINE_IMAGES = Object.fromEntries(
  Object.entries(packaged).map(([code, path]) => [code, resolvePackagedAsset(path, moduleUrl)]),
) as Record<MachineImageCode, string>;

const packagedUrls = new Set(Object.values(MACHINE_IMAGES));
export const isPackagedImage = (url: string): boolean => packagedUrls.has(url);

/**
 * Ảnh đóng gói cùng app luôn đã tách nền nên đặt thẳng lên nền tối được. Ảnh từ
 * máy chủ là JPG nền trắng: phải nằm trong khung trắng, nếu không sẽ lộ ô vuông.
 */
export const isCutoutImage = (url: string | null | undefined): boolean =>
  Boolean(url && (isPackagedImage(url) || /^\.?\/(?!\/)/.test(url) || url.startsWith("data:image/webp") || url.startsWith("data:image/png")));
