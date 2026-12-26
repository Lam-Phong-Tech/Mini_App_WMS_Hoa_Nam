import { BottomSheet, useLingering } from "@/components/bottom-sheet";
import { useAppSnackbar } from "@/hooks/use-app-snackbar";
import { openExternal } from "@/services/floating-support-actions";

/**
 * "Xem chính sách dữ liệu" khi đặt hàng: nói ngay trong app những gì app đang làm với thông tin của khách, nên mất mạng
 * hay trang ngoài hỏng thì khách vẫn đọc được trước khi đồng ý. Câu nào cũng phải đúng với mã đang chạy; đổi cách lưu
 * hoặc gửi dữ liệu thì sửa ở đây. `policyUrl`: trang chính sách đầy đủ do máy chủ khai báo, chưa có thì không hiện lối vào.
 */
export const PrivacySheet = ({ open, policyUrl, onClose }: { open: boolean; policyUrl?: string | null; onClose: () => void }) => {
  const { openSnackbar } = useAppSnackbar();
  const [shown, closing] = useLingering(open || null);
  if (!shown) return null;
  const openFull = () => {
    if (!policyUrl) return;
    void openExternal(policyUrl).catch(() => openSnackbar({ text: "Chưa mở được trang chính sách. Vui lòng thử lại", type: "default", icon: false }));
  };
  return <BottomSheet title="Chính sách dữ liệu" closing={closing} onClose={onClose}
    foot={<button className="order-button" type="button" onClick={onClose}>Đã hiểu</button>}>
    <div className="sheet-text">
      <h3>Thông tin dùng để làm gì</h3>
      <p>Hoa&nbsp;Nam dùng họ tên và số điện thoại để xác nhận đơn và liên hệ với bạn. Địa chỉ chỉ cần khi giao tận nơi. Ghi chú giúp chuẩn bị đơn đúng ý bạn.</p>
      <h3>Lưu trên điện thoại này</h3>
      <p>Giỏ hàng, sản phẩm đã lưu và đã xem nằm trên điện thoại của bạn. Thông tin nhận hàng chỉ được giữ lại cho lần sau khi bạn chọn “Lưu thông tin cho lần đặt sau”.</p>
      <h3>Bạn có thể</h3>
      <p>Xóa thông tin đã lưu trong phần Thông tin nhận hàng, hoặc gọi hotline để hỏi và yêu cầu sửa thông tin của đơn.</p>
      {policyUrl ? <button type="button" className="stage-link" onClick={openFull}>Xem bản đầy đủ</button> : null}
    </div>
  </BottomSheet>;
};
