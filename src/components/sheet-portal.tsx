import { ReactNode, useState } from "react";
import { createPortal } from "react-dom";

/**
 * Đưa tấm chọn và hộp thoại ra ngay dưới khung `.hn-shell`. Nằm trong tấm trắng của trang thì
 * z-index của tấm trắng nhốt chúng lại: đầu trang và các khối phía sau sẽ đè lên.
 */
export const SheetPortal = ({ children }: { children: ReactNode }) => {
  const [host] = useState(() => (typeof document === "undefined" ? null : document.querySelector(".hn-shell")));
  return host ? createPortal(children, host) : <>{children}</>;
};
