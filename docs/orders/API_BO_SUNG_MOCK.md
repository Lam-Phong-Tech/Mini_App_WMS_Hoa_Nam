# API còn thiếu — bản đề xuất kèm Mock (gửi DEV BE)

Phiên bản: **1.0 (17/12/2026)**. Bổ sung cho [`API_CONTRACT_PV_ORDERS.md`](API_CONTRACT_PV_ORDERS.md) (P1, P2) và P3 `POST /quote-requests` đang chạy thật.

Giao diện mới đã được làm xong trên **mock bám nghiệp vụ**. Mock nằm ở `src/services/dev-mock-commerce.ts`. Nó lưu đơn vào localStorage và tự chuyển trạng thái theo thời gian. BE chỉ cần dựng đúng các đầu API dưới đây, app tự chuyển sang gọi thật mà không phải sửa giao diện.

- Gốc URL: `https://<domain>/api/v1/public`.
- Envelope, kiểu dữ liệu và header theo **mục 1** của hợp đồng P1/P2. Tiền là số nguyên VND, thời điểm theo ISO 8601, chuỗi rỗng gửi `null`.
- Bộ kiểm tra dữ liệu mà app dùng nằm ở `src/services/backend-public-mappers.ts` (`mapBackendOrderDetail`, `mapBackendLocations`). Test tương ứng: `src/services/order-detail-mappers.test.ts`.

## 0. Tóm tắt — DEV cần làm gì

| # | API | Loại | Màn hình dùng | Ưu tiên | Không có thì sao |
|---|---|---|---|---|---|
| P4 | `POST /orders/lookup` | **Mới** | Đơn hàng của tôi, Chi tiết đơn, tra cứu đơn | **Cao** | Khách chỉ thấy biên nhận lúc đặt, không thấy trạng thái mới |
| P5 | `POST /orders/{code}/cancel` | **Mới** | Chi tiết đơn → Hủy đơn | **Cao** | Phải ẩn nút hủy, khách gọi hotline |
| P6 | `GET /locations/provinces` | **Mới** | Thanh toán → Tỉnh/Thành | Trung bình | App tự lùi về một ô địa chỉ tự do |
| P7 | `GET /locations/provinces/{code}/wards` | **Mới** | Thanh toán → Phường/Xã (gợi ý) | Trung bình | Khách tự gõ tên phường/xã |
| P1+ | `limits` trong `GET /fulfillment-options` | Bổ sung trường | Giỏ hàng, thanh toán | Trung bình | App dùng mức mặc định 50 dòng × 9.999 chiếc; BE phải nhận đủ 50 dòng |
| P1+, P2+, P4 | `confirm_payment_from` (P1), `payment_to_confirm` (P2, P4, P5), mục 5.1 | Bổ sung trường | Giỏ hàng, đặt xong, chi tiết đơn | **Cao** (chốt 29/12/2026) | App tự so với 50 triệu; không đổi được mức từ máy chủ |
| P2+ | `ward_name` trong `POST /orders` | Bổ sung trường | Thanh toán | Trung bình | Phường/xã chỉ nằm trong chuỗi `address` |
| SP | `pack_size`, `availability` (bắt buộc), `price` | Bổ sung trường | Thẻ SP, chi tiết, giỏ | **Cao** | Không quy đổi thùng; trạng thái hàng chưa xác nhận thì **khóa đặt hàng** |
| SP | `stock_quantity` (tổng hai kho), cho sản phẩm và từng `variants[]` | Bổ sung trường | Thẻ SP, tìm kiếm, chi tiết, so sánh, giỏ | **Cao** (khách chốt 27/12/2026) | Chỉ ghi "Sẵn hàng", không biết còn bao nhiêu, không chặn được đặt quá số trong kho |
| P3+ | Nhận diện yêu cầu **đặt trước** | Quy ước | Đặt trước khi hết hàng | Thấp | Sale đọc thẻ `[ĐẶT TRƯỚC: …]` ở đầu ghi chú |
| P8 | `POST /zalo/phone` | **Mới** | Thanh toán → "Điền nhanh từ Zalo" | Trung bình | Chỉ điền được họ tên, khách tự gõ SĐT |
| P9 | Gửi ZNS / tin OA khi đơn đổi trạng thái | **Mới (BE nội bộ)** | Không có màn hình riêng | Trung bình | Khách phải tự mở app để xem trạng thái |
| — | Khai báo `zalo_oa.id` trong `/config` | Dữ liệu | Màn đặt hàng thành công → "Quan tâm OA" | Trung bình | Ẩn nút "Quan tâm OA" |
| SP+ | `list_price`, `price_tiers` | Bổ sung trường | Thẻ SP (giá gạch ngang), chi tiết (bảng giá sỉ), giỏ | Trung bình | Không gạch giá, không có giá sỉ theo thùng |
| P10 | `GET /promotions` | **Mới** | Trang chủ → "Ưu đãi đang diễn ra" | Trung bình | Ẩn khối ưu đãi |
| P11 | `POST /vouchers/quote` | **Mới** | Kiểm tra đơn → "Mã giảm giá" | Trung bình | Khách vẫn gõ được mã nhưng app báo không kiểm tra được và không cho đặt kèm mã |
| P2++ | `voucher_code` (gửi), `discount` (trả) trong `POST /orders` | Bổ sung trường | Đặt hàng, chi tiết đơn | Trung bình | Không áp dụng được mã |
| P12 | `GET /products?sort=best_selling` | Bổ sung giá trị `sort` | Trang chủ → "Sản phẩm bán chạy"; Danh sách → "Xem thêm" | Trung bình | Ẩn khối "Sản phẩm bán chạy" |

