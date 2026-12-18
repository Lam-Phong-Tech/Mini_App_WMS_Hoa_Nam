import { LazyMotion, MotionConfig, domMax } from "framer-motion";
import { ReactNode } from "react";

/**
 * Framer Motion cho toàn app: nạp gói tính năng `domMax` (kéo, layout chung)
 * một lần, tôn trọng cài đặt "giảm chuyển động" của máy, và dùng lò xo mềm
 * làm chuyển động mặc định cho mọi thành phần `m.*`.
 */
export const MotionProvider = ({ children }: { children: ReactNode }) => (
  <LazyMotion features={domMax} strict>
    <MotionConfig reducedMotion="user" transition={{ type: "spring", stiffness: 380, damping: 34, mass: 0.9 }}>
      {children}
    </MotionConfig>
  </LazyMotion>
);
