import { useAppContext } from "@/state/app-context";

/** Bản dùng dữ liệu mẫu: nói thẳng là yêu cầu chưa đi đâu cả, để người thử không ngồi chờ cuộc gọi. Bản nối máy chủ thật không hiện. */
export const DemoNote = () => {
  const { usingDevMock } = useAppContext();
  return usingDevMock ? <p className="versus__note demo-note" role="note"><strong>Đây là bản xem thử.</strong> Yêu cầu chỉ lưu trên máy này, chưa gửi tới Hoa&nbsp;Nam.</p> : null;
};
