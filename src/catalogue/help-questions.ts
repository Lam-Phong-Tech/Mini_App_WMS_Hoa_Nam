/** Câu hỏi hay gặp, dùng chung cho trang Hướng dẫn và trang Hỗ trợ. Khi bật đặt hàng thì dùng bộ câu hỏi đặt hàng. */
export type HelpQuestion = readonly [title: string, answer: string];

export const REQUEST_QUESTIONS: readonly HelpQuestion[] = [
  ["Tôi có cần đăng nhập để xem và gửi yêu cầu không?", "Bạn có thể xem danh mục, tìm sản phẩm và gửi yêu cầu tư vấn mà không cần tạo tài khoản hoặc đăng nhập."],
  ["“Sẵn hàng” và “Đặt trước” khác nhau thế nào?", "“Sẵn hàng” là sản phẩm được giới thiệu ở trạng thái có sẵn. “Đặt trước” cho phép bạn để lại nhu cầu để được tư vấn khả năng cung cấp. Nhân viên tư vấn sẽ xác nhận khả năng đáp ứng trước khi bạn chốt đặt hàng."],
  ["Làm thế nào để gửi yêu cầu cho nhiều sản phẩm?", "Mở “Yêu cầu nhiều sản phẩm”, chọn các model quan tâm rồi bấm “Tiếp tục”. Kiểm tra danh sách, nhập họ tên, số điện thoại và ghi chú nếu cần trước khi gửi."],
  ["Gửi yêu cầu có nghĩa là đã chốt đơn hàng chưa?", "Yêu cầu giúp Hoa Nam tiếp nhận nhu cầu và liên hệ tư vấn. Bạn sẽ trao đổi với nhân viên tư vấn để thống nhất thông tin đặt hàng."],
  ["Tôi chưa gửi được yêu cầu, nên làm gì?", "Giữ trang đang mở để không mất nội dung đã nhập. Kiểm tra thông tin, thử gửi lại hoặc gọi hotline để được hỗ trợ."],
  ["Tôi có thể xem lại sản phẩm đã lưu ở thiết bị khác không?", "Danh sách đã xem và đã lưu nằm trên máy bạn đang dùng. Danh sách không đồng bộ sang thiết bị khác và sẽ mất khi bạn xóa dữ liệu trình duyệt."],
  ["Thông tin liên hệ của tôi được dùng để làm gì?", "Họ tên, số điện thoại, sản phẩm và ghi chú được dùng để tiếp nhận nhu cầu và liên hệ tư vấn sản phẩm. Chỉ cung cấp những thông tin cần thiết cho việc tư vấn."],
];

export const ORDER_QUESTIONS: readonly HelpQuestion[] = [
  ["Sản phẩm nào đặt hàng được trên app?", "Sản phẩm đang có hàng. Sản phẩm tạm hết hàng có nút “Đăng ký đặt trước” để Hoa Nam liên hệ khi có hàng."],
  ["Giá trên app đã là giá cuối cùng chưa?", "Tổng tiền trong giỏ là tạm tính. Số tiền chính xác do Hoa Nam xác nhận khi tạo đơn; sản phẩm “Liên hệ báo giá” sẽ được báo giá khi gọi xác nhận."],
  ["Một đơn đặt được bao nhiêu sản phẩm?", "Tối đa 20 dòng sản phẩm, mỗi dòng tối đa 9.999 đơn vị (mặc định tính theo chiếc)."],
  ["Thông tin nhận hàng được lưu ở đâu?", "Giỏ hàng được lưu trên thiết bị. Họ tên, số điện thoại và địa chỉ gửi kèm đơn tới Hoa Nam, và chỉ lưu lại trên thiết bị này khi ô “Lưu thông tin nhận hàng cho lần đặt sau” được chọn. Bỏ chọn ô đó thì thông tin được xóa."],
  ["Có thanh toán trực tuyến không?", "Chưa. Bạn thanh toán khi nhận hàng hoặc tại cửa hàng."],
];