Thứ tự làm đề xuất:
1. Trường sản phẩm.
2. P4.
3. P5.
4. P1+ và P2+.
5. P6 và P7.

---

## 1. Trạng thái đơn — dùng chung cho P4, P5

| Mã | Nhãn trên app | Ý nghĩa |
|---|---|---|
| `NEW` | Đã tiếp nhận | Đơn vừa tạo, chờ Hoa Nam gọi xác nhận |
| `CONFIRMED` | Đã xác nhận | Đã gọi xác nhận giá, số lượng, lịch nhận |
| `PREPARING` | Đang chuẩn bị | Kho đang soạn hàng |
| `SHIPPING` | Đang giao | Chỉ dùng cho **giao tận nơi** |
| `READY` | Sẵn sàng nhận | Chỉ dùng cho **nhận tại cửa hàng** |
| `DONE` | Hoàn tất | Đã giao hoặc khách đã nhận |
| `CANCELLED` | Đã hủy | Do khách hủy (P5) hoặc do Hoa Nam hủy |

Luồng trạng thái:
- Giao tận nơi: `NEW → CONFIRMED → PREPARING → SHIPPING → DONE`.
- Nhận tại cửa hàng: `NEW → CONFIRMED → PREPARING → READY → DONE`.
- `CANCELLED` có thể xảy ra từ `NEW` hoặc `CONFIRMED`.

**Quy tắc hủy:** khách chỉ được tự hủy khi đơn ở `NEW` hoặc `CONFIRMED`. Từ `PREPARING` trở đi, app ẩn nút hủy, kể cả khi BE trả `can_cancel: true`.

Mock tự chuyển trạng thái để xem thử: sau 2 phút sang `CONFIRMED`, 5 phút sang `PREPARING`, 10 phút sang `SHIPPING` hoặc `READY`, 20 phút sang `DONE`.

---

## 2. P4 — `POST /orders/lookup` (tra cứu đơn)

Tra cứu bằng **mã đơn + số điện thoại đặt hàng**. Đây là cách xác thực duy nhất vì app chưa có đăng nhập.

Dùng **POST** để số điện thoại nằm trong body, không lộ trong URL, log truy cập hay lịch sử trình duyệt.

**Request**

```json
{ "code": "PV-2612-00001", "phone": "0901234567" }
```

- `code`: không phân biệt hoa thường, `^[A-Z0-9-]{4,32}$`.
- `phone`: dạng nội địa `0xxxxxxxxx`. App đã chuẩn hóa `+84` thành `0` trước khi gửi.

**Response 200** (`data` = `PublicOrderDetail`)

```json
{
  "order_id": "8a0c…",
  "code": "PV-2612-00001",
  "status": "CONFIRMED",
  "fulfillment_method": "DELIVERY",
  "requested_date": "2026-12-19",
  "time_slot": "08-12",
  "time_slot_label": "Sáng (8:00 – 12:00)",
  "subtotal": 2580000,
  "shipping_fee": 30000,
  "total": 2610000,
  "has_unpriced_items": false,
  "created_at": "2026-12-17T08:00:00+07:00",
  "updated_at": "2026-12-17T08:02:00+07:00",
  "payment_method": "COD",
  "payment_to_confirm": false,
  "recipient_name": "N. V. An",
  "recipient_phone": "0901***567",
  "address": "*** Phường Bến Thành, Thành phố Hồ Chí Minh",
  "province_name": "Thành phố Hồ Chí Minh",
  "ward_name": "Phường Bến Thành",
  "pickup_point": null,
  "note": "Gọi trước khi giao",
  "items": [
    { "product_id": "uuid-sku", "name": "Máy khoan pin 20V", "code": "DCPL2045", "variant_name": null,
      "unit": "Chiếc", "quantity": 2, "unit_price": 1290000, "line_total": 2580000, "pack_size": 6 }
  ],
  "history": [
    { "status": "NEW", "at": "2026-12-17T08:00:00+07:00", "note": null },
    { "status": "CONFIRMED", "at": "2026-12-17T08:02:00+07:00", "note": "Đã gọi xác nhận" }
  ],
  "can_cancel": true,
  "cancel_reason": null
}
```

