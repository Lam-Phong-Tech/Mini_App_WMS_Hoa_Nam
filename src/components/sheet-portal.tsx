import { createContext, ReactNode, useContext } from "react";
import { createPortal } from "react-dom";

/** Chỗ đặt tấm trượt của trang đang mở, do `AppShell` cung cấp. */
export const SheetHostContext = createContext<HTMLElement | null>(null);

/**
 * Đưa tấm trượt ra ngoài nội dung trang, trên cả thanh menu dưới. Nằm trong tấm trắng của trang thì z-index
 * của tấm trắng nhốt chúng lại: đầu trang, thanh menu và các khối phía sau sẽ đè lên.
 */
export const SheetPortal = ({ children }: { children: ReactNode }) => {
  const host = useContext(SheetHostContext);
  return host ? createPortal(children, host) : null;
};
