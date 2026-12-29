# Hợp đồng API Đơn hàng Mini App PV — chuẩn để BE dựng theo

Phiên bản: **1.0 (17/12/2026)** · Nguồn: mock và bộ kiểm tra dữ liệu đang chạy trong mini app (nhánh `mini_product`).

Tài liệu này mô tả **chính xác** những gì mini app gửi đi và chấp nhận nhận về. BE trả đúng như dưới đây thì app chạy được ngay, không cần sửa app.

- File JSON mẫu: [`docs/orders/examples/`](examples/). Mỗi file là một phản hồi hoặc request đầy đủ.
- **API còn thiếu** (tra cứu, hủy đơn, tỉnh/phường, `limits`, `ward_name`): xem [`API_BO_SUNG_MOCK.md`](API_BO_SUNG_MOCK.md). App đã chạy được nhờ mock.
- Các file mẫu được kiểm bằng test `src/services/order-contract.test.ts`. Test này cho mẫu chạy qua đúng bộ kiểm tra mà app dùng lúc chạy thật, nên tài liệu luôn khớp với code.
- Gốc URL: `https://<domain>/api/v1/public`.

---

## 1. Quy ước chung (bắt buộc)

App **từ chối toàn bộ phản hồi** nếu vi phạm một trong các quy tắc sau. Khi đó khách sẽ thấy lỗi "Không thể tải dữ liệu".

### 1.1 Envelope

```json
{ "success": true, "message": "OK", "data": { }, "meta": { "request_id": "..." }, "error_code": null, "errors": null }
```

| Trường | Thành công | Thất bại |
|---|---|---|
| `success` | `true` | `false` |
| `message` | chuỗi (bắt buộc có) | chuỗi (bắt buộc có) |
| `data` | object | **`null`** |
| `meta` | object | object |
| `error_code` | **`null`** | chuỗi khác rỗng (bảng mục 5) |
| `errors` | **`null`** | `null` hoặc `{ "field": ["thông báo", ...] }` |

- **`meta` chỉ chứa giá trị đơn:** chuỗi, số, boolean hoặc `null`. Không được lồng object hay mảng, nếu không app coi cả phản hồi là hỏng.
- Khóa của `errors` dùng đúng tên field trong body, mảng dùng dấu chấm. Ví dụ: `items.0.product_id`, `requested_date`, `pickup_point_id`.
- Mỗi giá trị trong `errors` **phải là mảng chuỗi**.

### 1.2 Kiểu dữ liệu

| Loại | Quy tắc | Sai thường gặp |
|---|---|---|
| Tiền | **Số nguyên VND, kiểu number**, ≥ 0 | `"2100000"`, `"2100000.00"`, `2100000.5` (Laravel decimal cast ra chuỗi) → app từ chối |
| Ngày | `YYYY-MM-DD`, phải là ngày có thật | `2026-02-30`, `19/12/2026` |
| Giờ | `HH:MM` (24h) | `8:00` |
| Thời điểm | ISO 8601 | |
| Chuỗi rỗng | Gửi `null`, không gửi `""` | |
| Mã hóa | UTF-8 | Lỗi phông tiếng Việt kiểu `Ã¡` |

### 1.3 Header

| Header | Chiều | Ghi chú |
|---|---|---|
| `X-Request-ID` | App → BE | Mọi request. Nên trả lại trong `meta.request_id` để dò log. |
| `Idempotency-Key` | App → BE | Bắt buộc với P2 (mục 3.1). |
| `Retry-After` | BE → App | Bắt buộc khi trả 429, đơn vị giây. Nên kèm `meta.retry_after_seconds`. |

---

## 2. Sản phẩm public — bổ sung giá, đơn vị, SKU

Áp dụng cho `/products`, `/products/{slug}`, `/home`, `/products?ids[]=…` và related.

Ví dụ: [`product-card-with-price.json`](examples/product-card-with-price.json), [`product-detail-with-sku-variants.json`](examples/product-detail-with-sku-variants.json).

