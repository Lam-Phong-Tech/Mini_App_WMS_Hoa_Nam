import { RefObject, useEffect, useState } from "react";

import { HeaderTone, setNativeHeaderTone } from "@/services/zalo-runtime";

/** Khu ảnh nền tối: banner trang chủ, ảnh trang chi tiết (máy bảng: cả hàng ảnh + thông tin). */
const PHONE_STAGE = ".home-stage, .detail-template__gallery, .detail-skeleton__media";
const TABLET_STAGE = ".home-stage, .detail-template__layout, .detail-skeleton";

/**
 * Đầu trang tối khi đang nằm trên khu ảnh máy, sáng ở mọi chỗ khác. Thanh trạng thái của Zalo
 * đổi màu cùng lúc nên giờ và pin luôn đọc được.
 */
export const useHeaderTone = (shellRef: RefObject<HTMLElement>, startsDark: boolean): HeaderTone => {
  const [tone, setTone] = useState<HeaderTone>(startsDark ? "dark" : "light");
  useEffect(() => {
    const shell = shellRef.current;
    const page = shell?.closest<HTMLElement>(".hn-page");
    if (!shell || !page) return undefined;
    const read = () => {
      const stage = shell.querySelector<HTMLElement>(window.innerWidth > 700 ? TABLET_STAGE : PHONE_STAGE);
      const edge = shell.querySelector<HTMLElement>(".hn-topbar")?.getBoundingClientRect().bottom ?? 0;
      setTone(stage && stage.getBoundingClientRect().bottom > edge + 8 ? "dark" : "light");
    };
    read();
    page.addEventListener("scroll", read, { passive: true });
    // Nội dung tải xong (khung chờ đổi thành ảnh thật, hoặc thành màn báo lỗi) thì xét lại.
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    observer?.observe(shell);
    return () => { page.removeEventListener("scroll", read); observer?.disconnect(); };
  }, [shellRef]);
  useEffect(() => { setNativeHeaderTone(tone); }, [tone]);
  return tone;
};
