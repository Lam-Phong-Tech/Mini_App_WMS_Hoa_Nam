import { LazyMotion, MotionConfig } from "framer-motion";
import { ReactNode } from "react";

/**
 * Framer Motion cho toàn app: gói tính năng `domMax` (kéo, layout chung) nạp
 * một lần ở tệp riêng, bắt đầu tải ngay khi mô-đun này chạy. Trong lúc chờ,
 * các thành phần `m.*` hiện như phần tử thường (không có nội dung nào chờ gói
 * này mới hiện). Tôn trọng cài đặt "giảm chuyển động" của máy và dùng lò xo
 * mềm làm chuyển động mặc định.
 */
const features = import("./motion-features").then((module) => module.default);
// Tải lỗi thì app vẫn chạy, chỉ không có hiệu ứng: không để thành lỗi chưa xử lý.
features.catch(() => undefined);
const loadFeatures = () => features;

export const MotionProvider = ({ children }: { children: ReactNode }) => (
  <LazyMotion features={loadFeatures} strict>
    <MotionConfig reducedMotion="user" transition={{ type: "spring", stiffness: 380, damping: 34, mass: 0.9 }}>
      {children}
    </MotionConfig>
  </LazyMotion>
);
