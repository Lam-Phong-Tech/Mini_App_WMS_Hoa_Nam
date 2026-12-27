import { useEffect, useRef } from "react";

import { prefersReducedMotion } from "@/motion/reduced-motion";

/**
 * Một luật cho mọi số đếm trên giao diện:
 *  - 0 thì ẩn; 1–99 hiện đúng số; từ 100 hiện "99+" (chỗ hẹp như "+N ảnh" dùng mức 9: "9+").
 *  - Huy hiệu cao đúng một dòng chữ, rộng tối đa ba ký tự, đặt tuyệt đối nên không đẩy biểu tượng hay chữ bên cạnh.
 *  - Số đúng luôn nằm trong nhãn cho trình đọc màn hình.
 */
export const formatCount = (count: number, max = 99): string =>
  !Number.isFinite(count) || count <= 0 ? "0" : count > max ? `${max}+` : String(Math.floor(count));

/** Số đếm trong câu chữ thì viết đủ, có dấu chấm hàng nghìn. */
export const formatQuantity = (count: number): string => count.toLocaleString("vi-VN");

export const CountBadge = ({ count, label, className = "" }: { count: number; label: string; className?: string }) => {
  const badgeRef = useRef<HTMLOutputElement>(null);
  const shown = useRef(count);
  // Nhún một cái khi số thật sự đổi. Đổi màn chỉ dựng lại thanh menu, số giữ nguyên thì đứng yên.
  useEffect(() => {
    if (shown.current === count) return;
    shown.current = count;
    if (!prefersReducedMotion()) badgeRef.current?.animate?.([{ transform: "scale(1)" }, { transform: "scale(1.25)" }, { transform: "scale(1)" }], { duration: 320, easing: "ease-out" });
  }, [count]);
  return count > 0 ? <output ref={badgeRef} className={`count-badge ${className}`.trim()} aria-label={`${formatQuantity(count)} ${label}`}>{formatCount(count)}</output> : null;
};
