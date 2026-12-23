import { getContactTargets, getPublicHotline, toTelHref } from "@/services/contact-config";
import { floatingSupportContact } from "@/config/floating-support";
import { PublicConfigDto } from "@/types/public-api";

// Tên "floating support" là tên cũ: nút hỗ trợ nổi đã xóa khỏi app. Ba kênh định nghĩa ở đây nay hiển thị ở
// trang /contact (tab "Hỗ trợ" và trang "Liên hệ"). Giữ tên tệp vì các ca kiểm thử UAT đọc tệp theo đường dẫn này.
export type SupportActionId = "zalo" | "hotline" | "request";
export type SupportActionTarget =
  | { kind: "zalo"; url: string | null; oaId: string | null }
  | { kind: "hotline"; phone: string; href: string }
  | { kind: "request"; route: "/quote?source=contact" | "/cart" };

export interface SupportAction {
  id: SupportActionId;
  label: string;
  title: string;
  subtitle: string;
  target: SupportActionTarget | null;
}

/** Hotline của các kênh hỗ trợ: cấu hình công khai trước, thiếu thì dùng số của bản triển khai này. */
export const getSupportHotline = (config: PublicConfigDto | null) => getPublicHotline(config) ?? floatingSupportContact.hotline;

/** The business list is locked. Missing configuration makes an action
 * unavailable, never replaces it with another channel or a guessed URL. */
export const getFloatingSupportActions = (config: PublicConfigDto | null, ordering = false): SupportAction[] => {
  const hotline = getSupportHotline(config);
  const { oaUrl: configuredOaUrl } = getContactTargets(config);
  const hotlineHref = toTelHref(hotline.tel);
  const oaUrl = configuredOaUrl ?? floatingSupportContact.zalo.url;
  const oaId = /^\d+$/.test(config?.zalo_oa?.id ?? "") ? config!.zalo_oa!.id! : null;
  return [
    { id: "zalo", label: "Zalo OA", title: "Hỗ trợ qua Zalo OA", subtitle: oaId || oaUrl ? "Mở kênh Zalo OA Hoa Nam" : "Zalo OA chưa được cấu hình", target: oaId || oaUrl ? { kind: "zalo", url: oaUrl, oaId } : null },
    { id: "hotline", label: "Gọi hotline", title: "Gọi hotline hỗ trợ", subtitle: hotline?.display ?? "Hotline chưa được cấu hình", target: hotline && hotlineHref ? { kind: "hotline", phone: hotline.tel, href: hotlineHref } : null },
    { id: "request", label: ordering ? "Giỏ hàng" : "Gửi yêu cầu", title: ordering ? "Giỏ hàng & đặt hàng" : "Gửi yêu cầu đặt hàng", subtitle: ordering ? "Đặt hàng sản phẩm còn hàng" : "Để lại thông tin để Hoa Nam tư vấn", target: { kind: "request", route: ordering ? "/cart" : "/quote?source=contact" } },
  ];
};
