# Phân tích & đề xuất: Đặt hàng trực tiếp trên Mini App PV

Ngày: 17/12/2026 · Nhánh mini app: `mini_product` · Tài liệu nguồn: `DANH_SACH_API_DON_HANG_PV.md` (bản có mục **3b – giá `app_price`**; bản cũ dùng `sale_price1` đã bị thay thế).

> Hợp đồng API chuẩn giao cho BE: [`API_CONTRACT_PV_ORDERS.md`](API_CONTRACT_PV_ORDERS.md) (kèm JSON mẫu trong `examples/`).
> API còn thiếu, đang chạy bằng mock: [`API_BO_SUNG_MOCK.md`](API_BO_SUNG_MOCK.md) (tra cứu đơn P4, hủy đơn P5, tỉnh/phường P6/P7).

Mục tiêu giai đoạn này: **luồng đặt hàng thật chạy ổn định, an toàn dữ liệu, không mất đơn, không trùng đơn**. UI/UX làm sau, tái sử dụng giao diện đặt hàng mô phỏng đã có.

---

## 1. Yêu cầu khách ↔ API BE ↔ hiện trạng mini app

| Yêu cầu khách | API BE đã có | Mini app hiện tại | Khoảng trống |
|---|---|---|---|
| Đặt hàng trực tiếp, đẩy đơn về hệ thống | P1 `GET /public/fulfillment-options`, P2 `POST /public/orders` | Giỏ hàng + thanh toán **mô phỏng** (`src/order-preview/*`, `src/pages/order-preview.tsx`): giá giả, phí ship cứng 30.000đ, chỉ chạy bản DEV, không gọi API | Phải viết lại lớp dữ liệu: giá thật, gọi P1/P2, idempotency, xử lý lỗi |
| Hiển thị giá | `price` trong API sản phẩm public (= `app_price`, `null` = "Liên hệ") | `ProductCardDto` chưa có `price`; mapper bỏ qua; `SCOPE_LOCK.md` đang **cấm** hiển thị giá/giỏ/đơn | Thêm trường, cập nhật SCOPE_LOCK và các test chặn giá |
| Hiển thị hàng sẵn có trong kho | **Không có trường mới.** Chỉ có `availability` cũ (`IN_STOCK`/`PREORDER`) | Hiện nhãn "Sẵn hàng"/"Đặt trước"; mapper **ẩn hẳn** sản phẩm có trạng thái khác (vd. `OUT_OF_STOCK`) | Cần BE xác nhận `availability` được tính từ tồn kho thật, và hàng hết phải trả `PREORDER` (không phải `OUT_OF_STOCK`, vì app sẽ ẩn mất) |
| Hết hàng → để lại thông tin đặt trước | P3 `POST /public/quote-requests` (đã có) | Luồng yêu cầu tư vấn đã chạy thật, có idempotency, retry | P2 không nói có nhận dòng `PREORDER` hay không → cần chốt (đề xuất bên dưới) |
| Đơn vị tính (chiếc/thùng) | **Không có.** Dòng hàng P2 chỉ có `product_id` + `quantity` | Biến thể có thể mang thuộc tính `unit` (mapper đọc `variant.unit`) | Cần chốt mô hình (xem mục 4) |

---

## 2. Rủi ro / lỗi phát hiện khi rà soát (xếp theo mức độ)

### Nghiêm trọng – phải xử lý trước khi chạy thật

1. **Idempotency-Key của app sẽ bị P2 từ chối khoảng 1/4 số lần.**
   `generateIdempotencyKey()` (`src/services/quote-service.ts`) sinh ký tự từ bảng `A-Za-z0-9._~-`. P2 chỉ cho phép `A-Z a-z 0-9 - _ . :` → **không có `~`**. Với khóa 24 ký tự (mỗi ký tự có xác suất 3/256 là `~`), xác suất khóa chứa ít nhất một `~` ≈ 25%. Cần bộ sinh khóa riêng cho đơn hàng (hoặc bỏ `~` khỏi bảng chung sau khi xác nhận P3 cũng chấp nhận).