| Trường | Bắt buộc | Ghi chú |
|---|---|---|
| Các trường của P2 (`order_id` … `created_at`) | có | Giống phản hồi 201 của P2 |
| `payment_method` | có | `COD` khi giao tận nơi, `AT_STORE` khi nhận tại cửa hàng |
| `payment_to_confirm` | nên có | `true` khi đơn từ mức phải gọi chốt thanh toán (mục 5.1) |
| `recipient_name`, `recipient_phone` | có | **Phải che bớt**, ví dụ `N. V. An` và `0901***567`. Không trả nguyên văn |
| `address` | không | Che số nhà và đường; chỉ giữ phường/xã và tỉnh/thành |
| `pickup_point` | khi PICKUP | `{name, address, phone, open_time, close_time, maps_url}`. `maps_url` phải là `https://`; app dùng nó để mở Google Maps, bản đồ nhỏ dựng theo `address` |
| `items` | có, ≥ 1 dòng | Giá **chốt tại lúc đặt**, không phải giá hiện tại. `unit_price: null` nghĩa là sản phẩm chưa có giá |
| `history` | có (có thể rỗng) | App tự sắp xếp theo `at`. `note` là ghi chú công khai viết cho khách đọc ("Bạn đã hủy đơn.", không viết "Khách hủy đơn"), **không** chứa ghi chú nội bộ |
| `can_cancel` | có | BE quyết định; app vẫn tự chặn khi trạng thái không phải `NEW`/`CONFIRMED` |
| `cancel_reason` | không | Nhãn lý do hủy, hiển thị khi `CANCELLED` |
| `updated_at` | không | Mặc định lấy `created_at` |

App **từ chối cả phản hồi** nếu thiếu một trong các trường sau: `payment_method`, `items`, `recipient_name`, `recipient_phone`.

**Lỗi**

| HTTP | `error_code` | Khi nào | App làm gì |
|---|---|---|---|
| 422 | `VALIDATION_FAILED` | Sai định dạng mã hoặc SĐT; `errors.code` / `errors.phone` | Báo lỗi ở ô nhập |
| 404 | `ORDER_NOT_FOUND` | Không có mã **hoặc** SĐT không khớp | "Không tìm thấy đơn…" |
| 429 | `RATE_LIMITED` | Quá 5 lần tra sai trong 1 phút (theo IP / thiết bị) | Báo chờ theo `Retry-After` / `meta.retry_after_seconds` |

**Bảo mật (bắt buộc):**
- Sai mã và sai số điện thoại phải trả **cùng một lỗi**, `ORDER_NOT_FOUND`. Nếu hai trường hợp trả khác nhau, người ngoài có thể dò ra mã đơn nào tồn tại.
- Có giới hạn số lần tra cứu sai.
- Không đưa số điện thoại vào log ở dạng rõ.

---

## 3. P5 — `POST /orders/{code}/cancel` (khách tự hủy)

Header bắt buộc `Idempotency-Key` theo quy tắc của P2. App tạo một khóa cho mỗi lần mở form hủy và dùng lại khóa đó khi bấm "Thử lại".

**Request**

```json
{ "phone": "0901234567", "reason_code": "CHANGED_MIND", "note": null }
```

| `reason_code` | Nhãn |
|---|---|
| `CHANGED_MIND` | Không còn nhu cầu |
| `WRONG_ITEMS` | Đặt nhầm sản phẩm hoặc số lượng |
| `WRONG_ADDRESS` | Sai thông tin nhận hàng |
| `DELIVERY_TIME` | Thời gian nhận không phù hợp |
| `OTHER` | Lý do khác (app bắt nhập `note`) |

- `note`: tối đa 500 ký tự.

**Response 200:** `PublicOrderDetail` giống P4, với `status: "CANCELLED"`, `can_cancel: false`, `cancel_reason` có nội dung và `history` có thêm mốc `CANCELLED`.

**Lỗi**

| HTTP | `error_code` | Khi nào | App làm gì |
|---|---|---|---|
| 422 | `VALIDATION_FAILED` | Thiếu hoặc sai `reason_code`, `note` quá dài | Báo lỗi trong form |
| 404 | `ORDER_NOT_FOUND` | Sai mã hoặc sai SĐT | Báo lỗi |
| 409 | `ORDER_NOT_CANCELLABLE` | Đơn đã sang `PREPARING` trở đi, hoặc đã hủy | "Đơn đã được chuẩn bị, vui lòng gọi hotline", rồi tải lại đơn |
| 409 | `IDEMPOTENCY_CONFLICT` | Cùng khóa nhưng body khác | Tạo khóa mới |
| 428 | `IDEMPOTENCY_KEY_REQUIRED` | Thiếu khóa | Như 409 |