| Trường | Kiểu | Quy tắc |
|---|---|---|
| `price` | number \| null | Giá App PV (`app_price`). `null` nghĩa là chưa công bố, app hiện "Liên hệ". **Không bao giờ** trả `warehouse_price` hay `sale_price1`. |
| `unit` | string \| null | Đơn vị đặt hàng (đơn vị nhỏ nhất, như lúc nhập kho), ví dụ `"Chiếc"`. Thiếu thì app hiện "Chiếc". |
| `pack_size` | integer \| null | **Số `unit` trong 1 thùng** (đơn vị xuất kho), ví dụ `24`. Số nguyên ≥ 2; `null` hoặc thiếu = chưa có quy cách thùng, app không hiện quy đổi. |
| `availability` | `"IN_STOCK"` \| `"PREORDER"` | **Bắt buộc, chỉ 2 giá trị này.** Hàng hết phải trả `PREORDER` (app cũng hiểu `OUT_OF_STOCK` là đặt trước). Mọi giá trị khác làm app **ẩn hẳn sản phẩm**. **Thiếu trường** thì app vẫn hiện nhãn "Sẵn hàng" như trước nhưng **không cho đặt hàng** (chỉ cho gửi yêu cầu). |
| `stock_quantity` | integer \| null | **Khách chốt 27/12/2026.** Số `unit` còn bán được, **cộng cả hai kho** (đã trừ phần giữ cho đơn khác). App hiện "Còn 48 chiếc" và không cho đặt quá số này. `0` = đặt trước. `null` hoặc thiếu = chưa công bố, app chỉ ghi "Sẵn hàng". Không trả số từng kho. |
| `variants[]` | mảng | Mỗi phần tử là **một SKU bán được**. |
| `variants[].id` | string | ID SKU. Đây là giá trị app gửi trong `items[].product_id` của P2. |
| `variants[].variant_label` | string | Tên quy cách, vd. `"4,6 x 300 mm (túi 100 sợi)"`. |
| `variants[].code` | string \| null | Mã SKU hiển thị. |
| `variants[].unit` | string \| null | Đơn vị đặt hàng của SKU, vd. `"Chiếc"`, `"Túi"`. |
| `variants[].pack_size` | integer \| null | Số `unit` trong 1 thùng của SKU. |
| `variants[].price` | number \| null | Giá App PV của SKU. |
| `variants[].availability` | `"IN_STOCK"` \| `"PREORDER"` | Tình trạng **theo SKU**. |
| `variants[].stock_quantity` | integer \| null | Số còn lại **theo SKU**, cộng cả hai kho. |

**Máy chủ DEV đang trả `variants[]` là các mã khác cùng dòng máy** (mỗi phần tử là một sản phẩm riêng, `is_default` là sản phẩm đang mở) và không kèm giá hay tình trạng của từng mã. App hỏi thêm `GET /products?ids[]=…` để lấy các thông tin này, chờ tối đa 1,5 giây. BE trả đủ `price`, `availability`, `stock_quantity`, `slug` trong từng phần tử thì trang mở nhanh hơn và bớt một lượt gọi.

**Đơn vị chiếc/thùng (đã chốt 17/12/2026):** nhập kho theo **chiếc**, xuất kho theo **thùng**. Tạm thời:
- Khách **đặt theo chiếc**: `items[].quantity` của P2 luôn là số `unit` (chiếc), `app_price` là giá **1 chiếc**. P2 không đổi.
- **Thùng chỉ để quy đổi**: app hiện "52 chiếc = 2 thùng + 4 chiếc lẻ · 24 chiếc/thùng" và nút "+ 1 thùng" (cộng đủ số chiếc của 1 thùng). BE/WMS dùng cùng `pack_size` để quy đổi khi soạn hàng xuất.
- Không tạo SKU "thùng" riêng. Nếu sau này cần bán giá riêng theo thùng thì mới tính lại (thêm `unit_code` vào P2).

**Yêu cầu đặt trước (P3):** P3 không có trường đánh dấu đặt trước, nên app ghi đầu ghi chú `[ĐẶT TRƯỚC: <mã>, <mã>]` (rồi xuống dòng, sau đó là ghi chú của khách). Tổng ghi chú vẫn ≤ 1.000 ký tự. BE/nhân viên lọc yêu cầu đặt trước theo tiền tố này; nếu BE muốn có trường riêng (vd. `intent: "PREORDER"`) thì báo để app đổi.

**`product_id` trong đơn hàng:**
- Sản phẩm có `variants`: app gửi `variants[].id`.
- Sản phẩm không có `variants`: app gửi `id` của sản phẩm. BE phải hiểu ID này là SKU duy nhất của sản phẩm đó.

---

## 3. P1 — `GET /fulfillment-options`

Ví dụ: [`p1-fulfillment-options.200.json`](examples/p1-fulfillment-options.200.json)

