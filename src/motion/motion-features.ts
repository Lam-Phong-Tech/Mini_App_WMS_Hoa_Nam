// Gói tính năng của Framer Motion (hiệu ứng, chạm). Tách thành tệp
// riêng để nạp sau khung app thay vì nằm trong tệp JS đầu tiên.
// Cố ý không dùng `domMax` (kéo, layout chung): gói đó đo lại bố cục cả trang mỗi lần chuyển tab.
import { domAnimation } from "framer-motion";

export default domAnimation;