Gửi lại cùng khóa và cùng body phải trả **đúng kết quả cũ** (200), kèm `meta.idempotent_replay: true`.

Sau khi hủy, BE cần báo cho sale hoặc kho, ví dụ bằng thông báo nội bộ hoặc ZNS. Mock không làm bước này.

---

## 4. P6 / P7 — Danh mục hành chính (sau sáp nhập 01/07/2025)

> **Nguồn dữ liệu: AddressKit (Casso)** — https://addresskit.cas.so, dữ liệu Cục Thống kê, đúng theo thời điểm, không cần khóa API.
> - `GET https://production.cas.so/address-kit/latest/provinces` → `{ provinces: [{ code, name, administrativeLevel, … }] }` (34 tỉnh/thành)
> - `GET https://production.cas.so/address-kit/latest/provinces/{code}/communes` → `{ communes: [{ code, name, provinceCode, … }] }`
>
> **CORS:** AddressKit chỉ cho tên miền của Casso gọi trực tiếp (kiểm tra 18/12/2026: `addresskit.cas.so`, `localhost:3000`); tên miền Zalo Mini App bị chặn. Vì vậy app đã làm sẵn:
> 1. Gọi AddressKit qua `VITE_ADDRESS_KIT_URL` (khi chạy thử là proxy `/address-kit-proxy` của Vite).
> 2. Lỗi thì gọi P6/P7 của backend; P6/P7 lỗi nữa thì khách tự gõ địa chỉ.
>
> **Việc của BE (chọn 1):** (a) dựng proxy `GET /address-kit/latest/...` chuyển tiếp nguyên văn tới AddressKit (có cache, dữ liệu chỉ đổi theo nghị quyết) rồi đặt `VITE_ADDRESS_KIT_URL=https://<api>/address-kit`; hoặc (b) P6/P7 đọc từ AddressKit và trả `{ code, name }` như dưới. Mã tỉnh/xã của AddressKit là mã hành chính chính thức, P2 kiểm tra theo bộ mã này.

Áp dụng mô hình **2 cấp: Tỉnh/Thành → Phường/Xã**, đã bỏ cấp quận/huyện. Có 34 tỉnh/thành.

- `GET /locations/provinces` trả `[{ "code": "01", "name": "Thành phố Hà Nội" }, …]`.
- `GET /locations/provinces/{code}/wards` trả `[{ "code": "26734", "name": "Phường Bến Thành" }, …]`. Mã tỉnh không tồn tại thì trả 404 `RESOURCE_NOT_FOUND`.

Yêu cầu:
- `code` lấy theo **mã đơn vị hành chính chính thức**. Mock đang dùng mã tạm (`01`, `79`, `48`… và phường `79-DEV-001`), **BE cần xác nhận lại bộ mã**.
- Nên cache dài, ví dụ `Cache-Control: max-age=86400`.
- App bỏ các dòng thiếu `code` hoặc `name` và bỏ mã trùng.

App xử lý như sau:
- Không tải được P6 thì app lùi về **một ô địa chỉ tự do** như cũ, khách vẫn đặt được.
- Không tải được P7 thì khách **tự gõ** tên phường/xã.
- P2 kiểm tra `province_code` theo danh sách của P6.

---

## 5. Bổ sung cho API đã có

### 5.1 P1 `GET /fulfillment-options` — thêm `limits`

```json
"limits": { "max_items": 50, "max_quantity": 9999 }
```

- `max_items`: số dòng sản phẩm tối đa trong một đơn, từ 1 đến 200. **Chủ dự án chọn 50 ngày 29/12/2026** (trước là 20): P2, P11 và tra cứu P4 phải nhận đủ 50 dòng.
- `max_quantity`: số lượng tối đa cho mỗi dòng, tính theo **chiếc**, từ 1 đến 1.000.000.
- Thiếu `limits` hoặc giá trị sai thì app dùng mức mặc định 50 dòng × 9.999 chiếc; P2 vẫn là nơi chặn cuối.
- `GET /products?ids[]=` nhận tối đa 50 mã mỗi lượt; giỏ có nhiều mã hơn thì app tự chia lượt.

#### Đơn lớn: `confirm_payment_from` (P1) và `payment_to_confirm` (P2, P4, P5)