2. **`product_id` trong P2 là "uuid-sku", còn app đang gửi `product_id` (mã sản phẩm public) + `variant_id` riêng.**
   Nếu sản phẩm public là hồ sơ PV gom nhiều SKU (biến thể), app gửi sai ID → 422 `items.0.product_id`. Cần BE chốt: P2 nhận ID nào khi sản phẩm có biến thể?
3. **Không có kiểm tra tồn kho khi đặt đơn.** P2 không nêu việc chặn/giữ hàng. Nếu khách đặt sản phẩm `IN_STOCK` nhưng kho thực đã hết, đơn vẫn vào `NEW`. Cần BE chốt: (a) P2 có từ chối khi hết hàng không (mã lỗi gì), hay (b) chấp nhận rồi để kho xử lý/hủy với lý do `OUT_OF_STOCK`.
4. **Tỉnh/quận theo địa giới cũ.** P2 yêu cầu `province_code`, `province_name`, `district_name`. Từ 01/07/2025 Việt Nam còn **34 tỉnh/thành** và **bỏ cấp huyện** (chính quyền 2 cấp: tỉnh – xã/phường). Cần BE chốt bảng mã tỉnh (khớp với `province_warehouses` dạng `"HN"`), và thay `district_name` bằng `ward_name` (xã/phường) hoặc để tùy chọn. P1 cũng **không trả danh sách tỉnh** → app không có nguồn dữ liệu chuẩn.

### Cao

5. **Timeout 8 giây** (`DEFAULT_REQUEST_TIMEOUT_MS`) cho POST đơn hàng là ngắn với mạng di động; quá hạn không có nghĩa là đơn không tạo. Bắt buộc: giữ nguyên payload + khóa khi khách bấm "Thử lại" (đã có mẫu `retryQuoteSubmission` cho P3, cần áp dụng y hệt cho P2) để server trả 200 thay vì tạo đơn trùng.
6. **Giá phía app chỉ là tạm tính.** Server tự tính theo `app_price`, phí ship theo cấu hình. Màn kết quả phải hiển thị `subtotal/shipping_fee/total` **từ phản hồi P2**, không dùng số app tự cộng. Khi `has_unpriced_items = true` phải ghi rõ "Hoa Nam sẽ liên hệ báo giá phần sản phẩm chưa có giá".
7. **Giá có thể đổi giữa lúc xem và lúc đặt** (giỏ hàng để lâu). Đề xuất: gọi lại API sản phẩm theo ID (`ProductIdLookup` đã có) khi mở bước xác nhận để làm mới giá, báo khách nếu giá thay đổi.
8. **Ẩn sản phẩm hết hàng ở mapper.** `toPublicAvailability` trả `null` cho mọi giá trị khác `IN_STOCK`/`PREORDER` → sản phẩm biến mất khỏi app. Nếu BE trả `OUT_OF_STOCK`, yêu cầu "hết hàng cho đặt trước" sẽ không thể hiện. Phải thống nhất: BE ánh xạ hết hàng → `PREORDER`.
9. **Không tra cứu/hủy đơn phía khách** (BE chưa làm). Sau khi đặt, khách chỉ có mã `PV-…` trong phiên. Cần hiển thị mã nổi bật, nút sao chép, hotline/Zalo OA; lưu biên nhận trong phiên giống "Yêu cầu đã gửi".

### Trung bình

