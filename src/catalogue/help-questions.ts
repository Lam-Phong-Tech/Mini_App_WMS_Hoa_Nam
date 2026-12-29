import { DEFAULT_ORDER_LIMITS } from "@/services/order-service";

/** Câu hỏi hay gặp, dùng chung cho trang Hướng dẫn và trang Hỗ trợ. Khi bật đặt hàng thì dùng bộ câu hỏi đặt hàng. */
export type HelpQuestion = readonly [title: string, answer: string];

export const REQUEST_QUESTIONS: readonly HelpQuestion[] = [
  ["Tôi có cần đăng nhập để xem và gửi yêu cầu không?", "Bạn có thể xem danh mục, tìm sản phẩm và gửi yêu cầu tư vấn mà không cần tạo tài khoản hoặc đăng nhập."],
  ["“Sẵn hàng” và “Đặt trước” khác nhau thế nào?", "“Sẵn hàng” là sản phẩm được giới thiệu ở trạng thái có sẵn. “Đặt trước” cho phép bạn để lại nhu cầu để được tư vấn khả năng cung cấp. Nhân viên tư vấn sẽ xác nhận khả năng đáp ứng trước khi bạn chốt đặt hàng."],
  ["Làm thế nào để gửi yêu cầu cho nhiều sản phẩm?", "Mở “Yêu cầu nhiều sản phẩm”, chọn các model quan tâm rồi bấm “Tiếp tục”. Kiểm tra danh sách, nhập họ tên, số điện thoại và ghi chú nếu cần trước khi gửi."],
  ["Gửi yêu cầu có nghĩa là đã chốt đơn hàng chưa?", "Yêu cầu giúp Hoa\u00a0Nam tiếp nhận nhu cầu và liên hệ tư vấn. Bạn sẽ trao đổi với nhân viên tư vấn để thống nhất thông tin đặt hàng."],
  ["Tôi chưa gửi được yêu cầu, nên làm gì?", "Giữ trang đang mở để không mất nội dung đã nhập. Kiểm tra thông tin, thử gửi lại hoặc gọi hotline để được hỗ trợ."],
  ["Đổi điện thoại thì có xem lại được sản phẩm đã lưu không?", "Chưa. Danh sách đã xem và đã lưu chỉ nằm trên điện thoại bạn đang dùng, và sẽ mất khi bạn xóa dữ liệu của Zalo."],
  ["Thông tin liên hệ của tôi được dùng để làm gì?", "Họ tên, số điện thoại, sản phẩm và ghi chú được dùng để tiếp nhận nhu cầu và liên hệ tư vấn sản phẩm. Chỉ cung cấp những thông tin cần thiết cho việc tư vấn."],
];

export const ORDER_QUESTIONS: readonly HelpQuestion[] = [
  ["Sản phẩm nào đặt hàng được trên app?", "Sản phẩm còn hàng, app ghi rõ số lượng còn. Sản phẩm hết hàng có nút “Đặt trước” để Hoa\u00a0Nam gọi khi có hàng."],
  ["Giá trên app đã là giá cuối cùng chưa?", "Hoa\u00a0Nam gọi xác nhận số tiền trước khi giao. Sản phẩm “Liên hệ báo giá” sẽ được báo giá trong cuộc gọi đó."],
  ["Một đơn đặt được bao nhiêu sản phẩm?", `Tối đa ${DEFAULT_ORDER_LIMITS.maxItems} sản phẩm khác nhau, mỗi sản phẩm tối đa 9.999 chiếc và không quá số còn trong kho.`],
  ["Thông tin nhận hàng được lưu ở đâu?", "Họ tên, số điện thoại và địa chỉ được gửi kèm đơn tới Hoa\u00a0Nam. Điện thoại chỉ giữ lại khi bạn chọn “Lưu thông tin cho lần đặt sau”. Bỏ chọn là thông tin được xóa ngay."],
  ["Có thanh toán trực tuyến không?", "Chưa. Bạn thanh toán khi nhận hàng hoặc tại cửa hàng. Đơn lớn thì Hoa\u00a0Nam gọi để chốt cách thanh toán."],
];