Chủ dự án chọn ngày 29/12/2026: đơn từ 50 triệu **vẫn nhận**, Hoa Nam gọi khách để chốt thanh toán. Không trả lỗi, không chặn.

```json
"confirm_payment_from": 50000000
```

| Trường | Nơi trả | Kiểu | Ghi chú |
|---|---|---|---|
| `confirm_payment_from` | P1 | số nguyên VND hoặc `null` | Mức bắt đầu phải gọi chốt. `null` là không áp dụng. Không gửi thì app dùng 50.000.000 |
| `payment_to_confirm` | P2, P4, P5 | boolean | Máy chủ tự tính lúc nhận đơn và **lưu theo đơn**: `subtotal − discount >= confirm_payment_from`. Đúng bằng mức cũng là `true`. Không tính phí giao; dòng chờ báo giá chưa có tiền nên chưa cộng |

- App chỉ dùng số tự tính để báo trước ở giỏ. Sau khi đặt, app theo `payment_to_confirm` của máy chủ; thiếu trường này thì app so với 50.000.000, nên **đổi mức khác 50 triệu thì bắt buộc gửi `payment_to_confirm`**.
- Khi `true`, app ghi "Hoa Nam gọi chốt thanh toán" thay cho "Thanh toán khi nhận hàng / Chưa cần trả trước". `payment_method` vẫn gửi như cũ.
- WMS nên đánh dấu các đơn này để nhân viên gọi trước khi soạn hàng.

### 5.2 P2 `POST /orders` — thêm `ward_name`

- Khi giao tận nơi, app gửi `province_code`, `province_name` và thêm `ward_name` (2–100 ký tự).
- `address` lúc này là chuỗi đã ghép: `"<số nhà, đường>, <phường/xã>, <tỉnh/thành>"`.
- BE nên lưu `ward_name` thành cột riêng để xếp tuyến giao.
- Mock từ chối `province_code` không có trong P6.

### 5.3 Sản phẩm public — `availability`, `pack_size`, `price`

| Trường | Kiểu | Ghi chú |
|---|---|---|
| `availability` | `IN_STOCK` \| `PREORDER` \| `OUT_OF_STOCK` | **Bắt buộc gửi.** Không gửi thì app vẫn hiển thị "Sẵn hàng" nhưng **khóa đặt hàng** (`availability_confirmed: false`) |
| `pack_size` | số nguyên ≥ 2 hoặc `null` | Số chiếc trong 1 thùng. App đặt theo **chiếc**, chỉ hiển thị quy đổi: "2 thùng + 4 chiếc lẻ · 24 chiếc/thùng" |
| `price` | số nguyên VND hoặc `null` | `null` nghĩa là "Liên hệ"; vẫn đặt được, giá báo khi xác nhận đơn |

Các trường này áp dụng cho cả sản phẩm và từng biến thể SKU.

### 5.4 P3 `POST /quote-requests` — nhận diện đặt trước (tùy chọn)

Khi khách đăng ký đặt trước sản phẩm hết hàng, app gửi P3 với `note` bắt đầu bằng `[ĐẶT TRƯỚC: <mã SP>, …]`.

- BE **không bắt buộc** sửa gì.
- Nếu muốn lọc riêng, đề xuất thêm trường `intent: "CONSULT" | "PREORDER"`, mặc định `CONSULT`.
- Mock đã tự gắn `intent` dựa vào thẻ này.

---

## 5b. P8 — `POST /zalo/phone` (điền nhanh số điện thoại từ Zalo)

App gọi `getPhoneNumber()` của Zalo Mini App SDK sau khi khách đồng ý. SDK chỉ trả về một **token**, không trả số điện thoại. Token chỉ dùng được 1 lần và hết hạn sau 2 phút. BE đổi token lấy số điện thoại bằng **secret key của Mini App**; key này tuyệt đối không được đưa vào app.

**Request**

```json
{ "token": "<token từ getPhoneNumber>" }
```

Header `X-Request-ID` như mọi request khác.

**Response 200:** `{ "phone": "0901234567" }`. Số phải ở dạng nội địa `0xxxxxxxxx`, BE tự đổi `84…` thành `0…`.

**Lỗi**

| HTTP | `error_code` | Khi nào | App làm gì |
|---|---|---|---|
| 422 | `ZALO_TOKEN_INVALID` | Token sai, hết hạn hoặc đã dùng | "Chưa lấy được thông tin từ Zalo. Vui lòng nhập tay." |
| 429 | `RATE_LIMITED` | Gọi quá nhiều | Như trên |

**Bảo mật (bắt buộc):**
- Không lưu số điện thoại lấy từ token nếu khách chưa đặt hàng.
- Không ghi token hay số điện thoại vào log.

