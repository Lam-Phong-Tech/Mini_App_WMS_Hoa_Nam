# Luật nhập liệu và bảo mật dữ liệu vào

Dùng cho cả app (đã áp dụng, `src/validation/text-input.ts`) và máy chủ (DEV cần áp dụng y hệt).

**Vì sao máy chủ phải kiểm lại:** kiểm tra trong app chỉ giúp khách gõ đúng và giữ giao diện không vỡ. Kẻ xấu gọi thẳng API thì không đi qua app, nên lớp chặn thật nằm ở máy chủ. App không coi biểu thức chính quy là hàng rào bảo mật duy nhất: mọi dữ liệu luôn hiện dưới dạng chữ (React tự thoát ký tự, không dùng `dangerouslySetInnerHTML`).

## 1. Giới hạn và luật từng trường

| Trường | API | Độ dài (sau khi làm sạch) | Luật |
|---|---|---|---|
| `full_name` | P2, P3 | 2–60 | Chỉ chữ, số và dấu cách: `^[\p{L}\p{N}][\p{L}\p{M}\p{N} ]*$` (cờ Unicode), có ít nhất 2 chữ cái |
| `phone` | P2, P3, P4, P5 | 10 số | `^0[35789]\d{8}$` hoặc `^\+84[35789]\d{8}$`; bỏ dấu cách, chấm, gạch trước khi so |
| `address` (gửi lên) | P2 | 10–500 | App ghép số nhà (≤ 200) + phường/xã + tỉnh; `^[\p{L}\p{N}(][\p{L}\p{M}\p{N} .,'’"&()/+:;#–_-]*$` |
| `ward_name` | P2 | 2–60 | Như địa chỉ; nên đối chiếu danh mục theo `province_code` |
| `note` | P2, P3 | ≤ 500 (P3 có thêm thẻ `[ĐẶT TRƯỚC: …]`, tổng ≤ 1.000) | Không chứa `<` hoặc `>`; cho phép emoji và xuống dòng |
| `note` khi hủy | P5 | ≤ 300 | Không chứa `<` hoặc `>` |
| `voucher_code` | P2, P11 | ≤ 20 | `^[A-Z0-9_-]+$` |
| `code` (mã đơn) | P4, P5 | 4–32 | `^[A-Z0-9][A-Z0-9-]{3,31}$` |
| `quantity` | P2, P3 | 1–9.999 | Số nguyên, không nhận chuỗi hay số lẻ |
| `items` | P2, P3 | P2: 1–50 dòng; P3: 1–20 dòng | Không trùng `product_id` |
| `q` | P1 | ≤ 80 | Dùng tham số hóa trong truy vấn, không ghép chuỗi |
| `category`, `feature`, `spec.*` | P1 | ≤ 100, tối đa 20 giá trị | Tên `spec` theo `^[a-z][a-z0-9_]{0,63}$` |

Làm sạch trước khi so: chuẩn hóa Unicode NFC; bỏ ký tự điều khiển, ký tự rộng 0 (`U+200B–200F`), ký tự đảo chiều (`U+202A–202E`, `U+2066–2069`), `U+FEFF`; giữ tối đa 2 dấu chồng trên một chữ; gộp khoảng trắng.

**Không** chặn theo từ khóa SQL (`select`, `drop`, dấu nháy đơn): vừa chặn nhầm dữ liệu thật (địa chỉ có dấu nháy), vừa không ngăn được tấn công. Chống SQL Injection bằng truy vấn tham số hóa.

## 2. Việc DEV cần làm ở máy chủ

- [ ] Kiểm đúng bảng trên, sai thì trả `422 VALIDATION_FAILED` kèm `errors.<trường>`.
- [ ] Truy vấn tham số hóa ở mọi nơi; không ghép chuỗi SQL.
- [ ] Trang quản trị và mẫu tin ZNS, email phải thoát ký tự HTML khi hiện tên, địa chỉ, ghi chú.
- [ ] Xuất Excel/CSV: ô bắt đầu bằng `=`, `+`, `-`, `@` thì thêm dấu nháy đơn ở đầu (chống chèn công thức). Ghi chú được phép bắt đầu bằng `-`.
- [ ] Từ chối thân yêu cầu lớn hơn 64 KB; giới hạn tần suất cho P2, P3, P4, P5, P11 theo IP và theo SĐT.
- [ ] Tắt hiện phiên bản nginx: thêm `server_tokens off;` rồi nạp lại cấu hình (ca TC_SEC_011).
- [ ] Không ghi họ tên, SĐT, địa chỉ vào nhật ký ở dạng đầy đủ.

## 3. Số đếm trên giao diện

| Chỗ | Cách hiện |
|---|---|
| Thanh tab, ô "Đơn hàng của tôi", tab đơn hàng | 0 thì ẩn; 1–99 đúng số; từ 100 là `99+` |
| Chỗ hẹp "còn N ảnh nữa" | 1–9 đúng số; từ 10 là `9+` |
| Trong câu chữ ("10.120 sản phẩm"), tiền | Viết đủ, có dấu chấm hàng nghìn |

Số đúng luôn có trong nhãn cho trình đọc màn hình. Dùng `CountBadge`, `formatCount` ở `src/components/count-badge.tsx`, không tự viết `> 99 ? "99+"`.