10. **`zalo_user_id` / `zalo_name`**: lấy qua ZMP SDK có thể cần xin quyền người dùng, trái với nguyên tắc hiện tại "không xin quyền hồ sơ". Đề xuất: để **tùy chọn**, chỉ gửi khi đã có sẵn, không chặn đặt hàng.
11. **`privacy_version`**: P1 trả riêng `privacy_version`; app đang dùng của `/public/config`. Đơn hàng phải dùng bản của P1 (và hiển thị đúng văn bản đồng ý cho dữ liệu địa chỉ). Lỗi `PRIVACY_VERSION_MISMATCH` → tải lại P1 rồi cho khách đồng ý lại.
12. **Định dạng SĐT**: app chuẩn hóa thành `+84…`; ví dụ P2 dùng `0912…`. BE cần xác nhận chấp nhận cả hai (chỉ mục mù theo SĐT phải chuẩn hóa thống nhất, nếu không cùng một khách thành 2 bản ghi `pv_customers`).
13. **Giới hạn số lượng**: app mô phỏng đặt tối đa 20 dòng × 99. P2 chưa nêu giới hạn → cần BE trả trong P1 hoặc config.
14. **Bật/tắt tính năng**: dùng `feature_flags.orders` từ `/public/config` để hiện/ẩn nút đặt hàng; nếu P2 trả 503 `FEATURE_DISABLED` → chuyển khách sang gửi yêu cầu tư vấn, giữ nguyên giỏ.
15. **Tên miền API trên Zalo**: domain API thật phải được khai báo trong cài đặt Mini App trên Zalo (whitelist) và CORS phía BE cho origin của Mini App, nếu không P1/P2 lỗi chỉ trên máy thật.

### Quản trị dự án

16. `SCOPE_LOCK.md` hiện ghi **ngoài phạm vi**: giá, giỏ hàng, checkout, đơn hàng, tồn kho. Yêu cầu mới đảo ngược điều này → cần cập nhật SCOPE_LOCK (có xác nhận của khách) và sửa các test đang khóa "không hiển thị giá" trước khi code, để tránh team làm sai phạm vi.
17. Có **hai phiên bản** tài liệu API (khác nguồn giá). Đề nghị BE đánh số phiên bản tài liệu và cập nhật `docs/g0/openapi.v1.yaml` của repo này.

---

## 3. Câu hỏi cần chốt

**Với BE:**
1. P2 `items[].product_id` là ID gì khi sản phẩm có nhiều biến thể? Có cần thêm `variant_id`?
2. P2 có kiểm tra tồn kho không? Nếu hết hàng thì trả mã lỗi gì (đề xuất 422 `PRODUCT_NOT_AVAILABLE` kèm field `items.N.product_id`)?
3. P2 có nhận sản phẩm `PREORDER` không? (Đề xuất: **không**, hàng đặt trước đi P3.)
4. `availability` public có được tính từ tồn kho thật không, theo kho nào (tổng các kho hay kho theo tỉnh)? Hết hàng có trả `PREORDER` không?
5. Bảng mã tỉnh dùng cho `province_code` (34 tỉnh mới?) và bỏ/đổi `district_name` → `ward_name`? Có API trả danh sách không?
6. Giới hạn số dòng, số lượng tối đa mỗi dòng?
7. SĐT chấp nhận `+84…` và `0…`? Chuẩn hóa thế nào trước khi lập chỉ mục?
8. Thời gian xử lý tối đa của P2 để đặt timeout phía app?

**Với khách hàng:**
9. ~~**Đơn vị tính** (chiếc hay thùng)~~ – **đã chốt**: đặt theo chiếc, quy đổi theo thùng (mục 4).
10. ~~Có hiển thị **số lượng tồn** không~~ – **đã chốt 27/12/2026**: hiện số còn lại, cộng cả hai kho; hết thì hiện "Đặt trước". Giá bán công khai trên app.
11. Văn bản đồng ý xử lý dữ liệu cho đơn hàng (có địa chỉ) – phiên bản nào?

---

## 4. Đơn vị tính (chiếc / thùng)

> **Đã chốt (17/12/2026):** nhập theo chiếc, xuất theo thùng. Tạm thời **đặt hàng và gửi đơn theo chiếc**; thùng chỉ dùng để **quy đổi** (hiển thị trên app, kho soạn hàng). BE bổ sung `pack_size` (số chiếc/thùng) cho sản phẩm/SKU — xem hợp đồng API mục 2. Bảng phương án dưới đây giữ lại để tham khảo.

| Phương án | Cách làm | Ưu | Nhược |
|---|---|---|---|
| **A. Thùng là một SKU/biến thể riêng** *(đề xuất cho v1)* | Mỗi quy cách là một SKU có `app_price` riêng, tên biến thể kiểu "Thùng 10 chiếc"; biến thể trả `unit` = "Thùng" | **Không đổi API P2**; kho xuất đúng mã; giá thùng có thể khác giá lẻ × 10 | Phải tạo SKU thùng trong WMS |
| B. Thêm đơn vị vào dòng hàng | P2 nhận `unit_code` + BE quy đổi `pack_size` | Một sản phẩm, nhiều đơn vị | Phải sửa P2, bảng giá theo đơn vị, logic kho |