Họ tên lấy trực tiếp từ `getUserInfo()` trên app, không cần BE. Cả hai quyền (thông tin cá nhân và số điện thoại) phải được **khai báo và duyệt trên Zalo Mini App Console** trước khi phát hành.

## 5c. P9 — Thông báo trạng thái đơn qua Zalo (nội bộ BE)

Mục đích: khách không phải tự mở app, Hoa Nam chủ động báo cho khách. Đây là cách giữ chân khách hiệu quả nhất.

- **Khi nào gửi:** đơn chuyển sang `CONFIRMED`, `SHIPPING` / `READY`, `DONE` hoặc `CANCELLED`. Nội dung gồm mã đơn, trạng thái và tổng tiền. Nút trong tin mở lại app tại `/orders/{code}`.
- **Kênh gửi:**
  - **ZNS** gửi theo số điện thoại đặt hàng. Cần đăng ký mẫu tin (template) trên Zalo Cloud Account và chịu phí theo tin.
  - Hoặc **tin OA** nếu khách đã "Quan tâm OA". App đã có nút này ở màn đặt hàng thành công.
- **Cấu hình cần có:** `/config` phải trả `zalo_oa.id`. Mock đang để `null`, nên ở chế độ DEV nút chỉ mô phỏng.

App không gọi API nào cho P9.

## 5d. Giá niêm yết và giá sỉ theo số lượng (trường sản phẩm)

Áp dụng cho cả sản phẩm và từng biến thể SKU, cùng chỗ với `price`.

| Trường | Kiểu | Ghi chú |
|---|---|---|
| `list_price` | số nguyên VND hoặc `null` | Giá niêm yết, app gạch ngang và tính "−x%". **Chỉ hiển thị khi lớn hơn `price`**; nhỏ hơn hoặc bằng thì app bỏ qua |
| `price_tiers` | mảng `{ min_quantity, unit_price }` | Giá mỗi **chiếc** khi mua từ `min_quantity` chiếc. Ví dụ thùng 20 chiếc: `[{ "min_quantity": 20, "unit_price": 184300 }, { "min_quantity": 100, "unit_price": 178600 }]` |

Quy tắc với `price_tiers` (app tự lọc nếu sai):
- `min_quantity` là số nguyên ≥ 2. Nên là bội số của `pack_size` để app hiện "Từ 1 thùng (20 chiếc)".
- `unit_price` phải **nhỏ hơn** `price` và giảm dần khi số lượng tăng.
- Tối đa 5 bậc.
- Đơn vẫn đặt theo **chiếc**. P2 tự tính lại theo bậc; giá app hiển thị chỉ để xem trước.

Hiển thị:
- Trên thẻ: "Giá sỉ từ 1 thùng (20 chiếc) −3%".
- Trên chi tiết: bảng các bậc, tô bậc đang áp dụng, cùng gợi ý "Thêm 19 chiếc để được 184.300 ₫/chiếc" có nút "Lấy 20 chiếc".
- Trong giỏ: "Đã áp dụng giá sỉ, tiết kiệm …" và "Thêm 80 chiếc để được …".

Không bịa khuyến mãi: app không hiển thị đồng hồ đếm ngược, "chỉ còn X sản phẩm" hay đánh giá giả. Ngày kết thúc chỉ lấy từ `ends_at` thật.

## 5e. P10 — `GET /promotions` (ưu đãi đang chạy)

**Response 200:** mảng, tối đa 6 phần tử. BE chỉ trả chương trình **đang chạy**; app cũng tự lọc theo `starts_at`/`ends_at`.

```json
[
  {
    "id": "promo-hoanam5",
    "title": "Giảm 5% cho đơn từ 1 triệu",
    "subtitle": "Nhập mã HOANAM5 khi đặt hàng, giảm tối đa 200.000 ₫.",
    "badge": "-5%",
    "starts_at": null,
    "ends_at": "2026-12-31T16:59:59Z",
    "voucher_code": "HOANAM5",
    "link": null,
    "tone": "primary"
  },
  {
    "id": "promo-carton",
    "title": "Mua theo thùng, giá tốt hơn",
    "subtitle": "Dụng cụ cầm tay lấy từ 1 thùng giảm thêm 3%.",
    "badge": "Giá sỉ",
    "starts_at": null,
    "ends_at": null,
    "voucher_code": null,
    "link": { "domain": "HAND_TOOLS", "category": null, "q": null },
    "tone": "warm"
  }
]
```

| Trường | Ghi chú |
|---|---|
| `voucher_code` | Có mã thì thẻ hiện nút "Dùng mã …". Mã chỉ gồm `A–Z`, `0–9` và `-`, dài 3–20 ký tự |
| `link` | Không có mã thì thẻ hiện "Xem sản phẩm", mở danh sách lọc theo `domain`/`category`/`q` |
| `tone` | `primary` (xanh), `warm` (cam), `success` (xanh lá). Giá trị lạ được hiểu là `primary` |
| `ends_at` | ISO 8601. App hiện "Đến hết dd/mm"; `null` hiện "Áp dụng thường xuyên" |

