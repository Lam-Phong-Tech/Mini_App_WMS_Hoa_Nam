import { BottomSheet, useLingering } from "@/components/bottom-sheet";
import { useAppSnackbar } from "@/hooks/use-app-snackbar";
import { openExternal } from "@/services/floating-support-actions";
import { useAppContext } from "@/state/app-context";

/**
 * "Xem chính sách dữ liệu" khi đặt hàng: nói ngay trong app những gì app đang làm với thông tin của khách, nên mất mạng
 * hay trang ngoài hỏng thì khách vẫn đọc được trước khi đồng ý. Câu nào cũng phải đúng với mã đang chạy; đổi cách lưu
 * hoặc gửi dữ liệu thì sửa ở đây. `policyUrl`: trang chính sách đầy đủ do máy chủ khai báo, chưa có thì không hiện lối vào.
 */
export const PrivacySheet = ({ open, policyUrl, purpose = "order", onClose }: { open: boolean; /** `advice`: form tư vấn, báo giá, đặt trước. */ purpose?: "order" | "advice"; policyUrl?: string | null; onClose: () => void }) => {
  const { openSnackbar } = useAppSnackbar();
  const { usingDevMock } = useAppContext();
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
      {purpose === "advice"
        ? <p>Họ tên và số điện thoại giúp nhân viên tư vấn liên hệ với bạn. Sản phẩm, số lượng và ghi chú giúp Hoa&nbsp;Nam hiểu nhu cầu và báo giá đúng.</p>
        : <p>Hoa&nbsp;Nam dùng họ tên và số điện thoại để xác nhận đơn và liên hệ với bạn. Địa chỉ chỉ cần khi giao tận nơi. Ghi chú giúp chuẩn bị đơn đúng ý bạn.</p>}
      <h3>Lưu trên điện thoại này</h3>
      {purpose === "advice"
        ? <p>Tên và số điện thoại bạn gõ ở đây chỉ được nhớ cho tới khi đóng app. Danh sách đã lưu và đã xem nằm trên điện thoại của bạn.</p>
        : <p>Giỏ hàng, sản phẩm đã lưu, đã xem và mã các đơn đã đặt nằm trên điện thoại của bạn. Họ tên, số điện thoại và địa chỉ được giữ lại cho lần đặt sau khi bạn chọn “Lưu thông tin cho lần đặt sau”.</p>}
      {usingDevMock ? <p>Bạn đang dùng bản xem thử: đơn và yêu cầu chưa gửi tới Hoa&nbsp;Nam, nội dung đã điền trong đó nằm trên điện thoại này cho tới khi bạn xóa dữ liệu của app.</p> : null}
      <h3>Bạn có thể</h3>
      <p>{purpose === "advice" ? "Gọi hotline để hỏi hoặc yêu cầu sửa, xóa thông tin đã gửi." : "Xóa thông tin đã lưu trong phần Thông tin nhận hàng, hoặc gọi hotline để hỏi và yêu cầu sửa thông tin của đơn."}</p>
      {policyUrl ? <button type="button" className="stage-link" onClick={openFull}>Xem bản đầy đủ</button> : null}
    </div>
  </BottomSheet>;
};