Phía mini app làm ngay được, không phụ thuộc lựa chọn:
- Hiển thị đơn vị cạnh giá và ô số lượng ("1.290.000đ / chiếc", "SL: 2 thùng"), mặc định **"chiếc"** khi API không trả `unit`.
- Lưu `unit` vào dòng giỏ hàng để hiển thị đúng trên màn xác nhận và biên nhận.

---

## 5. Giải pháp kỹ thuật đề xuất cho mini app

1. **Kiểu dữ liệu** (`src/types/public-api.ts`): `ProductCardDto.price: number | null`, `unit` cho biến thể; `FulfillmentOptionsDto`, `PublicOrderInput`, `PublicOrderAcceptedDto`; thêm mã lỗi còn thiếu.
2. **Mapper** (`backend-public-mappers.ts`): đọc `price` (chỉ nhận số nguyên ≥ 0, khác thì `null`); map P1, P2; giữ nguyên quy tắc không bao giờ đọc `warehouse_price`.
3. **Adapter** (`public-api.ts`): `getFulfillmentOptions()`, `createOrder(input, idempotencyKey)`; bản DEV mock tương ứng để test không cần BE.
4. **Dịch vụ đơn hàng** (`src/services/order-service.ts`, mới): kiểm tra hợp lệ (dựa trên `validatePreviewShipping` + ngày/khung giờ/điểm nhận theo P1), bộ sinh khóa đúng bảng ký tự P2, giữ khóa theo nội dung đơn, chống bấm 2 lần, **thử lại dùng nguyên payload + khóa**, timeout dài hơn cho POST.
5. **State giỏ hàng** (`order-preview-context` → `order-context`): giá lấy từ API (bỏ `DEMO_PRICES`), lưu giỏ (chỉ ID + số lượng, **không** lưu thông tin cá nhân) vào bộ nhớ thiết bị để không mất khi tắt app; thông tin người nhận chỉ giữ trong RAM.
6. **Quy tắc theo trạng thái hàng:**
   - `IN_STOCK` + có giá → "Thêm vào giỏ"/"Đặt hàng".
   - `IN_STOCK` + `price = null` → vẫn cho đặt (BE đánh dấu `has_unpriced_items`), hiển thị "Liên hệ báo giá".
   - `PREORDER` → nút "Đăng ký đặt trước" đi luồng P3 (đã có), không cho vào giỏ.
7. **Xử lý lỗi P2** (mỗi mã một hành vi rõ ràng):
   - `VALIDATION_FAILED` → gắn lỗi vào đúng ô nhập theo `errors`.
   - `CONSENT_REQUIRED`/`PRIVACY_VERSION_MISMATCH` → tải lại P1, yêu cầu đồng ý lại.
   - `IDEMPOTENCY_CONFLICT` → tạo khóa mới, báo khách kiểm tra lại đơn.
   - `FEATURE_DISABLED` (503) → chuyển sang gửi yêu cầu tư vấn với giỏ hiện tại.
   - 429 → báo thời gian chờ (`Retry-After`).
   - Mất mạng/timeout → nút "Thử lại" (cùng khóa), không tạo đơn mới.
8. **Cờ tính năng:** chỉ bật đặt hàng thật khi `feature_flags.orders = true` **và** P1 trả ít nhất một phương thức `enabled`. Giữ chế độ mô phỏng cho DEV.
9. **Test:** unit test cho mapper, bộ sinh khóa (không bao giờ có ký tự ngoài bảng P2), retry giữ khóa, tính tạm tính, ánh xạ từng mã lỗi; test hợp đồng với mẫu JSON trong tài liệu API.

---

## 6. Lộ trình

