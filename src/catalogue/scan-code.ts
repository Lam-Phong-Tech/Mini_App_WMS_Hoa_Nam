import { toSearchTerm } from "@/validation/text-input";

/**
 * Nội dung quét được từ hộp máy: đường dẫn sản phẩm của Hoa Nam thì mở thẳng trang chi tiết,
 * còn lại (mã vạch, model, serial) thì tìm theo đúng chuỗi đó. Không bao giờ mở trang web lạ.
 */
export const getScanDestination = (content: string): string | null => {
  const text = toSearchTerm(content.slice(0, 2_000)) && content.slice(0, 2_000).trim();
  if (!text) return null;
  const slug = text.match(/\/products\/([A-Za-z0-9][A-Za-z0-9._-]*)(?:[/?#]|$)/)?.[1];
  if (slug) return `/products/${encodeURIComponent(slug)}`;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) return null;
  return `/search?q=${encodeURIComponent(toSearchTerm(text))}`;
};