| Trường | Kiểu | Bắt buộc | Quy tắc |
|---|---|---|---|
| `methods[]` | `{ code: "DELIVERY"\|"PICKUP", enabled: boolean }` | ✔ | Ít nhất 1 phần tử. Mã khác 2 giá trị trên bị bỏ qua. |
| `shipping_fee` | number | ✔ | Số nguyên ≥ 0. |
| `free_shipping_from` | number \| null | ✔ | `null` nghĩa là không bao giờ miễn phí ship. |
| `confirm_payment_from` | number \| null | | Từ mức này đơn vẫn nhận nhưng Hoa Nam gọi chốt thanh toán. Không gửi thì app dùng 50.000.000; `null` là không áp dụng. |
| `limits` | `{ max_items, max_quantity }` | | Không gửi thì app dùng 50 dòng × 9.999 chiếc. |
| `date_from`, `date_to` | `YYYY-MM-DD` | ✔ | `date_from` ≤ `date_to`, khoảng chọn có tính cả 2 đầu. |
| `time_slots[]` | `{ code, label }` | ✔ (có thể rỗng) | `code` không trùng. Mảng rỗng nghĩa là không cần chọn khung giờ. |
| `checkout_note` | string \| null | ✔ | Ghi chú hiển thị ở màn nhận hàng. |
| `pickup_points[]` | object | ✔ (có thể rỗng) | Bảng dưới. |
| `privacy_version` | string | ✔ | Khác rỗng. App gửi lại đúng giá trị này trong P2. |

`pickup_points[]`:

| Trường | Kiểu | Bắt buộc | Quy tắc |
|---|---|---|---|
| `id`, `code`, `name`, `address` | string | ✔ | Thiếu một trong bốn trường thì app bỏ điểm đó. |
| `phone` | string \| null | | |
| `open_days` | string | | 7 ký tự `0/1`, **Thứ 2 → Chủ nhật**. Sai định dạng thì app coi như mở cả tuần. |
| `open_time`, `close_time` | `HH:MM` \| null | | |
| `ready_after` | `SAME_DAY_4H`\|`NEXT_DAY`\|`TWO_DAYS`\|null | | |
| `maps_url` | string \| null | | Chỉ nhận `https://…`. App mở đúng đường dẫn này khi khách chạm bản đồ nhỏ; để `null` thì app tự tìm theo `address`. Hình bản đồ nhỏ luôn dựng theo `address`, nên `address` phải đủ số nhà, đường, phường, tỉnh. |

**App xử lý:**
- Thiếu trường bắt buộc, sai kiểu, hoặc `date_from > date_to`: app báo lỗi và không cho đặt hàng.
- `PICKUP.enabled = true` nhưng không có điểm nhận hợp lệ: app tự tắt PICKUP.

---

## 4. P2 — `POST /orders`

Ví dụ request: [`p2-order.request.json`](examples/p2-order.request.json)

### 4.1 Idempotency-Key

- Dạng: `pv-` + 32 ký tự trong `A-Z a-z 0-9 - _`, nằm trong giới hạn 16–128 ký tự `A-Z a-z 0-9 - _ . :` của tài liệu BE.
- App **giữ nguyên khóa** khi gửi lại cùng một đơn: bấm 2 lần, hoặc bấm "Thử lại" sau khi mất mạng hay quá 20 giây.
- BE phải đảm bảo:
  - **Cùng khóa + cùng body** → **200**, trả **đúng đơn đã tạo** (cùng `order_id`, `code`, tiền), kèm `meta.idempotent_replay: true`. Không tạo đơn mới, không gửi thông báo lần 2.
  - **Cùng khóa + body khác** → **409** `IDEMPOTENCY_CONFLICT`.
  - **Thiếu khóa** → **428** `IDEMPOTENCY_KEY_REQUIRED`.
  - Giữ khóa ít nhất **24 giờ**.
  - Hai request cùng khóa đến **đồng thời** chỉ được tạo một đơn (khóa hoặc ràng buộc unique ở DB).
- **App chờ tối đa 20 giây.** BE nên trả lời trong 5 giây. Mọi việc chậm (gửi thông báo…) nên đưa vào hàng đợi.

### 4.2 Body