| Giai đoạn | Nội dung | Điều kiện |
|---|---|---|
| **0. Chốt** | Trả lời mục 3 & 4; cập nhật `SCOPE_LOCK.md`; BE cập nhật OpenAPI | Khách + BE |
| **1. Nền tảng dữ liệu** | Mục 5.1 → 5.4 + test; chạy với mock DEV | Không cần BE |
| **2. Nối BE thật** | Bật trên `backend-preview`, test P1/P2 với BE dev, kiểm tra đơn hiện trên màn WMS `/zalo-pv/orders` | BE deploy nhánh `feature/zalo-mini-app-pv-orders`, CORS + whitelist domain |
| **3. Ổn định** | Thử mạng yếu, bấm 2 lần, tắt app giữa chừng, đổi giá giữa chừng, hết hàng; xác nhận **không đơn trùng, không mất đơn** | Bộ case UAT mới |
| **4. UI/UX** | Hoàn thiện giao diện giỏ/checkout/kết quả, hiển thị giá & đơn vị | Sau khi giai đoạn 3 đạt |

**Tiêu chí đạt giai đoạn 3:** 100% đơn gửi thành công xuất hiện ở WMS đúng tổng tiền server tính; gửi lại sau timeout trả cùng `code`; không có đơn trùng trong bộ test bấm 2 lần/mất mạng; mọi mã lỗi trong tài liệu có thông báo tiếng Việt và hướng xử lý.

---

## 7. Trạng thái giai đoạn 1 – nền tảng dữ liệu (đã xong, chưa nối UI)

| Hạng mục | File | Ghi chú |
|---|---|---|
| Kiểu dữ liệu P1/P2, `price`, `unit` | `src/types/public-api.ts` | `price` chỉ có khi API gửi; `null` = "Liên hệ" |
| Mapper P1/P2 + giá | `src/services/backend-public-mappers.ts` | Từ chối dữ liệu không an toàn (ngày sai, tiền âm/không nguyên, trạng thái lạ); tự tắt PICKUP khi không có điểm nhận; chỉ nhận link bản đồ `https`; không bao giờ đọc `warehouse_price` |
| Adapter HTTP | `src/services/public-api.ts` | `getFulfillmentOptions()`, `createOrder()`; timeout POST 20 giây |
| Mock DEV mô phỏng server P2 | `src/services/public-api.ts` | Tự tính tiền theo giá mẫu DEV, phí ship, idempotency (200 replay / 409 conflict), lỗi `VALIDATION_FAILED`, `CONSENT_REQUIRED`, `PRIVACY_VERSION_MISMATCH` |
| Dịch vụ đơn hàng | `src/services/order-service.ts` | Khóa idempotency đúng bảng ký tự P2 (sửa lỗi `~`), kiểm tra hợp lệ theo P1 (ngày, khung giờ, ngày mở cửa điểm nhận), tạm tính, chống bấm 2 lần, thử lại giữ nguyên payload + khóa, phân loại lỗi → hành động |
| Test | `order-service.test.ts`, `order-mappers.test.ts` | 39 test mới; tổng 302 test đạt |

Giả định tạm thời (đổi ở một chỗ khi BE trả lời mục 3):
- SĐT gửi dạng `0xxxxxxxxx` (`toOrderPhone`).
- `items[].product_id` là ID SKU; sản phẩm không có biến thể thì dùng ID sản phẩm.
- Giới hạn 50 dòng × 9.999 (`DEFAULT_ORDER_LIMITS`; 50 dòng chốt ngày 29/12/2026).
- Hàng `PREORDER` không vào giỏ, đi luồng yêu cầu tư vấn (`getPurchaseMode`).
- Đơn vị mặc định "Chiếc" (`getOrderUnit`).

Giai đoạn 2 (mục 8) đã thay giỏ hàng mô phỏng.

## 8. Trạng thái giai đoạn 2 – giỏ hàng & đặt hàng nối P1/P2 (đã xong trên mock DEV)