`title` và `subtitle` là chữ thuần, không chứa HTML.

## 5e2. P12 — `GET /products?sort=best_selling` (sản phẩm bán chạy)

Dùng lại API danh sách sản phẩm đã có, chỉ thêm một giá trị cho tham số `sort`. Response giữ nguyên dạng trang sản phẩm hiện tại.

**Request mẫu:** `GET /products?sort=best_selling&limit=8`

| Quy tắc | Ghi chú |
|---|---|
| Thứ tự | Giảm dần theo **số chiếc đã bán trong 30 ngày gần nhất**, chỉ tính đơn đã giao/hoàn tất (không tính đơn hủy) |
| Hòa | Xếp tiếp theo thứ tự `featured` hiện có |
| Lọc | Chỉ sản phẩm công khai; vẫn áp các tham số `domain`, `category`, `q` nếu có |
| Không có dữ liệu bán | Sản phẩm vẫn trả về, xếp sau các sản phẩm đã bán |
| Không hỗ trợ | Nếu BE chưa làm, trả lỗi 400 cho `sort` lạ: app tự ẩn khối "Sản phẩm bán chạy" |

App **không** hiển thị số lượng đã bán, chỉ dùng thứ tự. Mock: thứ hạng cố định `DEV_PREVIEW_SALES_RANK` trong `src/services/public-api.ts`.

## 5e3. P13 — `cover_media.cutout_url` (ảnh máy đã tách nền)

Giao diện mới đặt máy trên nền tối ở banner trang chủ và trang chi tiết. Ảnh hiện tại là JPG nền trắng nên app phải đặt trong khung trắng.

- **Bổ sung:** trường tùy chọn `cutout_url` (chuỗi hoặc `null`) trong `cover_media` và từng phần tử `gallery`: ảnh WebP hoặc PNG nền trong suốt, cạnh dài khoảng 900px, máy nằm trọn trong khung, không kèm chữ quảng cáo.
- **Khi thiếu:** app tiếp tục dùng `url` trong khung trắng như hiện nay. App chưa đọc trường này; sẽ đấu vào khi BE có.

## 5f. P11 — `POST /vouchers/quote` (kiểm tra mã giảm giá)

App gọi mỗi khi khách nhập mã, đổi số lượng hoặc đổi cách nhận hàng. BE **tính trên giỏ hàng thật** theo đúng quy tắc của P2 (giá bậc, phí giao, ngưỡng miễn phí giao).

**Request**

```json
{
  "code": "HOANAM5",
  "items": [{ "product_id": "<SKU>", "quantity": 20 }],
  "fulfillment_method": "DELIVERY"
}
```

**Response 200**

```json
{
  "code": "HOANAM5",
  "title": "Giảm 5% đơn từ 1.000.000 ₫ (tối đa 200.000 ₫)",
  "discount": 188000,
  "shipping_discount": 0,
  "min_subtotal": 1000000,
  "ends_at": "2026-12-31T16:59:59Z"
}
```

- `discount` là số tiền giảm trên **tiền hàng**.
- `shipping_discount` là số tiền phí giao được miễn (chỉ khi `DELIVERY`).
- Kết quả phải có ít nhất một trong hai giá trị lớn hơn 0.

**Lỗi**

| HTTP | `error_code` | Khi nào | `errors.code[0]` ví dụ |
|---|---|---|---|
| 422 | `VALIDATION_FAILED` | Mã sai định dạng, giỏ trống | "Nhập mã giảm giá gồm 3–20 chữ hoặc số." |
| 422 | `VOUCHER_INVALID` | Không có mã, mã hết hạn hoặc hết lượt | "Mã giảm giá đã hết hạn." |
| 422 | `VOUCHER_NOT_APPLICABLE` | Chưa đủ điều kiện | "Mua thêm 45.000 ₫ để dùng mã này." / "Mã này chỉ áp dụng khi giao hàng tận nơi." (app hiện nguyên câu máy chủ trả ở `errors.code[0]`, nên viết câu nói rõ khách cần làm gì) |
| 429 | `RATE_LIMITED` | Thử mã quá nhiều | Chống dò mã: đề xuất 10 lần/phút/thiết bị |

App hiển thị nguyên văn `errors.code[0]`, nên câu này phải ngắn và dễ hiểu với khách.

### 5.5 P2 `POST /orders` — thêm `voucher_code` và `discount`

