import { getContactTargets, getPublicHotline, toTelHref } from "@/services/contact-config";
import { floatingSupportContact } from "@/config/floating-support";
import { PublicConfigDto } from "@/types/public-api";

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

/** The business list is locked. Missing configuration makes an action
 * unavailable, never replaces it with another channel or a guessed URL. */
export const getFloatingSupportActions = (config: PublicConfigDto | null, orderPreview = false): SupportAction[] => {
  const hotline = getPublicHotline(config) ?? floatingSupportContact.hotline;
  const { oaUrl: configuredOaUrl } = getContactTargets(config);
  const hotlineHref = toTelHref(hotline.tel);
  const oaUrl = configuredOaUrl ?? floatingSupportContact.zalo.url;
  const oaId = /^\d+$/.test(config?.zalo_oa?.id ?? "") ? config!.zalo_oa!.id! : null;
  return [
    { id: "zalo", label: "Zalo OA", title: "Hỗ trợ qua Zalo OA", subtitle: oaId || oaUrl ? "Mở kênh Zalo OA Hoa Nam" : "Zalo OA chưa được cấu hình", target: oaId || oaUrl ? { kind: "zalo", url: oaUrl, oaId } : null },
    { id: "hotline", label: "Gọi hotline", title: "Gọi hotline hỗ trợ", subtitle: hotline?.display ?? "Hotline chưa được cấu hình", target: hotline && hotlineHref ? { kind: "hotline", phone: hotline.tel, href: hotlineHref } : null },
    { id: "request", label: orderPreview ? "Đặt hàng bản dev" : "Gửi yêu cầu", title: orderPreview ? "Đặt hàng mô phỏng" : "Gửi yêu cầu đặt hàng", subtitle: orderPreview ? "Mở giỏ hàng · không tạo đơn thật" : "Để lại thông tin để Hoa Nam tư vấn", target: { kind: "request", route: orderPreview ? "/cart" : "/quote?source=contact" } },
  ];
};