| Hạng mục | File | Ghi chú |
|---|---|---|
| Công tắc bật/tắt | `src/config/ordering.ts` | Build: `VITE_ENABLE_ORDERS=true` (mọi môi trường) hoặc `VITE_ENABLE_ORDER_PREVIEW=true` (chỉ DEV). Runtime: chỉ bật khi `config.feature_flags.orders === true`; thiếu config = tắt, app quay về luồng yêu cầu tư vấn |
| Mô hình giỏ | `src/order/cart-model.ts` | Dòng giỏ theo SKU (biến thể hoặc sản phẩm), đơn vị, giá đã thấy; chỉ nhận hàng `IN_STOCK`; tối đa 50 dòng × 9.999; lưu `localStorage` (`hn-order-cart-v1`, chỉ dữ liệu sản phẩm, không PII), dữ liệu hỏng bị bỏ qua |
| State | `src/state/order-context.tsx` | Mở giỏ là làm mới giá/tồn qua tra cứu ID sản phẩm; báo khi giá đổi; dòng hết hàng bị chặn thanh toán. Thông tin người nhận + biên nhận chỉ giữ trong RAM |
| Trang chi tiết | `order-controls.tsx`, `product-detail-template.tsx` | Còn hàng: chọn số lượng → "Thêm vào giỏ". Hết hàng: "Đăng ký đặt trước" → form yêu cầu tư vấn (đáp ứng yêu cầu "để lại thông tin đặt trước") |
| Giỏ / Nhận hàng / Xác nhận / Kết quả | `src/pages/order.tsx` | P1 nạp cách nhận, điểm nhận, ngày (bỏ ngày điểm nhận đóng cửa), khung giờ, phí ship. Kiểm tra lỗi theo từng ô. Xác nhận cần tích đồng ý dữ liệu. Gửi P2 với khóa idempotency; mất mạng/timeout → "Thử lại" cùng khóa (không tạo đơn trùng). Kết quả hiển thị **tổng tiền do server tính**, không dùng tạm tính |
| Xử lý lỗi P2 | `src/pages/order.tsx` | 422 → báo đúng ô (lỗi `items.*` → làm mới giỏ); `CONSENT_REQUIRED`/`PRIVACY_VERSION_MISMATCH` → nạp lại P1, bỏ tích đồng ý; 409 → tạo khóa mới; 503 đặt hàng tắt → nút chuyển giỏ sang yêu cầu tư vấn; 429 → báo chờ; kèm nút gọi hotline |
| Test | `cart-model.test.ts`, `order.test.ts` | Tổng 316 test đạt; chạy thử trình duyệt trọn luồng chi tiết → giỏ → nhận hàng → xác nhận → kết quả, không lỗi |

Chạy thử trên mock: `npx vite --mode order-preview` (`.env.order-preview` đã chuyển sang `VITE_USE_DEV_MOCK=true`; đơn không gửi tới Hoa Nam, có nhãn "DỮ LIỆU MẪU DEV").

Đơn vị: đặt theo chiếc, hiện quy đổi thùng ở trang chi tiết, giỏ, màn kiểm tra và biên nhận khi có `pack_size`; nút "+ 1 thùng" cộng đủ số chiếc của 1 thùng. Số gửi P2 vẫn là số chiếc.

Rà soát 17/12/2026 (đã sửa):
- Yêu cầu đặt trước được gắn `[ĐẶT TRƯỚC: mã]` ở đầu ghi chú P3; form hiện dòng báo "ghi nhận là đặt trước".
- BE không gửi `availability` → app vẫn hiện "Sẵn hàng" như cũ (không làm đổi danh mục đang chạy) nhưng **không cho vào giỏ**, chỉ cho "Gửi yêu cầu đặt hàng".
- `SCOPE_LOCK.md` cập nhật phạm vi mới (giá, giỏ, đặt hàng, đơn vị) thay cho ngoại lệ bản DEV mô phỏng.

Chưa làm (giai đoạn 3 – nối BE thật): bật `VITE_ENABLE_ORDERS=true` trên bản build `backend-preview` khi BE triển khai P1/P2 theo `API_CONTRACT_PV_ORDERS.md` và trả `feature_flags.orders=true`; kiểm tra đơn hiện trên WMS; chạy bộ case ổn định (mục 6). Mục "Đơn đã đặt" trong menu chưa có (biên nhận chỉ giữ trong phiên, chờ BE có API tra cứu đơn).
