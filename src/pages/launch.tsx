import { HomeWaiting } from "@/components/home-waiting";
import { useRedirect } from "@/motion/nav";

/** Zalo mở app ở "/": vào thẳng trang chủ. Khoảnh khắc chuyển vẽ đúng khung chờ của trang chủ nên khách không thấy chớp màn. */
export const LaunchPage = () => {
  useRedirect("/home");
  return <HomeWaiting />;
};