| Trường | Kiểu | Quy tắc phía app (BE kiểm lại) |
|---|---|---|
| `items[]` | `{ product_id, quantity }` | 1–50 dòng (chốt 29/12/2026, trước là 20), không trùng `product_id`. `quantity` là số nguyên 1–9.999. |
| `items[].product_id` | string | ID SKU (mục 2). |
| `full_name` | string | 2–60 ký tự, đã làm sạch; luật ký tự ở [`LUAT_NHAP_LIEU.md`](LUAT_NHAP_LIEU.md). |
| `phone` | string | Di động VN dạng **`0xxxxxxxxx`** (10 số, đầu 03/05/07/08/09). |
| `fulfillment_method` | `"DELIVERY"` \| `"PICKUP"` | Phải đang `enabled` trong P1. |
| `pickup_point_id` | string \| null | Bắt buộc với PICKUP, phải có trong P1. **`null`** với DELIVERY. |
| `address` | string \| null | Bắt buộc với DELIVERY (10–500 ký tự). **`null`** với PICKUP. |
| `province_code`, `province_name` | string \| null | Tùy chọn. Chỉ gửi khi DELIVERY. Có `code` thì phải có `name`. |
| `district_name` | string \| null | Tùy chọn (xem mục 7, địa giới mới). |
| `requested_date` | `YYYY-MM-DD` | Trong khoảng `date_from..date_to` của P1. Với PICKUP, phải là ngày điểm nhận mở cửa. |
| `time_slot` | string \| null | Bắt buộc và phải nằm trong `time_slots` nếu P1 có khung giờ. |
| `note` | string \| null | App gửi ≤ 500 ký tự, không có `<` `>`. |
| `zalo_user_id`, `zalo_name` | string | **Có thể không có trong body.** App chỉ gửi khi đã có sẵn. |
| `consent` | `true` | Luôn `true`. |
| `privacy_version` | string | Đúng giá trị `privacy_version` của P1. |

### 4.3 Phản hồi thành công

[`p2-order.201-created.json`](examples/p2-order.201-created.json), [`p2-order.200-replay.json`](examples/p2-order.200-replay.json)

| Trường | Kiểu | Bắt buộc |
|---|---|---|
| `order_id`, `code` | string | ✔ |
| `status` | `NEW`\|`CONFIRMED`\|`PREPARING`\|`SHIPPING`\|`READY`\|`DONE`\|`CANCELLED` | ✔ |
| `fulfillment_method` | `DELIVERY`\|`PICKUP` | ✔ |
| `requested_date` | `YYYY-MM-DD` | ✔ |
| `time_slot` | string \| null | |
| `subtotal`, `shipping_fee`, `total` | number (nguyên VND) | ✔ |
| `has_unpriced_items` | boolean | ✔ |
| `payment_to_confirm` | boolean | |
| `created_at` | ISO 8601 | ✔ |

App **luôn hiển thị tiền theo phản hồi này**, không dùng số tạm tính của app.

### 4.4 Quy tắc tính tiền (app tạm tính đúng theo quy tắc này để hiển thị trước)

- `subtotal` = Σ `app_price × quantity` của các dòng **có giá**. Dòng `price = null` không cộng vào và bật `has_unpriced_items = true`.
- `shipping_fee` = `shipping_fee` của P1 khi `DELIVERY` **và** (`free_shipping_from = null` **hoặc** `subtotal < free_shipping_from`). Các trường hợp khác bằng 0.
- `total` = `subtotal + shipping_fee`.
- Đơn từ 50 triệu tiền hàng (sau giảm giá, chưa gồm phí giao) **vẫn nhận**, kèm `payment_to_confirm: true` để Hoa Nam gọi chốt thanh toán: xem `API_BO_SUNG_MOCK.md` mục 5.1.

### 4.5 Tồn kho

- SKU đang `PREORDER` **không được nhận** qua P2. Trả **422 `VALIDATION_FAILED`** với `errors["items.N.product_id"]`. App đưa hàng đặt trước qua yêu cầu tư vấn (P3), nên đây chỉ là lưới an toàn.
- Đặt nhiều hơn số còn lại: trả **422** với `errors["items.N.quantity"] = ["Kho chỉ còn 7 chiếc."]`. App ghi câu này ngay tại dòng hàng kèm nút lấy đúng số còn lại.
- SKU hết hàng thật tại thời điểm đặt cũng trả **422** như trên. Không trả 409, vì 409 dành riêng cho idempotency.

---

## 5. Bảng mã lỗi P1/P2 và cách app xử lý

