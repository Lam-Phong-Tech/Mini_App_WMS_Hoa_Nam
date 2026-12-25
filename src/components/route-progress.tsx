import { useEffect, useRef, useState } from "react";
import { useLocation } from "zmp-ui";

// Nút đang xử lý (thêm vào giỏ, Mua lại) đã có vòng xoay riêng, không phải là đang tải trang.
const BUSY_SELECTOR = '[aria-busy="true"]:not(button)';

/**
 * Thanh tiến trình mảnh ở đầu màn hình:
 * - mỗi lần chuyển trang chạy một vệt ngắn để khách thấy app đã nhận thao tác;
 * - khi còn phần đang tải (aria-busy, khung xương, trang chưa tải mã) thì giữ
 *   thanh chạy tới khi xong, thay vì nội dung hiện ra "bụp" không báo trước.
 */
export const RouteProgress = () => {
  const location = useLocation();
  const [phase, setPhase] = useState<"idle" | "running" | "done">("idle");
  const doneTimer = useRef<number>();
  const first = useRef(true);
  const startedAt = useRef(0);

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    window.clearTimeout(doneTimer.current);
    startedAt.current = Date.now();
    setPhase("running");
    // Không có gì đang tải sau 280ms: hoàn tất vệt chạy.
    doneTimer.current = window.setTimeout(() => { if (!document.querySelector(BUSY_SELECTOR)) setPhase("done"); }, 280);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (typeof MutationObserver === "undefined") return;
    let frame = 0;
    const check = () => {
      frame = 0;
      const busy = Boolean(document.querySelector(BUSY_SELECTOR));
      // Vừa chuyển trang: để vệt chạy tối thiểu 280ms (bộ hẹn giờ ở trên tự kết thúc).
      if (!busy && Date.now() - startedAt.current < 280) return;
      setPhase((current) => busy ? "running" : current === "running" ? "done" : current);
    };
    const observer = new MutationObserver(() => { if (!frame) frame = requestAnimationFrame(check); });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-busy"] });
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, []);

  useEffect(() => {
    if (phase !== "done") return;
    const timer = window.setTimeout(() => setPhase("idle"), 420);
    return () => window.clearTimeout(timer);
  }, [phase]);

  return <div className={`hn-route-progress is-${phase}`} aria-hidden="true"><i /></div>;
};
