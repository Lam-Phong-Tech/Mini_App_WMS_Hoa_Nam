import { RefObject, useEffect, useState } from "react";

import { HeaderTone, setNativeHeaderTone } from "@/services/zalo-runtime";

/** Khu ảnh nền tối nằm sát dưới đầu trang. Máy bảng: ảnh trang chi tiết là một khung bo góc trên nền trắng nên đầu trang sáng. */
const PHONE_STAGE = ".home-stage, .pd-stage, .wait__stage";
const TABLET_STAGE = ".home-stage";
/** Màn mở ra với khu ảnh tối ngay dưới đầu trang: đầu trang tối từ khung hình đầu tiên, không chớp trắng. */
export const startsOnStage = (routeKey: string): boolean =>
  routeKey === "home" || (routeKey === "product-detail" && typeof window !== "undefined" && window.innerWidth <= 700);
/** Tấm trắng của trang trùm lên đáy khu ảnh chừng này: nền tối thật sự hết sớm hơn mép dưới của khu ảnh. */
const SHEET_OVERLAP = 28;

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
      const bar = shell.querySelector<HTMLElement>(".app-bar");
      const edge = bar?.getBoundingClientRect().bottom ?? 0;
      // Đã cuộn khỏi đỉnh thì đầu trang có một đường kẻ mảnh.
      bar?.classList.toggle("is-scrolled", page.scrollTop > 6);
      setTone(stage && stage.getBoundingClientRect().bottom - SHEET_OVERLAP > edge ? "dark" : "light");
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