| HTTP | `error_code` | `errors` | Ví dụ | App làm gì |
|---|---|---|---|---|
| 422 | `VALIDATION_FAILED` | theo field | [file](examples/p2-order.422-validation-failed.json) | Hiện lỗi đúng ô nhập; khách sửa rồi gửi lại |
| 422 | `CONSENT_REQUIRED` | `consent` | [file](examples/p2-order.422-consent-required.json) | Yêu cầu đồng ý lại |
| 422 | `PRIVACY_VERSION_MISMATCH` | `privacy_version` | [file](examples/p2-order.422-privacy-version-mismatch.json) | Tải lại P1, yêu cầu đồng ý lại |
| 409 | `IDEMPOTENCY_CONFLICT` | null | [file](examples/p2-order.409-idempotency-conflict.json) | Tạo khóa mới, cho khách xem lại đơn |
| 428 | `IDEMPOTENCY_KEY_REQUIRED` | null | [file](examples/p2-order.428-idempotency-key-required.json) | Như 409 |
| 429 | `RATE_LIMITED` | null | [file](examples/p2-order.429-rate-limited.json) | Báo chờ theo `Retry-After` |
| 503 | `FEATURE_DISABLED` | null | [file](examples/p2-order.503-feature-disabled.json) | Chuyển sang gửi yêu cầu tư vấn, giữ giỏ hàng |
| 503 | `MAINTENANCE` | null | | Như `FEATURE_DISABLED` |
| 5xx / timeout / mất mạng | bất kỳ | | | Nút "Thử lại" **cùng khóa** (đơn có thể đã được tạo) |

Mọi phản hồi lỗi **phải là envelope JSON** theo mục 1.1. Trang HTML lỗi của Nginx/Laravel làm app không biết lý do, khách chỉ thấy lỗi chung.

---

## 6. Checklist nghiệm thu cho BE

- [ ] Mọi file mẫu trong `examples/` có phản hồi thật cùng cấu trúc (so bằng mắt hoặc test JSON schema).
- [ ] Tiền là number nguyên, không phải chuỗi hay decimal.
- [ ] `meta` không có object lồng.
- [ ] Gửi P2 hai lần cùng khóa, cùng body → cùng `code`, lần 2 có `idempotent_replay: true`, WMS chỉ có 1 đơn, 1 thông báo.
- [ ] Gửi đồng thời 2 request cùng khóa → chỉ 1 đơn.
- [ ] Cùng khóa, body khác → 409.
- [ ] Thiếu `Idempotency-Key` → 428.
- [ ] SKU `PREORDER` hoặc hết hàng → 422 `items.N.product_id`.
- [ ] `requested_date` ngoài khoảng, điểm nhận đóng cửa ngày đó → 422 đúng field.
- [ ] Sản phẩm hết hàng trả `availability: "PREORDER"` (không biến mất khỏi danh sách).
- [ ] API sản phẩm public không có `warehouse_price` hay `sale_price1`.
- [ ] 429 có header `Retry-After`.
- [ ] CORS cho origin của Mini App; domain API được khai báo trong cấu hình Zalo Mini App.

---

## 7. Khác biệt so với tài liệu BE `DANH_SACH_API_DON_HANG_PV.md` — cần BE xác nhận

| # | Tài liệu BE | Chuẩn này | Lý do |
|---|---|---|---|
| 1 | `product_id: "uuid-sku"` (không nói rõ khi có biến thể) | `variants[].id`; không có biến thể thì dùng `id` sản phẩm | App cần biết chính xác ID gửi đi |
| 2 | Không nói về tồn kho khi đặt | 422 `items.N.product_id` khi `PREORDER`/hết hàng | Tránh nhận đơn không giao được |
| 3 | Không nói giá trị `availability` khi hết hàng | Luôn `PREORDER`, không `OUT_OF_STOCK` | Yêu cầu khách: hết hàng cho đặt trước |
| 4 | `district_name` | Tùy chọn. **Đề xuất thêm `ward_name`** (xã/phường) | Từ 01/07/2025 bỏ cấp huyện, còn 34 tỉnh |
| 5 | `province_code` ví dụ `"HN"` | Tùy chọn. Cần BE gửi bảng mã chuẩn (34 tỉnh) | Khớp `province_warehouses` |
| 6 | Không nêu giới hạn | 50 dòng × 9.999 | Chủ dự án chọn 50 dòng ngày 29/12/2026; trả trong P1 `limits` |
| 7 | SĐT ví dụ `0912…` | Luôn `0xxxxxxxxx` | Chỉ mục mù SĐT phải nhất quán |
| 8 | Không nêu replay trả gì | 200 + `meta.idempotent_replay: true` + đúng đơn cũ | App hiển thị lại kết quả, không tạo trùng |
| 9 | Không nêu thời gian giữ khóa | ≥ 24 giờ, chống đồng thời | Khách thử lại sau khi mất mạng |
| 10 | Không có đơn vị/quy cách thùng | Thêm `pack_size` (số chiếc/thùng) cho sản phẩm và SKU; `quantity` của P2 luôn tính theo chiếc | Nhập theo chiếc, xuất theo thùng (khách chốt 17/12/2026) |