- **Request:** thêm `voucher_code` (tùy chọn). App chỉ gửi mã mà P11 vừa chấp nhận.
- **Response:** thêm `discount` (số nguyên ≥ 0) và `voucher_code`.
- **Công thức:** `total = subtotal − discount + shipping_fee`. Trong đó:
  - `subtotal` đã tính theo `price_tiers`;
  - `shipping_fee` là phí **sau khi** áp mã miễn phí giao.
- **Mã không còn hợp lệ lúc đặt** (hết hạn, hết lượt, giỏ đổi): trả 422 `VOUCHER_INVALID` hoặc `VOUCHER_NOT_APPLICABLE` kèm `errors.voucher_code`. **Không tạo đơn với giá khác.** App sẽ kiểm tra lại mã và cho khách chọn bỏ mã.
- P4 (tra cứu) trả `discount` và `voucher_code` giống P2.
- Mỗi lần dùng mã được tính theo đơn đã tạo. Nếu khách hủy đơn (P5), BE tự hoàn lượt dùng.

## 6. Dữ liệu demo trong Mock

Chạy: `npx vite --mode order-preview`. Dữ liệu mẫu nằm ở `src/services/dev-mock-commerce.ts`.

| Mã đơn | SĐT | Tình huống |
|---|---|---|
| `PV-900001` | `0901234567` | Giao tận nơi, tạo 12 phút trước, đang `SHIPPING` (không hủy được) |
| `PV-900002` | `0901234567` | Nhận tại cửa hàng, tạo 26 giờ trước, đã `DONE` |
| `PV-xxxxxx` | SĐT đã nhập | Đơn khách tự đặt trên app; 2 phút đầu còn hủy được |

**Khuyến mãi và mã giảm giá mẫu:**

| Mã | Điều kiện | Kết quả |
|---|---|---|
| `HOANAM5` | Tiền hàng từ 1.000.000 ₫ | Giảm 5%, tối đa 200.000 ₫, làm tròn xuống nghìn |
| `FREESHIP` | Giao tận nơi, tiền hàng từ 500.000 ₫, đơn còn phí giao | Miễn phí giao |
| `THANG8` | — | Đã hết hạn, dùng để thử báo lỗi |

Giá sỉ mẫu: các sản phẩm có `pack_size` (D020501, D130109, D051612B, DJZ03-6) giảm 3% từ 1 thùng và 6% từ 5 thùng. Giá niêm yết mẫu có ở DCPL2045, DCZC02-26, DDF07-100 và DCPR16351.

"Điền nhanh từ Zalo" ở chế độ DEV trả về **Nguyễn Văn An · 0901234567**, với token dạng `DEV-ZALO-…` dùng được 1 lần.

Xóa key `hn-dev-mock-commerce-v1` trong localStorage để làm lại từ đầu.

## 7. Checklist nghiệm thu cho BE

- [ ] P4 trả `ORDER_NOT_FOUND` **giống hệt nhau** cho sai mã và sai SĐT; có giới hạn 429.
- [ ] P4/P5 che tên, SĐT, địa chỉ; `history.note` không lộ ghi chú nội bộ.
- [ ] P5 chặn hủy từ `PREPARING` trở đi (409); idempotent theo `Idempotency-Key`.
- [ ] `items` của P4 dùng giá chốt lúc đặt; tổng tiền khớp P2.
- [ ] P6/P7 dùng mã hành chính chính thức sau 01/07/2025; P2 kiểm tra `province_code`.
- [ ] Sản phẩm luôn gửi `availability`; có `pack_size` cho hàng xuất theo thùng.
- [ ] Mọi lỗi trả envelope JSON, không trả trang HTML.
- [ ] P8 đổi token phía server bằng secret key; không log token hay SĐT; token dùng lại trả `ZALO_TOKEN_INVALID`.
- [ ] `/config` trả `zalo_oa.id`; P9 có mẫu ZNS hoặc tin OA cho 4 mốc trạng thái.
- [ ] `list_price` chỉ gửi khi lớn hơn `price`; `price_tiers` giảm dần, `min_quantity` là bội số `pack_size` với hàng xuất thùng.
- [ ] P2 tính `subtotal` theo `price_tiers`; `total = subtotal − discount + shipping_fee`.
- [ ] P11 và P2 dùng **chung một hàm** tính mã; mã không hợp lệ lúc đặt thì trả 422, không tự đổi giá.
- [ ] P10 chỉ trả chương trình đang chạy, `ends_at` là thời điểm thật; không dùng đếm ngược giả.
- [ ] P11 có giới hạn tần suất để chống dò mã.
- [ ] Kiểm dữ liệu vào theo [`LUAT_NHAP_LIEU.md`](LUAT_NHAP_LIEU.md) (độ dài, ký tự cho phép, làm sạch ký tự ẩn).
