import type { MouseEvent } from "react";
import { useAppSnackbar } from "@/hooks/use-app-snackbar";

import { getContactTargets } from "@/services/contact-config";
import { executeSupportAction } from "@/services/floating-support-actions";
import { getFloatingSupportActions, getSupportHotline } from "@/services/floating-support-config";
import { openDeviceDialer } from "@/services/phone-dialer";
import { PublicConfigDto } from "@/types/public-api";
import { UiIcon } from "@/components/ui-icon";

interface ContactActionsProps {
  config: PublicConfigDto | null;
  compact?: boolean;
  /**
   * Giữ để tương thích với nơi gọi cũ (chân trang chi tiết theo wireframe hai nút).
   * Hai kênh nay luôn dùng được: cấu hình công khai trước, thiếu thì lấy hotline và
   * Zalo của bản triển khai (`config/floating-support.ts`, chủ dự án đã xác nhận),
   * cùng nguồn với trang Liên hệ / tab Hỗ trợ. Không còn nút xám hay nút "chưa sẵn sàng".
   */
  showUnavailable?: boolean;
  className?: string;
}

const ZALO_FAILED_MESSAGE = "Không mở được Zalo. Vui lòng gọi hotline hoặc gửi yêu cầu.";

export const ContactActions = ({
  config,
  compact = false,
  className = "",
}: ContactActionsProps) => {
  const { openSnackbar } = useAppSnackbar();
  const hotline = getSupportHotline(config);
  const actions = getFloatingSupportActions(config, false);
  const hotlineTarget = actions.find((action) => action.id === "hotline")?.target ?? null;
  const hotlineHref = hotlineTarget?.kind === "hotline" ? hotlineTarget.href : null;
  const zaloTarget = actions.find((action) => action.id === "zalo")?.target ?? null;
  const { oaUrl } = getContactTargets(config);

  const openDialer = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!hotlineHref) return;

    event.preventDefault();
    openDeviceDialer(hotline.tel, hotlineHref);
  };

  const openZalo = () => {
    if (!zaloTarget) return;
    void executeSupportAction(zaloTarget, () => undefined)
      .catch(() => openSnackbar({ text: ZALO_FAILED_MESSAGE, type: "default", icon: false, duration: 3500 }));
  };

  const button = "order-button order-button--secondary";
  const zaloIcon = <UiIcon name="message" size={18} />;
  return <div className={`contact-pair ${compact ? "contact-pair--compact" : ""} ${className}`.trim()}>
    {hotlineHref ? <a className={button} href={hotlineHref} aria-label={`Gọi ${hotline.display}`} onClick={openDialer}><UiIcon name="phone" size={18} />{compact ? null : hotline.display}</a> : null}
    {oaUrl ? <a className={button} href={oaUrl} aria-label="Mở Chat Zalo OA">{zaloIcon}{compact ? null : "Chat Zalo OA"}</a>
      : zaloTarget ? <button type="button" className={button} aria-label="Chat Zalo với Hoa Nam" onClick={openZalo}>{zaloIcon}{compact ? null : "Chat Zalo"}</button> : null}
  </div>;
};
