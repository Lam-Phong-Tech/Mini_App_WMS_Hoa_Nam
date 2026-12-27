# Báo cáo kiểm thử hệ thống — Hoa Nam Mini App

Bộ kiểm thử tự động 9 lớp theo `FullStack_System_QA_Knowledge_Base_v2`. Mã nguồn ca kiểm thử: `scripts/qa/`. Bảng kết quả ở cuối tệp do máy sinh ra sau mỗi lần chạy đầy đủ, không sửa tay.

## 1. Kết luận

Lần chạy đầy đủ gần nhất (vòng 41, 27/12/2026): **187 ca · 174 PASS (1 ca đạt kèm ngoại lệ) · 2 FAIL · 8 BLOCKED · 3 N/A** (bảng theo từng lớp ở mục 8).

- **176 ca đã chạy thật: 174 PASS, 2 FAIL.** TC_SEC_011: cấu hình nginx trên máy chủ DEV, app không sửa được. TC_UI_045: ngưỡng tốc độ, xem dòng dưới. TC_SEC_016 (lỗ hổng công cụ build/dev) đạt **kèm một ngoại lệ chủ dự án đã chấp nhận và gia hạn**, nêu ở mục 5.
- **TC_UI_045 (thao tác mượt, tác vụ dài ≤ 250 ms khi CPU chậm 4 lần) chưa đạt trên máy kiểm thử hôm nay**, vượt ở mức 254 đến 316 ms, mỗi lần ở một bước khác nhau. Bản đã phát hành (vòng 40, từng đạt) đo xen kẽ cùng lúc cũng vượt: mở Trang chủ trung vị 316 ms, bản vòng 41 khoảng 261 ms (4 đến 5 lượt mỗi bản). Vậy app không chậm hơn bản cũ, nhưng ca vẫn ghi FAIL và ngưỡng không đổi. Cần đo lại trên máy rảnh và trên điện thoại thật.
- **Một ca đạt ở lần chạy lại:** TC_INFRA_002, lần đầu trình duyệt thử nghiệm ngừng vẽ khung hình 60 giây; chạy riêng thêm ba lần đều đạt.
- **Các ca được đổi cách kiểm, có lý do:** TC_UI_009 (số trên giỏ đổi khi ảnh máy rơi tới nơi nên phải chờ); TC_UI_062 (chạm theo toạ độ, vì lệnh bấm của Playwright tự cuộn trang); TC_BL_025 và vài ca cần hơn số còn trong kho mẫu (mở với máy chủ không công bố số còn, giới hạn theo kho có ca riêng TC_BL_041); TC_UI_034 (phần đứng yên vẫn phải chừa 44px cho viên nút Zalo, nội dung đang cuộn qua tính tới mép đầu trang 40px; viên nút đo trên máy thật kết thúc ở 36px).
- **Mọi ca chức năng và giao diện chạy trên app đều PASS**, gồm ca cho yêu cầu khách chốt 27/12 và các lỗi 61 đến 69. Kèm theo: `tsc`, `eslint`, 610 ca Vitest và `vite build` đều đạt.
- **8 ca BLOCKED, 3 ca N/A**: chưa chạy được hoặc không áp dụng, lý do và người cần chạy ở mục 6. Các bản sửa cho iPhone mới kiểm bằng giả lập, chưa kiểm trên iPhone thật (TC_UI_023).

Điều kiện "100% PASS" **chưa đạt**: phần app còn TC_UI_045 (đo tốc độ, nêu trên), và ba nhóm dưới đây nằm ngoài tầm với của môi trường kiểm thử, và tôi không đánh dấu PASS cho thứ chưa chạy:

1. Một ca FAIL còn mở: lộ phiên bản nginx trên máy chủ DEV (DEV backend sửa cấu hình, mục 5).
2. Các ca phải chạy trong máy chủ (CSDL, Redis, hàng đợi, Load Balancer, thử tải) hoặc trên máy thật có Zalo: trạng thái `BLOCKED`, đã ghi sẵn kịch bản và tiêu chí để DEV chạy (mục 6).
3. Bảy API trong hợp đồng đặt hàng chưa có trên máy chủ DEV, nên luồng đặt hàng mới được kiểm trên máy chủ mẫu và bộ nối HTTP giả lập, chưa kiểm đầu-cuối với máy chủ thật.

## 2. Phạm vi và Giả định kiến trúc của QA

Không hỏi lại 3–5 câu làm rõ vì đã có đủ thông tin từ kho mã và máy chủ DEV; các giả định dưới đây thay cho câu trả lời. Sai giả định nào thì báo để điều chỉnh ca tương ứng.

| # | Giả định | Căn cứ |
| :--- | :--- | :--- |
| 1 | Hệ thống gồm Zalo Mini App (React, chạy trong WebView) gọi API công khai `/api/v1/public` của WMS Hoa Nam qua nginx. Không có web quản trị trong kho mã này. | Kho mã, `.env.backend-preview`, header phản hồi |
| 2 | Khách không đăng nhập, không có vai trò; định danh đơn bằng mã đơn + số điện thoại. Các ca RBAC/JWT/duyệt đa cấp vì thế là `N/A` ở phía app. | Không có cookie/token (TC_HA_001) |
| 3 | Thanh toán khi nhận hàng (COD). Không có cổng thanh toán, không có Webhook. | `docs/orders/` |
| 4 | Đặt hàng tính theo chiếc, thùng chỉ là quy đổi và bậc giá sỉ; hàng hết thì đăng ký đặt trước. | `CLAUDE.md` mục Nghiệp vụ đã chốt |
| 5 | Máy chủ DEV mới có API đọc catalogue và `POST /orders`, `POST /quote-requests`; chưa bật cờ `feature_flags.orders`, sản phẩm chưa có giá. Luồng đặt hàng trong app đang chạy trên máy chủ mẫu trong máy (`dev-mock-commerce.ts`). | Dò thực tế (TC_API_010 → 013) |
| 6 | Máy chủ DEV là môi trường dùng chung: chỉ được gọi đọc và các yêu cầu ghi **cố ý sai để bị từ chối**. Không tạo đơn thật, không thử tải. | Quy tắc an toàn của QA |
| 7 | Bốn môi trường chạy ca: `mock` (app bật đặt hàng + máy chủ mẫu, trễ 350ms), `http` (bộ nối HTTP thật của app + máy chủ giả lập dựng từ dữ liệu thật của DEV, điều khiển được lỗi/trễ), `dist` (bản build production phục vụ dưới `/zapps/<APP_ID>/` như trong Zalo), `catalogue` (app **chưa bật đặt hàng**, chỉ xem và gửi yêu cầu, dữ liệu mẫu). | `scripts/qa/lib.cjs` |

## 3. Cách chạy lại

```bash
npm run qa:system
```

```bash
node scripts/qa/system-qa.cjs --only=UI,API
```

```bash
node scripts/qa/system-qa.cjs --id=TC_BL_013,TC_DB_006
```

- Cần Node ≥ 22.12, Playwright (kèm Chromium), `axe-core` và `curl`. Thiếu `axe-core` thì TC_UI_016 tự chuyển `BLOCKED`; không tới được máy chủ DEV thì các ca dò máy chủ thật tự chuyển `BLOCKED`.
- Đổi máy chủ cần dò: đặt biến `QA_BACKEND_ORIGIN`.
- Máy yếu hoặc đang bận: `--pool=1 --min-free=1000 --slow=2` (chờ đủ RAM, nới thời gian chờ, mở từng khổ màn; không nới ngưỡng đo). Bị tắt ngang thì thêm `--resume` để chạy tiếp; sửa mã là tự chạy lại từ đầu.
- Ca trượt được chạy lại một lần, riêng lẻ. Ca đạt ở lần hai được ghi rõ trong phần bằng chứng. Mã thoát khác 0 khi còn ca `FAIL`.
- Chạy đầy đủ (không có `--only`/`--id`) mới ghi lại bảng kết quả trong tệp này và `ket-qua-kiem-thu.json`.

## 4. Lỗi tìm thấy và đã sửa

Mỗi lỗi: nguyên nhân gốc theo tầng, cách sửa, ca hồi quy cần chạy lại khi đụng vùng mã đó.

| # | Mức | Tầng | Hiện tượng | Nguyên nhân gốc | Cách sửa | Hồi quy |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | Cao | UI → Workflow | Trên điện thoại, hộp "Hủy đơn" có 5 lý do đẩy hai nút "Giữ đơn / Hủy đơn" xuống dưới thanh tab: khách **không xác nhận hủy được**. | Thanh tab dưới nằm ngoài `.hn-shell`, nên luật ẩn `.hn-shell:has(.order-sheet) .hn-bottom-navigation` không còn khớp. | `body:has(.order-sheet) .hn-bottom-navigation { visibility: hidden }` (`order-preview.scss`, mục 21). Áp dụng luôn cho tấm chọn tỉnh/phường. | TC_BL_013, TC_API_008, TC_CS_002 |
| 2 | Cao | Cache/State | Mở app ở hai tab: tab cũ ghi đè giỏ của tab mới; đặt xong ở tab A thì tab B vẫn giữ giỏ cũ và đặt được lần nữa (Race Condition phía client). | `OrderCartProvider` chỉ đọc `localStorage` lúc khởi động, không nghe sự kiện `storage`. | Thêm bộ nghe `storage` cho giỏ và lịch sử đơn (`src/state/order-context.tsx`). | TC_DB_006, TC_DB_002 |
| 3 | Cao | API | Máy chủ trả header xong rồi treo phần thân: app chờ vô hạn, nút quay mãi. | `requestEnvelope` hủy bộ đếm giờ ngay khi có header, `response.json()` không còn hạn chót. | Giữ bộ đếm tới khi đọc xong thân; hết giờ ở thân trả `UPSTREAM_UNAVAILABLE` + `transport_error` để luồng đặt hàng thử lại cùng Idempotency-Key. | Vitest `api-client.test.ts`, TC_API_005, TC_API_002 |
| 4 | Trung bình | API | 429 từ gateway chỉ có header `Retry-After`: app báo "thử lại sau ít phút" mà không nói bao lâu. | Khi thân là phong bì lỗi hợp lệ, app bỏ qua header. | Gộp `Retry-After` vào `meta.retry_after_seconds` khi thân không tự mang giá trị. | Vitest `api-client.test.ts`, TC_API_006 |
| 5 | Trung bình | UI | Từ chi tiết sản phẩm quay lại danh sách: mất vị trí cuộn, về đầu trang. | Lúc rời trang, trang cũ đã bị ẩn nên `scrollTop` đọc ra 0 và ghi đè vị trí đã nhớ. | Chỉ ghi nhớ khi trang còn hiển thị; bỏ lần ghi cuối lúc gỡ (`use-scroll-restoration.ts`). | TC_UI_011 |
| 6 | Trung bình | UI | Trang chủ trên điện thoại: lối tắt thứ ba "Hướng dẫn & câu hỏi" bị cắt, không vuốt tới được. | Luật `overflow-x: auto` bị luật sau ghi đè thành `visible`, phần tràn bị `.hn-page` cắt. | Ép `overflow-x: auto` cho `.home-library-links` (`order-preview.scss`, mục 21). | TC_UI_001, TC_UI_003 |
| 7 | Trung bình | Data | Từ 00:00 đến 07:00 giờ Việt Nam, ngày nhận sớm nhất của máy chủ mẫu bị lùi một ngày (cho chọn chính hôm nay). Giờ đặt đơn hiển thị theo múi giờ của máy. | "Hôm nay" lấy theo UTC; định dạng giờ không cố định múi giờ. | `vietnamToday()` (UTC+7) cho máy chủ mẫu; `formatOrderDateTime` cố định `Asia/Ho_Chi_Minh`. Máy chủ thật phải tự tính theo giờ VN. | TC_DB_008 |
| 8 | Thấp | UI (trợ năng) | Trình đọc màn hình không biết ngôn ngữ trang; bảng tổng tiền sai cấu trúc. | `<html>` thiếu `lang`; `<dl>` chứa thẻ `<p>`. | `lang="vi"`; tách dòng ghi chú khỏi `<dl>` (`order.tsx`). | TC_UI_016 |
| 9 | Cao | Security | `npm audit`: 2 lỗ hổng mức cao (react-router qua zmp-ui: Open Redirect, ReDoS; brace-expansion: DoS) và 5 mức trung bình. | Tệp khóa phụ thuộc giữ bản cũ dù `package.json` khai `latest`. | `npm audit fix`: zmp-ui 1.11.14 → 1.11.15-2 (react-router 6.30.6 → 7.18.8), zmp-sdk 2.53.0 → 2.55.1. Thư viện đi vào bản phát hành còn 0 lỗ hổng (công cụ build/dev: xem lỗi 10). | TC_SEC_012, toàn bộ lớp UI + BL (đã chạy lại sau nâng cấp) |
| 10 | Cao (máy lập trình viên, CI) | Security | `npm audit` đầy đủ: công cụ build/dev có 136 lỗ hổng, gồm 6 critical và 32 high. Nặng nhất: máy chủ dev của vite mở ra mạng cho phép chạy mã từ xa; simple-git và tar trong zmp-cli. | zmp-cli ghim cứng 4.0.3 (kéo theo vite 2, webpack, simple-git); vite 5 không có bản vá cho lỗi critical; vitest 2; `postcss-preset-env` 6 khai báo nhưng không dùng. | zmp-cli → 4.0.7, vite → 6.4.6, vitest → 5.1.2, gỡ `postcss-preset-env`; `overrides` trong `package.json` cho peer vite của `zmp-vite-plugin`, axios 0.34 trong localtunnel, basic-ftp 6.2.6; khai báo rõ `@types/node`. Còn 8 mục: 0 critical, 3 high (cùng một chuỗi tar, là ngoại lệ ở mục 5), 4 moderate, 1 low. Bớt 934 gói. | TC_SEC_016, TC_SEC_012, TC_PERF_002, TC_INFRA_001 → 003, toàn bộ bộ kiểm thử + Vitest (đã chạy lại) |
| 11 | Cao | UI → Workflow | Tấm "Lọc và sắp xếp" trên điện thoại: thanh tab dưới đè lên hai nút "Xóa bộ lọc" / "Áp dụng", khách **không áp dụng được bộ lọc hay cách sắp xếp**. | Tấm lọc (Sheet của zmp-ui) dựng ngay trong nội dung trang nên nằm dưới thanh tab (anh em cùng cấp, `z-index: 32`); luật ẩn thanh tab chỉ viết cho `.order-sheet`. Lớp `catalogue-filter-sheet` truyền qua `modalClassName` không ra tới DOM nên không dùng làm mốc được. | `body:has(.filter-sheet__content) .hn-bottom-navigation { visibility: hidden }` (`order-preview.scss`). | TC_UI_024 |
| 12 | Trung bình | UI | Thông báo "Đã thêm 1 chiếc vào giỏ · Xem giỏ" hiện đè lên thanh tab khoảng 3 giây, che luôn tab Giỏ hàng. | Snackbar của zmp-ui cố định `bottom: 12px`, nằm trên thanh tab. | Nhấc thông báo lên trên thanh tab (76px + vùng an toàn); màn giỏ có thanh "Tiếp tục" thì giữ chỗ cũ để không che nút. Nút hỗ trợ nổi lùi đi khi thông báo đang hiện. | TC_UI_025 |
| 13 | Cao | UI → Workflow | Bản **chưa bật đặt hàng**: mở trang chi tiết sản phẩm, màn hình đầu **không có nút nào để gửi yêu cầu, gọi hay chat** (trang này cũng không có thanh tab); phải cuộn xuống thanh mới hiện. | Thanh dính `.detail-template__conversion` thu xuống (`is-tucked`) chừng nào khối mua trong trang còn trên màn hình. Chưa bật đặt hàng thì không có khối mua, bộ quan sát rơi về cả khối tên sản phẩm nên thanh bị thu ngay từ đầu (lỗi sinh ra ở đợt làm thanh mua dính). | Chỉ thu thanh khi đang bật đặt hàng (`orderingEnabled` trong `product-detail-template.tsx`); chưa bật thì thanh luôn hiện. | TC_UI_027, Vitest `product-detail-template.test.ts` |
| 14 | Trung bình | UI → Tích hợp | Cùng thanh đó: nút chat chỉ báo "Chat Zalo OA chưa sẵn sàng" (máy chủ DEV chưa cấu hình Zalo OA); khi cấu hình thiếu hotline thì nút gọi xám, không bấm được. | `ContactActions` chỉ đọc cấu hình công khai, không dùng hai số liên hệ của bản triển khai mà trang Liên hệ đang dùng. | Dùng chung nguồn với trang Liên hệ: cấu hình công khai trước, thiếu thì hotline và Zalo dự phòng đã được chủ dự án xác nhận (`contact-actions.tsx`). | TC_UI_027, Vitest `contact-actions.render.test.ts` |
| 15 | Cao | UI | Mở tấm "Lọc và sắp xếp", hộp "Hủy đơn" hoặc tấm chọn tỉnh/phường: lớp phủ mờ **không che đầu trang**; logo, nút menu và ô tìm vẫn sáng và bấm được phía sau hộp thoại. | `.hn-content--fade` chạy `animation … both`: chạy xong `<main>` vẫn giữ giá trị cuối của `opacity`/`transform`, tức giữ mãi một ngữ cảnh xếp lớp; mọi lớp phủ `position: fixed` dựng bên trong bị nhốt dưới đầu trang. | `animation-fill-mode: backwards` (chạy xong thì trả lại kiểu gốc, không còn ngữ cảnh xếp lớp). | TC_UI_028, TC_UI_024, TC_BL_013 |
| 16 | Trung bình | UI | Trên màn cảm ứng, phần tử vừa chạm giữ kiểu `:hover` tới lần chạm kế tiếp: tab trông như đang chọn, thẻ sản phẩm kẹt nền xám, nút đổi màu. | Hơn 60 luật `:hover` (của app và của zmp-ui) áp dụng cho mọi thiết bị. | Plugin PostCSS `hoverOnlyWithPointer` (`postcss.config.js`) bọc mọi luật `:hover` vào `@media (hover: hover)`; trạng thái nhấn vẫn dùng `:active`. | TC_UI_028, Vitest `minor-fixes-26.test.ts` |
| 17 | Trung bình | UI | Thông báo đè lên thanh mua ở trang chi tiết và nằm lệch ở các màn có thanh dính; thêm hàng từ thẻ bật thông báo che thanh tab dù thẻ đã tự đổi thành bộ − số +. | Vị trí thông báo đặt cứng theo từng màn (sửa ở lỗi 12), không biết thanh nào đang hiện. | `useAppSnackbar` đo các thanh bám đáy đang hiện (thanh tab, thanh "Tiếp tục", thanh mua) rồi đặt thông báo ngay phía trên; thêm từ thẻ và từ khối mua không bật thông báo nữa (khối mua hiện dòng "Đang có n chiếc trong giỏ · Xem giỏ"). Thay cho cách sửa của lỗi 12. | TC_UI_025, Vitest `use-app-snackbar.test.ts` |
| 18 | Trung bình | UI | Máy hẹp 320–360px: trang chủ và giỏ tràn ngang vài px; hàng tab trang chi tiết cắt mất "Liên quan"; nút "Thêm vào giỏ" gãy hai dòng; dòng giỏ hàng xuống dòng lệch. | Lưới thẻ "Giỏ hàng đang chờ bạn" thiếu `minmax(0, 1fr)`; băng cuộn và thanh "Tiếp tục" tính lề cứng 16px trong khi máy 320px lề chỉ 12px; tab và nút có lề cố định. | Lề tính theo mép màn hình thật (`calc(50% - 50vw)`), lưới `minmax(0, 1fr)`, khối "Máy hẹp (≤ 380px)" cho tab, nút và dòng giỏ. | TC_UI_001, TC_UI_028 |
| 19 | Thấp | UI → Form | Bấm "Kiểm tra đơn hàng" khi chưa chọn tỉnh: báo lỗi cả ở ô phường đang khóa; câu lỗi cộc ("… là bắt buộc"); form gửi yêu cầu không cuộn tới ô lỗi; ô lỗi không đổi viền. | `validateOrderDraft` kiểm phường độc lập với tỉnh; thiếu kiểu cho `aria-invalid` ở vài form. | Chỉ báo lỗi phường khi đã có tỉnh; câu lỗi dạng "Vui lòng nhập…" kèm ví dụ số điện thoại; ô lỗi viền đỏ; cuộn và đưa con trỏ tới ô lỗi đầu tiên. | Vitest `order-service.test.ts`, TC_BL_006 |
| 20 | Cao | UI → URL | Mở `/products?spec.constructor=x` làm app văng lỗi. | `parseProductQuery` gom tham số vào `{}`, nên khóa trùng tên thuộc tính gốc của Object bị đọc nhầm thành hàm. | Dùng đối tượng không prototype; giới hạn độ dài và số lượng mọi tham số. | TC_SEC_018, TC_SEC_001 |
| 21 | Trung bình | UI → API | Họ tên, địa chỉ, ghi chú nhận cả thẻ HTML, ký tự ẩn, ký tự đảo chiều, dấu chồng; ba ô tìm kiếm không giới hạn độ dài; mỗi màn một giới hạn khác nhau. | Luật nằm rải ở từng màn, chỉ kiểm độ dài. | Một mô-đun `src/validation/text-input.ts` dùng cho mọi ô, URL, tên Zalo, mã quét và bộ nhớ máy; luật cho máy chủ ở `docs/orders/LUAT_NHAP_LIEU.md`. | TC_BL_024, TC_BL_025, TC_SEC_003, TC_SEC_017, TC_SEC_019 |
| 22 | Trung bình | UI | Ô số lượng hiện "999" khi giỏ có 9.999 chiếc; tổng tiền lớn tràn nút "Đặt hàng" và đè chữ "Xem giỏ"; tiền đè tên hàng ở chi tiết đơn khi chữ máy 150–200%. | Khung cao và rộng cố định, trong khi Android phóng chữ mà không phóng khung. | Khung dùng `min-height`, ô số lượng rộng theo số chữ số, tiền và nút được xuống dòng; địa chỉ và ghi chú dài gọn 4 dòng trong giỏ. | TC_UI_040–044 |
| 23 | Thấp | UI | Số trên huy hiệu bị cắt khi chữ máy lớn; số đơn đang xử lý và "+N ảnh" không có mức trần. | Mỗi chỗ tự viết cách hiện số, huy hiệu cao cố định 18px. | `CountBadge`/`formatCount` dùng chung: 99+ và 9+; huy hiệu cao theo dòng chữ. | TC_UI_039 |
| 24 | Thấp | UI | Khựng khi mở chi tiết và quay lại trên máy yếu (CPU chậm 4×: mở chi tiết có 10 khung chậm, quay lại có tác vụ 143ms). | Tính năng kéo và layout chung của Framer Motion đo lại bố cục cả trang mỗi lần chuyển màn; hàm định dạng tiền dựng lại `Intl.NumberFormat` ở từng lần gọi. | Chuyển sang gói `domAnimation`, tự viết thao tác vuốt (`src/motion/swipe.ts`); dùng lại một bộ định dạng. Sau sửa: 3 khung chậm, tác vụ 63ms. | TC_UI_045, TC_UI_046, TC_UI_022 |
| 25 | Trung bình | UI | Vuốt sân khấu Danh mục bằng chuột thì mở luôn danh sách sản phẩm. | Swiper mặc định không cho vuốt khi nút dưới tay đang giữ tiêu điểm, nên thao tác vuốt bị tính là bấm. | Đặt `focusableElements` không gồm nút; carousel chặn click trong 300ms sau khi vuốt. | TC_UI_048 |
| 26 | Thấp | UI | Cuối trang chi tiết, dòng "Đã hiển thị … sản phẩm" bị thanh Thêm vào giỏ che. | Phần chừa cuối trang là số cố định, thanh mua cao theo cỡ chữ. | Đo thanh mua và chừa đúng chiều cao (`--hn-buybar-h`). | TC_UI_049 |
| 27 | Trung bình | Performance | Trang chủ gọi 13 API lúc mở, có lần trùng. | Carousel bán chạy đọc thông số khi chưa hiện; banner và carousel cùng đọc một máy. | Chỉ đọc khi carousel đã hiện trên màn; kết quả dùng chung. | TC_PERF_007 |
| 28 | Cao | UI | Trên máy thật, carousel đứng yên sau khi cuộn trang có ngón tay đặt lên nó; đôi khi kẹt lệch giữa hai thẻ. | Swiper bỏ qua `pointercancel` khi trình duyệt giành cú chạm để cuộn dọc, nên cờ "đang chạm" không bao giờ tắt; ngoài ra chỉ carousel cuối cùng trên màn được chạy. | `AutoCarousel` tự nghe `pointercancel`/`touchcancel`, cờ giữ luôn tự hết hạn, thẻ tự về đúng lề; carousel nào hiện từ nửa khung thì chạy. | TC_UI_050, TC_UI_047 |
| 29 | Trung bình | UI | Banner còn bóng của máy cũ khi chuyển trang. | Hai trang chồng lên nhau, trang cũ mờ dần trong 0,55 giây. | Các trang nằm trên một dải trượt, không chồng nhau. | TC_UI_047 |
| 30 | Trung bình | UI | Vé ưu đãi: chữ "Freeship" tràn khỏi cuống vé và đè lên nội dung. | Cuống vé rộng cố định. | Thiết kế lại vé, cuống rộng theo chữ. | TC_UI_026 |
| 31 | Thấp | UI | Tên sản phẩm bị cắt trong hàng ngang ở cỡ chữ 115%; giá và nút "Đặt trước" chạm thẻ bên cạnh ở cỡ chữ 200%. | Thẻ hẹp hơn lưới hai cột; `container-type` không cho chữ nới thẻ. | Thẻ rộng hơn, tên 14px, thẻ tự nới theo giá và nút. | TC_UI_036 |
| 20 | Trung bình | UI → Máy tính bảng | Rà ở Tab S9 dọc 800 × 1228, ngang 1280 × 748 và máy bảng nhỏ 600 × 912: bản trình duyệt từ 1200px đổi sang khung máy tính (khác Zalo thật, huy hiệu giỏ đè chữ); băng cuộn và ô tìm lệch lề 16/32px; thẻ tóm tắt dính chui dưới đầu trang; thẻ "Sản phẩm đã chọn" dính đè lên ô nhập của form; mã giảm giá bị cắt ở cột tóm tắt; tấm lọc, form, kết quả tìm kiếm trải hết bề ngang; tên danh mục bị "…" ở 600px | Luật khung máy tính chỉ áp cho `[data-host="browser"]` nên bản xem thử khác Zalo thật; lề, vị trí dính và bề rộng đóng cứng theo điện thoại (16px, `top: 18px`, một cột) | Mục CSS "Máy tính bảng (27)": khung di động ở mọi bề rộng, biến lề `--hn-gutter`, thẻ dính tính theo chiều cao đầu trang, bố cục cột cho máy bảng | TC_UI_029, Vitest `tablet-27.test.ts` |
| 21 | Thấp | UI → Máy tính bảng | Bố cục điện thoại bị kéo giãn ở 701px trở lên: chi tiết một cột với thẻ ảnh cao, So sánh xếp chồng model, danh sách yêu cầu nằm tận cuối trang, tiến trình đơn chiếm nửa trái thẻ, hộp "ảnh lớn" không lớn hơn ảnh trên trang; ở bản dữ liệu mẫu, So sánh tách "Nguồn điện" của hai model thành hai nhóm | Chưa có luật bố cục riêng cho máy bảng; dữ liệu mẫu đặt mã nhóm thông số khác nhau cho từng sản phẩm | Mục CSS "Bố cục máy tính bảng (28)"; dữ liệu mẫu dùng chung mã `specifications` như backend | TC_UI_030, Vitest `tablet-27.test.ts` |
| 22 | Trung bình | UI → Máy tính bảng | Cuộn tới cuối giỏ hàng thì dải "Gợi ý thêm" đè lên khung tóm tắt; cầm ngang thì nút "Tiếp tục nhận hàng" bị thanh tab che | Dải gợi ý chạy ngang cả hai cột trong khi khung tóm tắt dính trượt xuống cùng vùng; nút nằm dưới phần mã giảm giá | Gợi ý nằm ở cột trái, tóm tắt chiếm trọn cột phải, nút ngay dưới tổng tiền | TC_UI_031, TC_UI_029 |
| 23 | Trung bình | UI → iOS | Chữ trong ô nhập 14–15px: iOS có thể tự phóng to cả màn khi chạm vào ô | Cỡ chữ ô nhập nhỏ hơn 16px | Mọi ô nhập 16px. Kiểm bằng Chromium với kích thước và User-Agent iOS; cần xác nhận lại trên iPhone thật | TC_UI_031 |
| 32 | Nghiêm trọng | UI | Trắng màn khi một phần mã tải hỏng, và khi đi giữa hai sản phẩm có đường dẫn gần giống nhau. | Phần mã tải sau không có chỗ bắt lỗi; trang chi tiết giữ dữ liệu của sản phẩm trước. | `lazyPart`/`PartBoundary` có nút Thử lại; trang dựng lại theo sản phẩm. | TC_UI_063 |
| 33 | Nghiêm trọng | UI → API | `GET /home` hỏng thì cả app báo lỗi; `GET /config` hỏng thì mất mục Giỏ hàng. | Mọi màn chờ chung một lần khởi động. | Trang chủ tự báo lỗi riêng; cấu hình dùng bản đã lưu và tự thử lại. | TC_UI_060, TC_BL_031 |
| 34 | Cao | UI | Dòng cuối của trang chi tiết, đơn hàng, chọn sản phẩm bị thanh đáy che. | Mỗi màn tự chừa đáy một kiểu. | Một biến `--content-end`, tính từ chiều cao thanh đo được. | TC_UI_061 |
| 35 | Cao | UI | Quay lại từ chi tiết thì danh sách nhảy chỗ; danh sách từ 80 sản phẩm nhảy khi tải thêm; "Xem thêm" khi đang lọc có lúc không thêm gì. | Nhớ vị trí bằng số px; chiều cao dòng ước lượng; bộ lọc chỉ lọc trang vừa tải. | Neo theo thẻ vừa chạm, chiều cao dòng đo sẵn, tải tiếp tới khi có hàng khớp. | TC_UI_062 |
| 36 | Cao | Logic | Mã FREESHIP chặn đơn khi chuyển sang nhận tại cửa hàng hoặc khi đơn đã được miễn phí ship. | Mã không còn cần vẫn bị coi là mã lỗi. | Tự gỡ mã, nói rõ lý do, đơn vẫn đặt được. | TC_BL_029 |
| 37 | Cao | Logic | Đổi cách nhận hàng làm ngày nhận âm thầm đổi; có khung giờ nhận sau giờ đóng cửa; sửa được số lượng khi đơn đang gửi. | Ngày bị ghi đè; khung giờ không so với giờ mở cửa; giỏ không khóa. | Nhớ ý khách muốn và báo khi phải đổi; lọc khung giờ; khóa giỏ khi gửi. | TC_BL_029, Vitest |
| 38 | Trung bình | UI | Chạm đúp vào thẻ hoặc nút: cú chạm thứ hai rơi trúng nút khác vừa hiện ở cùng chỗ, mở nhầm trang hoặc thêm nhầm hàng. | Nút đổi chỗ giữa hai cú chạm. | `tap-guard` bỏ cú chạm thứ hai rơi vào nút khác. | TC_BL_030 |
| 39 | Trung bình | UI | Chữ máy lớn: khung không nở theo chữ, bộ số lượng trong giỏ nhảy dòng khi bấm +, chữ ngắt giữa từ. | Android phóng cỡ chữ nhưng không phóng `em` của khung. | Hàm `em()` nhân với hệ số đo lúc mở app; `keepWords`, `keepUnits`. | TC_UI_033, TC_UI_040–044 |
| 40 | Trung bình | UI | Ảnh nền trắng che tên danh mục; hai banner trang chủ cùng một câu; sân khấu Danh mục đổi chiều cao khi đổi nhóm. | Dữ liệu thật dùng ảnh JPG nền trắng và tên na ná nhau. | Khung trắng cỡ cố định, `getHeroSlides`, `--stage-h`. | TC_UI_064 |
| 41 | Trung bình | UI | So sánh: bấm Thử lại không tải lại, chỉ chọn được trong 50 máy đầu. | Kết quả lỗi bị giữ; danh sách không tải thêm. | Tải lại thật, tìm và tải thêm trong tấm chọn. | Kiểm trên 933 sản phẩm thật |
| 42 | Trung bình | Logic | Đi sang form đặt trước hoặc bấm Back thì mất phiên bản đã chọn; "Mua lại" báo sai số món khi mạng lỗi. | Phiên bản chỉ nằm trong bộ nhớ của màn. | `?variant_id=`; `describeReorder`. | Vitest |
| 43 | Thấp | Logic | Tra cứu đơn không nhận mã viết liền hoặc chữ thường. | So nguyên văn. | `normalizeOrderCode`. | TC_BL_032 |
| 44 | Thấp | UI | Khung chờ lệch cỡ thật, giá trong hàng ngang không thẳng, tiêu đề đổi từ "Liên hệ" sang "Hỗ trợ" khi mở app, nút chuyển ảnh đè mép khung ảnh trên máy tính bảng, và nhiều chi tiết hiển thị nhỏ khác. | Mỗi màn tự viết một kiểu. | Một thành phần, một lớp, một chỗ. | TC_UI_029, TC_UI_047, TC_UI_052 |
| 45 | Trung bình | UI | **Tester, Trang chủ 01.** iPhone: logo, kính lúp lệch trục dọc và sát mép trên. | Đầu trang cao 48px chừa đáy 8px, tâm logo không trùng tâm viên nút Zalo (20px); lệnh tô thanh trạng thái gửi quá sớm nên iOS bỏ qua. | Đầu trang 44px, tâm 20px; `startNativeChrome` gửi lại màu thanh trạng thái sau 400, 1500ms và khi app hiện lại. | TC_UI_065, `zalo-header.test.ts` |
| 46 | Trung bình | UI | **Tester, Trang chủ 02.** Huy hiệu tải lại đè banner khi vuốt ngang, đè logo khi kéo xuống. | Bắt cử chỉ kéo không khóa trục; huy hiệu nổi trên nội dung. | Khóa trục sau 10px, dải tải lại riêng giữa đầu trang và banner (`use-pull-to-refresh.ts`). | TC_UI_066 |
| 47 | Trung bình | Dữ liệu mẫu | **Tester, Trang chủ 03.** Ảnh bộ cờ lê mờ. | Ảnh mẫu D053808 quá nhỏ so với màn 3x. | Đổi sang D051612B (bộ 12 chi tiết) có ảnh gốc lớn; ảnh nhỏ chọn cỡ theo cạnh dài. | TC_UI_069 |
| 48 | Trung bình | UI | **Tester, Trang chủ 04 và 06.** “Xem tiếp” khác “Sản phẩm đã xem”; thẻ Bàn cắt gạch không có giá. | Hai nơi tự đặt tên; giá trống thì bỏ cả dòng. | Một tên “Sản phẩm đã xem” ở mọi nơi; chưa có giá ghi “Liên hệ báo giá”. | TC_UI_069 |
| 49 | Trung bình | UI | **Tester, Trang chủ 05.** Banner đầu thiếu thông số. | Thông số đọc sau khi khung chờ đã tắt. | Khung chờ đợi thông số (tối đa 1,5 giây), mọi banner chừa cùng một chỗ. | TC_UI_067 |
| 50 | Trung bình | UI | **Tester, Trang chủ 07.** Ảnh trang chi tiết to nhỏ khác nhau, giật khi tải xong. | Khung ảnh theo tỉ lệ từng ảnh; khung chờ dùng khung khác. | Khung vuông dùng chung cho khung chờ và ảnh thật. | TC_UI_068 |
| 51 | Trung bình | Logic | **Tester, Danh mục 01.** Gõ số lượng làm trang trôi, 55555 nhảy thành 9999. | Mỗi phím gõ lại kéo ô vào giữa màn; số quá mức bị đưa về mức tối đa. | Không kéo khi ô nằm trong thanh dính đáy; quá mức thì giữ số cũ và báo “Tối đa 9.999 mỗi sản phẩm”. | TC_BL_033 |
| 52 | Trung bình | UI | **Tester, Giỏ hàng 01.** “Xem chính sách dữ liệu” mở tên miền giả. | Dữ liệu mẫu có đường dẫn giữ chỗ. | Tấm giải thích ngay trong app; có đường dẫn thật thì mới mở ra ngoài. | TC_UI_070 |
| 53 | Cao | Workflow | Tắt app hoặc sửa đơn sau lần gửi chưa rõ kết quả thì có thể thành hai đơn (khi nối API thật). | Khóa chống trùng chỉ nằm trong RAM; đổi thứ tự hàng thì cùng khóa mà khác nội dung. | `order/open-order.ts` giữ khóa và mã băm 24 giờ (không giữ thông tin cá nhân), gửi lại đúng nội dung cũ; đơn đã sửa thì hỏi khách trước. | TC_BL_034, TC_API_002, TC_API_003 |
| 54 | Cao | Logic | Bản thử trong Zalo tự điền “Nguyễn Văn An / 0901234567” rồi báo lấy từ Zalo; thẻ quan tâm OA báo thành công dù không mở gì. | Chỉ xét đang dùng dữ liệu mẫu, không xét đang ở trong Zalo. | Trong Zalo lấy tên thật, để khách nhập số; ngoài Zalo ghi rõ “thông tin mẫu”; chưa khai báo OA thì ẩn thẻ. | TC_BL_038 |
| 55 | Trung bình | Logic | Thêm vượt 9.999 bị cắt lặng lẽ; giỏ để qua đêm giữ ngày nhận cũ; dòng có phiên bản không cập nhật giá. | Cắt bằng `Math.min` rồi vẫn báo xong; cách nhận hàng chỉ tải một lần; tra theo ID không trả phiên bản. | Báo còn thêm được bao nhiêu; quay lại app thì tải lại lịch, giá và nói ngày đã đổi; đọc thêm chi tiết cho dòng có phiên bản. | TC_BL_036, TC_BL_037, `cart-model.test.ts` |
| 56 | Trung bình | Logic | Đơn đặt bằng số khác số đã lưu: app tự tra sai, báo lỗi và chặn cập nhật đơn khác; tra cứu chậm kéo khách về trang đơn; form gửi lại thành hai yêu cầu. | Số đoán bị coi như khách nhập; khóa của form nằm trong màn. | Nhớ số đoán sai theo đơn, chuyển sang hỏi số; khóa của form sống suốt lần mở app. | TC_BL_035, TC_BL_039 |
| 57 | Trung bình | UI | Đơn chờ báo giá giao tận nơi hiện “30.000 ₫ + báo giá” ở danh sách đơn; form đặt trước trống dòng giá. | Danh sách xét tổng tiền, không xét tiền hàng. | Lưu thêm `subtotal`; thiếu giá ghi “Liên hệ báo giá”. | TC_BL_026 |
| 58 | Trung bình | UI | Máy bảng: tiền và bộ số lượng rớt hai hàng ở 768px; xoay máy thì lưới hở ô, hàng thẻ lặp, ảnh phóng to hở mép; khung ảnh trắng đè tiêu đề; banner cao hơn màn 720×540; lệch lề ở 1366px. | Số thẻ, số lượt lặp và giới hạn kéo chỉ tính một lần lúc dựng; vài cỡ viết cứng. | Tính lại khi đổi bề rộng; cột hàng tối thiểu 328px; luật màn thấp áp dụng cho mọi bề rộng. | TC_UI_071, TC_UI_073, TC_UI_074, `tablet-27.test.ts` |
| 59 | Trung bình | UI | iPhone: mở bàn phím trong tấm trượt thì đầu tấm trôi khỏi màn; ô tìm bị tự sửa chữ; chạm “Sửa” người nhận không bật bàn phím. | iOS đẩy khung nhìn (`offsetTop`) thay vì co trang; ô tìm chỉ tắt gợi ý, không tắt tự sửa. | `--sheet-top` và `--sheet-keyboard` tính theo khung nhìn; `SEARCH_FIELD_PROPS`; chọn ô ngay trong cú chạm. | TC_UI_072, `text-input.test.ts` |
| 60 | Thấp | UI | Chụm hai ngón làm ảnh kẹt lệch, cuộn chéo đổi ảnh, trang chủ xô khi có sản phẩm đã xem. | Không phân biệt một ngón và nhiều ngón; khung chờ khác cỡ thẻ thật. | Xét số ngón và hướng vuốt; khung chờ dùng đúng thẻ. | TC_UI_073, TC_UI_058, `photo-step.test.ts` |
| 61 | Cao | Nghiệp vụ | **Khách chốt 27/12.** App chỉ ghi “Sẵn hàng”, không cho biết còn bao nhiêu; đặt được quá số trong kho. | `SCOPE_LOCK.md` cũ cấm hiện số tồn. | Hiện “Còn 48 chiếc” (cộng hai kho) ở thẻ, tìm kiếm, chi tiết, so sánh, giỏ; không cho đặt quá số còn; hết thì “Đặt trước”. | TC_BL_040, TC_BL_041 |
| 62 | Trung bình | Nghiệp vụ | **Khách chốt 27/12.** Bản chưa bật đặt hàng giấu giá. | Giá buộc theo cờ đặt hàng. | Giá công khai ở mọi nơi, không phụ thuộc cờ. | TC_BL_040 |
| 63 | Trung bình | UI | **Khách báo.** Hiệu ứng sản phẩm rơi vào giỏ xấu: ảnh vuông nền trắng, bay gãy khúc, số trên giỏ đổi trước khi ảnh tới. | Hai hoạt ảnh nối nhau trên ảnh thu nhỏ; số không chờ hoạt ảnh. | Máy tách nền nhấc lên từ đúng chỗ, bay một đường cong rồi rơi vào giỏ, giỏ nhún, số đổi đúng lúc chạm; bỏ thư viện GSAP. | TC_UI_075, `fly-to-cart.test.ts` |
| 64 | Cao | Logic | Dữ liệu thật: mở DCKIT10 nhưng app chọn sẵn DCKIT78; các nút chọn đều ghi “BK”; tình trạng, giá mượn của máy khác. | `variants[]` của máy chủ là các sản phẩm khác cùng dòng, xếp thứ tự bất kỳ, app lấy phần tử đầu. | `pickVariant`, `getVariantLabels`, `is_sibling`; đổi mã là mở trang của mã đó và giữ số lượng. | TC_BL_042 |
| 65 | Trung bình | UI | **Tester.** Biểu tượng và logo đầu trang chưa cách đều mép trên dưới; dải tải lại chen giữa đầu trang và banner. | Đầu trang 44px nhưng tâm ở 20px. | Đầu trang 40px, biểu tượng không nền; dải tải lại nằm phía trên đầu trang. | TC_UI_065, TC_UI_066 |
| 66 | Trung bình | UI | Mở bàn phím ở trang chi tiết thì ảnh máy co lại; máy bảng: ảnh máy đặt trước cao khác máy có sẵn. | Chiều cao ảnh tính theo `vh` và theo thanh mua. | `--hn-vh` không tính bàn phím; máy bảng dùng số cố định. | TC_UI_076, `stable-viewport.test.ts` |
| 67 | Trung bình | Logic | Thẻ báo hết số lượng theo số lưu trong giỏ từ hôm trước dù kho đã thêm hàng; đổi mã làm số lượng về 1; mạng lỗi lúc hỏi mã cùng dòng thì giỏ báo “ngừng bán”. | Tìm thấy khi soát chéo bản sửa. | Giới hạn theo số thẻ đang ghi; mang số lượng theo khi đổi mã; chưa hỏi được thì giữ nguyên dòng; lượt hỏi thêm chờ tối đa 1,5 giây. | TC_BL_041, TC_BL_042, `cart-model.test.ts` |
| 68 | Thấp | UI | Khung chờ thấp hơn thẻ thật; giỏ thu nhỏ đổi số trước biểu tượng giỏ; đơn tra lại ghi “cái” thay vì “chiếc”. | Thêm dòng số lượng còn mà chưa sửa khung chờ; hai nơi đếm riêng. | Khung chờ có thêm vạch; hai số dùng chung một nguồn; đơn vị đi qua `getOrderUnit`. | TC_UI_075, TC_UI_077 |
| 69 | Trung bình | Hiệu năng | Mở Trang chủ bị khựng hơn sau khi thêm dòng số lượng còn: tác vụ dài trung vị 318 ms, bản cũ 282 ms (cùng máy, CPU chậm 4 lần). | Lưới “Tất cả sản phẩm” nằm dưới màn hình vẫn được dàn cùng lúc với banner, chiếm khoảng nửa thời gian dàn trang. | `GrowingProductGrid`: lượt đầu dựng một hàng, các khung hình sau dựng dần; quay lại giữa trang thì dựng đủ ngay. Đo lại: khoảng 261 ms, bản cũ 316 ms. | TC_UI_045 (còn vượt ngưỡng, xem mục 1), TC_UI_062 |

Lưu ý cho lỗi 11–12: tìm thấy khi rà toàn bộ màn ở đúng vùng app của Galaxy S25 Ultra trong Zalo (412 × 827, có cụm nút Zalo góc trên phải). Cùng đợt đã sửa các lỗi hiển thị nhỏ (không có ca riêng, kiểm bằng ảnh chụp và số đo): hàng gợi ý ở giỏ và "Xem tiếp" ở trang chủ sát mép trái; giá ở "Xem tiếp" bị cắt đơn vị; ảnh kết quả tìm kiếm bị cắt; ảnh sản phẩm ở bước xác nhận quá nhỏ; thẻ thứ ba của hàng bán chạy chỉ ló 3px; nội dung lọt qua hai bên thanh "Tiếp tục"; màn thành công ghi "Thường mua kèm" khi dữ liệu là sản phẩm liên quan (đổi thành "Có thể bạn cần thêm") và nút ở hàng này lệch kiểu thẻ sản phẩm; chi tiết đơn ghi "1 dòng" (đổi thành "1 sản phẩm"); nút hỗ trợ nổi che chữ nút "Thêm vào giỏ" cột phải, mũi tên cuối hàng ở Danh mục/Hướng dẫn và mép ô số điện thoại ở tra cứu đơn. Chủ dự án quyết định bỏ nút nổi khi bật đặt hàng và thêm **tab "Hỗ trợ" thứ tư** ở thanh dưới: tab mở trang Hỗ trợ gồm đúng ba kênh của nút nổi (Chat Zalo, Gọi hotline, Gửi yêu cầu tư vấn; cùng nguồn cấu hình) và ba lối tự tra cứu (Đơn hàng của tôi, Hướng dẫn, Yêu cầu đã gửi). Ca hồi quy: TC_UI_026. Chế độ chưa bật đặt hàng giữ 3 tab (đã có tab "Liên hệ") và cũng bỏ nút nổi (mã và CSS của nút đã xóa hẳn khỏi repo; đã đối chiếu CSS dựng trước/sau trùng từng luật ngoài các luật của nút, đầu trang đo lại không lệch); trang Liên hệ ở chế độ này thêm thẻ Chat Zalo và dùng cùng số hotline dự phòng với nút nổi cũ để không mất kênh nào (Vitest `support-hub.test.ts`). Cùng đợt chỉnh cách đo của hai ca cho bớt nhiễu khi máy chạy bận (không đổi mã app): TC_UI_011 ghi vị trí cuộn ngay lúc chạm vào thẻ (trước đây đọc trước rồi mới bấm, trong khi công cụ kiểm thử có thể tự cuộn lại thẻ còn đang trượt lên; đã đo 8/8 lượt app trả về đúng vị trí lúc chạm); bước "thêm vào giỏ" dùng chung nay chờ số trong giỏ tăng rồi mới đi tiếp.

Lưu ý cho lỗi 13–14: tìm thấy khi rà bản chưa bật đặt hàng trên khung Galaxy S25 Ultra, với dữ liệu mẫu và với 933 sản phẩm thật của máy chủ DEV (chỉ gọi đọc; mọi lệnh ghi bị chặn ngay tại trình duyệt kiểm thử). Cùng đợt đã sửa các điểm hiển thị nhỏ, kiểm bằng ảnh chụp, số đo và Vitest: tên sản phẩm còn lặp "– MÃ (biến thể)" ở 312/933 sản phẩm thật vì dữ liệu dùng gạch ngang dài (`getProductDisplayName`, áp dụng cả cho thẻ so sánh, danh sách yêu cầu, tiêu đề ảnh lớn); ảnh sản phẩm thật (JPG nền trắng) lộ khung trắng góc vuông trên băng chuyền trang chủ; thông báo so sánh không tự tắt, đè lên ảnh và hiện lại ở các trang sau (nay tắt sau 7 giây, TC_UI_027 có kiểm); màn "Đặt hàng trực tuyến chưa mở" ở `/orders` thiếu nút về Trang chủ và lối sang sản phẩm; chữ "Tiếp tục mua sắm" ở bản chưa bán hàng; dòng ghi chú kỹ thuật ở trang chọn sản phẩm; nút gọi còn màu tím cũ ở màn "Sản phẩm hiện không khả dụng". Chưa đổi, có chủ ý: nút quay lại "Trang chủ" ở trang chọn sản phẩm (đổi thành quay lại trang trước sẽ tạo vòng lặp với form yêu cầu).

Lưu ý cho lỗi 15–19: tìm thấy khi rà sâu toàn bộ giao diện (chụp ×2 mọi màn ở 412 × 827, 360 × 720 và 800 × 1100, bộ dò tự động đo tràn/lệch/chồng lấn, rồi soát bằng mắt). Cùng đợt đã sửa hơn 80 điểm hiển thị nhỏ, kiểm bằng ảnh chụp, số đo và Vitest: một màu thương hiệu cho mọi nút và tiêu đề (trước có ba sắc navy lệch nhau); băng cuộn ngang ở trang chủ chạy tới mép màn hình; thanh "Tiếp tục" của giỏ tràn hai mép và nằm sát thanh tab; nhịp đầu trang giống nhau ở mọi màn (nút quay lại 40px, tiêu đề cách 12px); khoảng trống thừa cuối trang chi tiết và cuối giỏ; hiện dần khi lướt ngắn lại và bỏ qua khi lướt nhanh hoặc vừa quay lại; khung giờ viết một kiểu "08:00–12:00"; "Giao đến địa chỉ" thống nhất ở mọi bước; tấm chọn tỉnh ghi loại đơn vị thay vì lặp tên; nút so sánh đang chọn ghi "Đang so sánh"; chấm cam của tab không còn nằm cạnh số trong giỏ; hai mã giảm giá cùng kiểu ở giỏ và ở bước xác nhận; nút "Đặt hàng" còn khóa thì ghi lý do ngay bên dưới. Giữ nguyên có chủ ý (nghiệp vụ hoặc có ca UAT khóa câu chữ): sản phẩm "Liên hệ báo giá" vẫn thêm được vào giỏ; tổng ở giỏ chưa trừ mã giảm giá (ghi rõ "trừ ở bước sau"); họ tên và số điện thoại che bớt ở chi tiết đơn; tab Giỏ hàng sáng ở các màn đơn hàng.

Lưu ý cho lỗi 9: bộ định tuyến lên bản chính mới. Toàn bộ ca Vitest và bộ kiểm thử hệ thống đều đạt sau nâng cấp, nhưng **chưa chạy trong Zalo thật**. Trước khi phát hành cần mở app trong Zalo một lượt (TC_UI_023). Muốn lùi: khôi phục `package-lock.json` của commit trước rồi `npm ci`.

Lưu ý cho lỗi 10: đây là thay đổi công cụ dùng để build và deploy lên Zalo. Đã kiểm ở môi trường này: bản build bằng vite 6 có cùng danh sách tệp và cùng cấu trúc `app-config.json` với bản vite 5 (kích thước lệch 1–2%); `zmp-cli start` chạy được (khung Zalo cổng 3000, app cổng 2999); `zmp-cli build` đi tới đúng bước đòi đăng nhập như bản cũ; `npm ci` sạch. **Chưa kiểm được**: `zmp-cli login` và `zmp-cli deploy` (cần tài khoản Zalo). Cần Node ≥ 22.12 (yêu cầu của vitest 5). Sau khi kéo mã về: chạy `npm ci`, rồi deploy thử một bản testing. Muốn lùi: khôi phục `package.json`, `package-lock.json`, `tsconfig.json` của commit trước rồi `npm ci`.

## 5. Lỗi còn mở, thuộc máy chủ (app không sửa được)

| # | Mức | Ca | Hiện tượng | Việc DEV backend cần làm |
| :--- | :--- | :--- | :--- | :--- |
| 1 | Thấp | TC_SEC_011 | Header `Server: nginx/1.28.3 (Ubuntu)` lộ phiên bản, giúp kẻ tấn công chọn đúng lỗ hổng. | Thêm `server_tokens off;` vào khối `http` của nginx, reload. |
| 2 | Chặn phát hành luồng đặt hàng | TC_API_013 | Bảy API trong hợp đồng chưa dựng (đều 404, riêng sắp xếp bán chạy trả 400): tra cứu đơn (P4), hủy đơn (P5), tỉnh/phường (P6/P7), SĐT Zalo (P8), ưu đãi (P10), kiểm tra mã (P11), bán chạy (P12). `/config` chưa có `feature_flags.orders`; sản phẩm chưa có `price`. | Dựng theo `docs/orders/API_CONTRACT_PV_ORDERS.md` và `API_BO_SUNG_MOCK.md`. Xong thì chạy lại TC_API_013 và toàn bộ lớp BL với `VITE_USE_DEV_MOCK=false`. |
| 3 | Lưu ý tích hợp | TC_API_006 | App đọc thời gian chờ 429 từ `meta.retry_after_seconds` hoặc header `Retry-After`. Gọi chéo tên miền thì trình duyệt chỉ đọc được header nếu máy chủ khai `Access-Control-Expose-Headers: Retry-After`. | Giữ `retry_after_seconds` trong thân (đúng hợp đồng) hoặc expose header. |

### Ngoại lệ đã ghi nhận ở công cụ build (TC_SEC_016)

TC_SEC_016 đạt vì mục high duy nhất còn lại nằm trong danh sách ngoại lệ `scripts/qa/audit-exceptions.json`. QA đề xuất và **chủ dự án đã chấp nhận ngày 2026-12-23, gia hạn cùng ngày** sau khi zmp-cli 4.0.8 ra (bản này vẫn dùng `zmp-cli-core` 1.1.8 → `tar` 7.x nên nâng lên không vá được). Muốn rút lại: xóa mục đó, ca sẽ trượt lại.

| Gói | Mức | Vì sao chưa vá được | Đường khai thác trong dự án | Khi nào hết hiệu lực |
| :--- | :--- | :--- | :--- | :--- |
| `tar` 7.5.24 (gói con của `zmp-cli-core` 1.1.8, đi kèm zmp-cli 4.0.7) | high (npm đếm 3 mục: tar, zmp-cli-core, zmp-cli) | Dòng 7.x không có bản vá. Đã thử ép lên tar 8: giao diện lập trình đổi (hàm giải nén trả về Promise thay vì luồng) làm hỏng zmp-cli, nên đã gỡ. | zmp-cli chỉ dùng tar khi tải mẫu dự án mới từ GitHub, và tự lọc chỉ giải nén tệp/thư mục thường. Dự án này không chạy lệnh tạo dự án. | Tự động, khi `zmp-cli-core` có bản mới hơn 1.1.8 (gói trực tiếp kéo `tar` vào): ca sẽ trượt và nhắc xét lại. |

Ngoài ra còn 4 mục moderate và 1 mục low (uuid, qs, koa) trong `chii`, công cụ gỡ lỗi từ xa đi kèm zmp-cli; không có bản vá trong dải phiên bản zmp-cli cho phép và không thuộc ngưỡng high/critical của ca kiểm thử.

## 6. Các ca `BLOCKED` và `N/A`

`BLOCKED` nghĩa là kịch bản đúng và cần thiết nhưng không chạy được từ đây; không phải đạt, cũng không phải trượt.

| Ca | Vì sao chưa chạy | Ai chạy, cần gì |
| :--- | :--- | :--- |
| TC_UI_023 | Cần máy thật có Zalo (vùng an toàn, bàn phím ảo, nút Back vật lý, WebView cũ). | Người dùng: `npx zmp-cli start --mode order-preview`, quét QR. |
| TC_DB_010 | Transaction/Rollback, unique constraint cho Idempotency-Key, chỉ mục, sao lưu: cần vào CSDL. | DEV backend. |
| TC_CS_008 | Redis TTL, Cache Invalidation khi đổi giá, Cache Stampede, Dead Letter Queue. | DEV backend. |
| TC_API_013 | Bảy API chưa dựng (mục 5). | DEV backend. |
| TC_SEC_014 | Chống dò SĐT khi tra cứu đơn, Audit Log: cần API P4 và nhật ký máy chủ. | DEV backend. |
| TC_PERF_009 | Load/Stress/Spike Test, N+1 Query, Connection Pool: không thử tải lên môi trường dùng chung. | DEV chạy `scripts/qa/load/k6-catalogue.js` trên staging. |
| TC_INFRA_004 | CPU/RAM/ổ đĩa, log rotation, sao lưu, cron, cảnh báo: cần SSH/giám sát. | DEV/vận hành. |
| TC_HA_004 | Tắt một nút, health check, failover CSDL, phát hành cuốn chiếu: cần quyền Load Balancer. | DEV/vận hành. |
| TC_BL_023, TC_API_014, TC_SEC_015 (`N/A`) | Không có vai trò/duyệt, không có Webhook, không có đăng nhập. | Thêm ca khi hệ thống có các phần này. |

## 7. Khuyến nghị (chưa làm, cần quyết định)

- **CSP**: `index.html` dùng CSP mặc định của mẫu Zalo (`default-src * 'unsafe-inline' 'unsafe-eval'`), gần như không chặn gì. Siết lại cần thử trong Zalo thật vì SDK có thể phụ thuộc. Hiện rủi ro được chặn ở tầng mã: không có `dangerouslySetInnerHTML`/`eval` (TC_SEC_004) và ba ca XSS đều đạt.
- **Tệp phông thừa (đã xử lý)**: 10 tệp `.ttf` trong `public/fonts` và `src/assets/fonts` không còn được CSS dùng, đã xóa theo đồng ý của chủ dự án; gói phát hành nhẹ đi khoảng 280 kB. Ba tệp `.woff2` giữ nguyên.
- **Danh mục tỉnh/phường**: bản thật cần máy chủ làm proxy tới AddressKit (`VITE_ADDRESS_KIT_URL`); dịch vụ sập thì app đã tự lùi về danh sách dự phòng (TC_API_008).
- **Sass**: build in cảnh báo hàm toàn cục cũ (`nth`) và `@import` sẽ bị bỏ ở Dart Sass 3. Chưa ảnh hưởng; cần chuyển sang `@use`/`list.nth` trước khi nâng Sass bản chính.
- **Độ trễ máy chủ**: TTFB đo từ máy kiểm thử ở nước ngoài, chỉ để tham khảo; số liệu thật phải đo trong nước bằng kịch bản k6.

## 8. Bảng test case và kết quả

Cột Trạng thái: `[x] PASS` đã chạy và đạt · `[ ] FAIL` đã chạy và trượt · `[ ] BLOCKED` chưa chạy được · `N/A` không áp dụng.

<!-- KET-QUA-TU-DONG -->

_Lần chạy: 2026-12-27T03:27:49.078Z · máy chủ DEV: https://khohoanamdev.lptech.info.vn_

| Lớp | Tổng | PASS | FAIL | BLOCKED | N/A |
| :--- | ---: | ---: | ---: | ---: | ---: |
| 1. UI/UX & Frontend | 77 | 75 | 1 | 1 | 0 |
| 2. Business Logic & Workflow | 42 | 41 | 0 | 0 | 1 |
| 3. Data & Database | 10 | 9 | 0 | 1 | 0 |
| 4. Cache & State | 8 | 7 | 0 | 1 | 0 |
| 5. API & Integration | 14 | 12 | 0 | 1 | 1 |
| 6. Security | 19 | 16 | 1 | 1 | 1 |
| 7. Performance | 9 | 8 | 0 | 1 | 0 |
| 8. Server & Infrastructure | 4 | 3 | 0 | 1 | 0 |
| 9. Load Balancing & HA | 4 | 3 | 0 | 1 | 0 |
| **Tổng** | **187** | **174** | **2** | **8** | **3** |

Trong số PASS có 1 ca đạt kèm ngoại lệ đã ghi nhận: TC_SEC_016.

### 1. UI/UX & Frontend

| Test ID | Tầng hệ thống | Phân loại | Tên kịch bản | Điều kiện & Dữ liệu mẫu | Các bước thực hiện | Kết quả mong đợi | Trạng thái |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| TC_UI_001 | UI | Positive | Hiển thị đúng trên điện thoại nhỏ tới lớn | Giỏ có 1 sản phẩm. Khung 320, 360, 390, 430px. | 1. Mở lần lượt 12 màn chính ở từng bề rộng<br>2. Đo độ tràn ngang của trang và vùng cuộn | Không màn nào cuộn ngang, không lỗi JS. | `[x] PASS` |
| TC_UI_002 | UI | Positive | Hiển thị đúng trên máy tính bảng và khi xoay ngang | Khung 768×1024, 1024×768 và điện thoại xoay ngang 844×390. | 1. Mở 12 màn chính<br>2. Đo độ tràn ngang | Không tràn ngang, không lỗi JS. | `[x] PASS` |
| TC_UI_003 | UI | Edge | Nút chính không bị cắt chữ ở màn 320px | Khung 320×568, giỏ có 1 sản phẩm. | 1. Mở danh sách, chi tiết, giỏ, thanh toán<br>2. Đo từng nút chính: nằm trọn trong màn và chữ không bị cắt | Mọi nút chính nằm trọn bề ngang màn hình, chữ hiện đủ. | `[x] PASS` |
| TC_UI_004 | UI | Edge | Vùng an toàn: tai thỏ và thanh Home không che nội dung | Giả lập vùng an toàn trên 47px, dưới 34px (iPhone có Dynamic Island). | 1. Đặt biến vùng an toàn<br>2. Mở trang chủ, chi tiết, giỏ<br>3. Đo nút đầu trang, thanh tab dưới, thanh mua dính | Nút đầu trang nằm dưới vùng tai thỏ; thanh tab và nút mua nằm trên thanh Home. | `[x] PASS` |
| TC_UI_005 | UI | Edge | Logo không đè nút hệ thống của Zalo (viên ⋯ ✕) | Giả lập máy chủ Zalo (data-host=zalo) ở 320, 360, 390px, tai thỏ 0, 47, 59px. | 1. Bật chế độ Zalo<br>2. Đo mép phải logo so với vùng viên nút Zalo (~100px bên phải) | Logo kết thúc trước vùng nút Zalo, không bị cắt. | `[x] PASS` |
| TC_UI_006 | UI | Edge | Bàn phím ảo không che ô đang nhập và nút gửi | Màn 390×844, bàn phím mở làm vùng nhìn còn 390×420. | 1. Mở giỏ, mở tấm Thời gian nhận<br>2. Thu vùng nhìn còn 420px (bàn phím mở)<br>3. Chạm ô Ghi chú<br>4. Nhìn nút Xong của tấm | Ô đang nhập nằm trong vùng nhìn, không bị thanh dính/thanh tab che; nút gửi cuộn tới được và bấm được. | `[x] PASS` |
| TC_UI_007 | UI | Positive | Có khung chờ (skeleton) khi tải lâu hơn 300ms | Máy chủ mẫu trễ 350ms. | 1. Mở danh sách, chi tiết, trang chủ<br>2. Theo dõi khung chờ từ lúc trang bắt đầu chạy<br>3. Chờ dữ liệu về | Khung chờ hiện trong lúc tải, biến mất khi có dữ liệu; không có màn trắng. | `[x] PASS` |
| TC_UI_008 | UI | Negative | Bấm đúp nút Đặt hàng chỉ tạo một đơn | Đã tới bước Xác nhận, đã tích đồng ý. | 1. Bấm Đặt hàng hai lần liên tiếp trong cùng một nhịp<br>2. Chờ màn thành công<br>3. Đếm đơn trong máy chủ mẫu và trong lịch sử | Đúng 1 đơn được tạo; nút khóa trong lúc gửi. | `[x] PASS` |
| TC_UI_009 | UI | Negative | Bấm đúp Thêm vào giỏ không sinh dòng trùng | Giỏ trống, mở danh sách. | 1. Bấm Thêm vào giỏ hai lần liên tiếp trên cùng một thẻ<br>2. So số trên huy hiệu với dữ liệu lưu | Chỉ một dòng cho sản phẩm; số lượng bằng số lần chạm được nhận (1–2); huy hiệu khớp dữ liệu. | `[x] PASS` |
| TC_UI_010 | UI | Negative | Bấm đúp Gửi đăng ký đặt trước chỉ tạo một yêu cầu | Sản phẩm tạm hết, mở form đặt trước. | 1. Điền họ tên, số điện thoại, đồng ý<br>2. Gửi form hai lần liên tiếp<br>3. Đếm yêu cầu trong máy chủ mẫu | Đúng 1 yêu cầu được ghi; hiện mã yêu cầu. | `[x] PASS` |
| TC_UI_011 | UI | Positive | Quay lại giữ đúng vị trí cuộn, không thoát nhầm | Danh sách sản phẩm đã cuộn xuống. | 1. Từ Trang chủ sang Danh mục → Tất cả sản phẩm<br>2. Cuộn xuống, mở một sản phẩm<br>3. Bấm quay lại của máy hai lần | Về lại danh sách đúng vị trí đã cuộn; lần quay lại tiếp theo về màn trước, không ra trang trắng. | `[x] PASS` |
| TC_UI_012 | UI | Edge | Máy bật Dark Mode vẫn đọc được | Hệ điều hành ở chế độ tối. | 1. Mở trang chủ, thanh toán<br>2. Đo màu nền trang, màu chữ, nền ô nhập | App giữ giao diện sáng nhất quán: nền sáng, chữ tối, ô nhập nền trắng (không bị trình duyệt đảo màu). | `[x] PASS` |
| TC_UI_013 | UI | Edge | Tôn trọng cài đặt Giảm chuyển động | Máy bật Giảm chuyển động. | 1. Mở trang chủ, chờ 7 giây<br>2. Kiểm tra banner và nội dung | Banner không tự chạy; nội dung hiện đủ ngay, không lỗi. | `[x] PASS` |
| TC_UI_014 | UI | Edge | Tên sản phẩm dài (dữ liệu thật) không vỡ thẻ | Dữ liệu thật từ máy chủ DEV, tên tới 60+ ký tự. Khung 320px. | 1. Mở danh sách sản phẩm với dữ liệu thật<br>2. Đo chiều cao tên và bề ngang thẻ | Tên hiện tối đa 3 dòng; nội dung không tràn khỏi thẻ. | `[x] PASS` |
| TC_UI_015 | UI | Negative | Ảnh sản phẩm lỗi tải hiện khung thay thế | Máy chủ ảnh bị chặn (mất mạng tới CDN ảnh). | 1. Mở danh sách và chi tiết với dữ liệu thật<br>2. Kiểm tra từng ảnh | Không có biểu tượng ảnh vỡ; mỗi ảnh lỗi được thay bằng khung "chưa có hình"; app không lỗi. | `[x] PASS` |
| TC_UI_016 | UI | Positive | Trợ năng: không lỗi nghiêm trọng (axe-core, WCAG 2.1 AA) | Cần gói axe-core. 10 màn chính. | 1. Chạy axe-core trên từng màn<br>2. Lọc lỗi mức serious/critical | 0 lỗi serious/critical (tương phản, nhãn, vai trò, tên nút). | `[x] PASS` |
| TC_UI_017 | UI | Positive | Vùng chạm đủ lớn (tối thiểu 24×24, nút chính ≥ 44) | Khung 390px, 6 màn chính. | 1. Với mỗi nút/đường dẫn/ô nhập đang thấy, thử chạm 4 điểm cách tâm 11px<br>2. Đo chiều cao nút chính | Mọi điểm thử đều trúng đúng phần tử (WCAG 2.2 mục 2.5.8); nút hành động chính cao ≥ 44px. | `[x] PASS` |
| TC_UI_018 | UI | Positive | Menu là hộp thoại đúng chuẩn: giữ focus, Esc để đóng | Màn Danh mục. | 1. Mở menu<br>2. Kiểm tra focus nằm trong menu<br>3. Nhấn Esc | Menu có role=dialog, focus nằm trong menu, Esc đóng menu và trả focus về nút mở. | `[x] PASS` |
| TC_UI_019 | UI | Negative | Đường dẫn không tồn tại hiện trang 404 có lối về | Đường dẫn /khong-co-trang-nay và /products/khong-ton-tai. | 1. Mở đường dẫn sai<br>2. Bấm nút về trang chủ | Hiện thông báo không tìm thấy kèm nút quay về; không màn trắng, không lỗi JS. | `[x] PASS` |
| TC_UI_020 | UI | Positive | Trạng thái trống có hướng dẫn bước tiếp theo | Người dùng mới, chưa có dữ liệu. | 1. Mở giỏ, đơn hàng, đã lưu, đã xem, yêu cầu đã gửi, tìm từ khóa vô nghĩa | Mỗi màn có biểu tượng, câu giải thích và ít nhất một nút hành động. | `[x] PASS` |
| TC_UI_021 | UI | Positive | Lưới sản phẩm đổi số cột theo màn hình | Khung 390, 768, 1024px. | 1. Mở danh sách ở từng bề rộng<br>2. Đếm số cột của hàng đầu | Điện thoại 2 cột, tablet dọc 3 cột, tablet ngang 4 cột. | `[x] PASS` |
| TC_UI_022 | UI | Positive | Chuyển động mượt (đo trên bản build) | Bản build thật, máy thử giảm tốc CPU 4 lần (tương đương điện thoại tầm trung). | 1. Mở trang chủ<br>2. Trong 4 giây vừa cuộn vừa để banner tự chuyển<br>3. Đo khoảng cách giữa các khung hình và tác vụ dài | Khung hình trung vị ≤ 20ms (≈ 60fps trong phòng thử), không có tác vụ nào chặn luồng chính quá 200ms. | `[x] PASS` |
| TC_UI_023 | UI | Edge | Trên Zalo thật: vùng an toàn, bàn phím iOS, vuốt mép để quay lại | iPhone có Dynamic Island + Android, mở Mini App trong Zalo. | 1. Mở app trong Zalo<br>2. Nhập form thanh toán với bàn phím thật<br>3. Vuốt mép trái để quay lại ở từng màn | Không bị che bởi tai thỏ/thanh Home/bàn phím; vuốt quay lại về màn trước, không thoát app. | `[ ] BLOCKED` |
| TC_UI_024 | UI | Positive | Tấm Lọc và sắp xếp: nút Áp dụng không bị thanh tab che | Khung Galaxy S25 Ultra trong Zalo (412 × 827) và điện thoại nhỏ (360 × 716). | 1. Mở danh sách sản phẩm<br>2. Bấm "Bộ lọc & sắp xếp"<br>3. Chọn sắp xếp theo tên<br>4. Bấm "Áp dụng" | Hai nút "Xóa bộ lọc" và "Áp dụng" nằm trên cùng, bấm được; tấm lọc đóng và danh sách nhận tiêu chí sắp xếp. | `[x] PASS` |
| TC_UI_025 | UI | Positive | Thông báo không che thanh tab, thanh mua và thanh "Đặt hàng" | Khung 412 × 827, giỏ trống. | 1. Ở danh sách, bấm "Thêm vào giỏ" trên thẻ<br>2. Ở trang chi tiết, cuộn xuống rồi bấm "Thêm vào giỏ" trên thanh mua dính<br>3. Ở giỏ hàng, xóa một dòng<br>4. Bấm "Hoàn tác" khi thông báo còn hiện | Thêm từ thẻ không bật thông báo (thẻ đổi thành bộ − số +); nút ở trang chi tiết tự đổi thành "Đã thêm", không bật thông báo; thông báo "Hoàn tác" ở giỏ nằm trọn phía trên thanh "Đặt hàng" và bấm được. | `[x] PASS` |
| TC_UI_026 | UI | Positive | Tab Hỗ trợ thay nút hỗ trợ nổi | Bật đặt hàng. Khung 412 × 827 và 360 × 716. | 1. Mở trang chủ, đọc thanh tab<br>2. Mở danh sách, danh mục, đơn hàng, hướng dẫn: tìm nút hỗ trợ nổi<br>3. Bấm tab "Hỗ trợ"<br>4. Bấm "Chat Zalo", rồi "Hướng dẫn", rồi quay lại và bấm "Gửi yêu cầu" | Thanh tab có 4 mục (Trang chủ, Danh mục, Giỏ hàng, Hỗ trợ), chữ không bị cắt; không màn nào còn nút hỗ trợ nổi; trang Hỗ trợ có đủ Chat Zalo, gọi hotline (hiện số), trạng thái giờ làm việc ba hàng việc hay làm, câu hỏi mở tại chỗ và lịch trong tuần; ngoài giờ thì nút chính là Gửi yêu cầu, bấm vào mở đúng đích; tab Hỗ trợ sáng ở trang Hỗ trợ và Hướng dẫn. | `[x] PASS` |
| TC_UI_027 | UI | Positive | Bản chưa bật đặt hàng: trang chi tiết luôn có nút gửi yêu cầu, gọi và chat | Chưa bật đặt hàng (chế độ dev-preview). Khung 412 × 827 và 360 × 716. Cấu hình công khai không có hotline và Zalo OA. | 1. Mở trang chi tiết một sản phẩm sẵn hàng, KHÔNG cuộn: đo thanh dính<br>2. Đọc nút gọi, bấm nút chat<br>3. Bấm nút gửi yêu cầu ngay ở màn đầu<br>4. Mở sản phẩm đặt trước<br>5. Bấm "So sánh", chờ thông báo<br>6. Mở /orders<br>7. Đối chiếu: mở cùng trang ở bản bật đặt hàng | Thanh dính hiện ngay ở màn hình đầu và bấm được ("Gửi yêu cầu đặt hàng", sản phẩm đặt trước là "Đăng ký đặt trước"); nút gọi có số, nút chat mở Zalo (không còn nút xám hay báo "chưa sẵn sàng"); bấm gửi yêu cầu vào danh sách đã chọn sẵn sản phẩm; thông báo so sánh tự tắt, nút vẫn "Đã chọn"; /orders có nút về Trang chủ và "Xem sản phẩm". Bản bật đặt hàng: thanh số lượng và nút Thêm vào giỏ cũng hiện và bấm được ngay màn đầu. | `[x] PASS` |
| TC_UI_028 | UI | Positive | Rà lỗi nhỏ: lớp phủ, băng cuộn, thanh dính, máy hẹp, hover trên cảm ứng | Bật đặt hàng. Khung 412 × 827 và 360 × 716. | 1. Mở tấm "Lọc và sắp xếp" và tấm chọn tỉnh: thử chạm vào logo ở đầu trang<br>2. Trang chủ: đo khối "Sản phẩm bán chạy" và độ tràn ngang ở 360px<br>3. Giỏ hàng: cuộn tới cuối, đo thanh "Đặt hàng" so với đáy màn hình<br>4. Chi tiết ở 360px: đo hàng tab và nút "Thêm vào giỏ"<br>5. Chi tiết đơn: đo khoảng cách hai nút cuối<br>6. Đếm luật :hover nằm ngoài @media (hover: hover) | Lớp phủ che cả đầu trang (không chạm được logo/ô tìm phía sau); khối bán chạy có một thẻ lớn rồi hai cột, nằm gọn trong lề, trang không tràn ngang; thanh "Đặt hàng" tràn hai mép và nằm sát ngay trên thanh tab; 4 tab chi tiết nằm trọn trong 360px, chữ trên nút không gãy dòng; "Mua lại đơn này" và "Hủy đơn" cách nhau ≥ 8px; không còn luật :hover nào áp dụng trên màn cảm ứng. | `[x] PASS` |
| TC_UI_029 | UI | Positive | Máy tính bảng: dọc 800 × 1228, ngang 1280 × 748, máy bảng nhỏ 600 × 912 | Bật đặt hàng. Ba khung máy tính bảng. | 1. Mỗi khung: mở trang chủ, đo thanh tab, nút tìm, thẻ đầu của băng "Sản phẩm bán chạy", tràn ngang<br>2. 600px: đo tên các ô "Hôm nay bạn làm gì?"<br>3. Ngang: mở tấm lọc, tìm "may", thêm hàng rồi cuộn giỏ để đo thẻ tóm tắt dính<br>4. Dọc: đo dòng mã giảm giá trong cột tóm tắt của giỏ, mở tấm chọn mã và chạm vé đầu tiên | Ở cả ba khung vẫn là khung di động (thanh tab rộng hết màn, bám đáy); nút tìm ở đầu trang bấm được, thẻ đầu của băng cuộn thẳng lề nội dung; không tràn ngang; tên danh mục không bị cắt; tấm lọc không rộng quá 640px; kết quả tìm kiếm chia cột; thẻ tóm tắt dính nằm dưới đầu trang; dòng mã giảm giá nằm trọn trong cột; tấm chọn mã nằm trên mọi thứ khác. | `[x] PASS` |
| TC_UI_030 | UI | Positive | Bố cục máy tính bảng: chi tiết, So sánh, chọn nhiều sản phẩm, đơn hàng, ảnh lớn | Bật đặt hàng. Khung 712, 800, 920 và 1280px. | 1. Mỗi khung: mở chi tiết, So sánh (2 model), Yêu cầu nhiều sản phẩm; đo cột và tràn ngang<br>2. 800px: mở ảnh lớn, đo bề rộng hộp<br>3. 800px: đặt một đơn, đo tiến trình đơn | Chi tiết: ảnh và giá nằm cạnh nhau, nút mua thấy ngay màn đầu; So sánh: mỗi model một cột, hai model chung nhóm thông số nằm cùng một hàng; danh sách chọn sản phẩm chia hai cột, nút tiếp tục nằm trên thanh tab và ghi đúng số đã chọn; ảnh lớn phủ kín màn; tiến trình đơn nằm ngang; không màn nào tràn ngang. | `[x] PASS` |
| TC_UI_031 | UI | Positive | iPhone và iPad: ô nhập không làm iOS tự phóng to, giỏ hàng máy tính bảng không đè nhau | Bật đặt hàng. iPhone SE 375×647, iPhone 16 393×759, iPad 820×1136, iPad ngang 1180×776, Tab S9 ngang 1280×748. Chạy bằng Chromium với kích thước và User-Agent iOS, không phải WebKit thật. | 1. Mở Tìm kiếm, Chi tiết, Yêu cầu tư vấn, Thanh toán, Đơn hàng: đo cỡ chữ mọi ô nhập và tràn ngang<br>2. Máy tính bảng: mở giỏ, cuộn cuối trang, đo dải gợi ý và khung tóm tắt; đo nút đặt hàng ở đầu trang | Mọi ô nhập từ 16px trở lên; không tràn ngang; dải gợi ý và khung tóm tắt không giao nhau; nút đặt hàng nằm trọn trong màn ngay khi mở giỏ. | `[x] PASS` |
| TC_UI_032 | UI | Positive | Logo Hoa Nam hiện trên mọi màn | Bật đặt hàng, giỏ có hàng. Khung 360 × 716 và 800 × 1228. | 1. Mở lần lượt mọi màn chính<br>2. Đo logo ở đầu trang | Mỗi màn có đúng một logo ở đầu trang, nhìn thấy trọn, không bị che. | `[x] PASS` |
| TC_UI_033 | UI | Edge | Cỡ chữ của máy từ rất nhỏ tới rất lớn không làm vỡ trang chủ, danh sách, chi tiết | Cỡ chữ hệ thống 0,8 · 1 · 1,15 · 1,3 · 1,5 phóng đúng như Android WebView (chữ to lên, khung px và em giữ nguyên). Khung 320, 384, 800px. | 1. Đặt cỡ chữ<br>2. Mở từng màn<br>3. Đo tràn ngang, chữ tràn nút, giá đè nút "+" | Không tràn ngang, chữ nằm trọn trong nút, giá không đè nút. | `[x] PASS` |
| TC_UI_034 | UI | Edge | Không nút hay chữ nào nằm dưới viên nút ⋯ ✕ của Zalo, ở mọi màn và mọi hộp thoại | Giả lập Zalo (data-host=zalo) ở 320, 390, 820px. Vùng viên nút: 106px mép phải, cao 44px với mọi thứ đứng yên (đầu trang, hàng mục, hộp thoại); nội dung đang cuộn qua thì tới mép đầu trang 40px (đo trên máy thật: viên nút rộng 87px, từ 3 tới 36px). | 1. Mở từng màn, đầu trang và sau khi cuộn<br>2. Mở menu, bộ lọc, ảnh lớn, chọn model, quyền riêng tư, xóa lịch sử, mã giảm giá, hủy đơn<br>3. Dò mọi nút và chữ trong vùng viên nút | Vùng viên nút trống (trừ nền mờ sau hộp thoại); nút đóng của app không nằm sát nút đóng của Zalo. | `[x] PASS` |
| TC_UI_035 | UI | Positive | Bản đóng gói chạy trong khung trang của Zalo vẫn hiện đủ ảnh máy ở mọi màn | Bản build; trang ở /zapps/<app>/, tệp ở địa chỉ khác như h5.zadn.vn của Zalo; khung trang của Zalo thay index.html. | 1. Mở trang chủ, danh mục, danh sách, chi tiết, hỗ trợ<br>2. Kiểm mọi ảnh và mọi tệp trả về | Mọi ảnh hiện, không tệp nào 404, trang khai báo tiếng Việt. | `[x] PASS` |
| TC_UI_036 | UI | Edge | Cỡ chữ hệ thống 115% (Android phóng chữ trong Zalo): đầu trang thẳng hàng viên nút Zalo, không chữ nào bị cắt | Màn 384×785 như ảnh máy thật; mọi cỡ chữ nhân 1,15 còn khung giữ nguyên. | 1. Mở các màn chính<br>2. Đo tâm logo và nút so với tâm viên nút "⋯ ✕" (20px)<br>3. Dò chữ bị cắt, biểu tượng lệch tâm, hàng lọc xuống dòng | Logo và nút lệch viên nút không quá 2px; không cắt chữ; biểu tượng đúng tâm; hàng lọc và nhãn thanh tab một dòng. | `[x] PASS` |
| TC_UI_037 | UI | Positive | Giỏ thu nhỏ, đầu trang đổi màu theo nền và nút quét mã | Bật đặt hàng. Khung 384 × 785. | 1. Giỏ trống: mở trang chủ<br>2. Thêm 2 sản phẩm, mở trang chủ, danh mục, danh sách, giỏ<br>3. Cuộn trang chủ qua khỏi ảnh lớn<br>4. Bấm giỏ thu nhỏ<br>5. Mở ngoài Zalo và trong Zalo: tìm nút quét mã | Giỏ trống thì không có thanh; có hàng thì thanh nằm trọn trên các mục của thanh tab, số chiếc đúng, bấm vào mở giỏ (màn giỏ không hiện thanh). Đầu trang tối trên ảnh lớn, sáng khi cuộn qua. Nút quét mã chỉ có khi mở trong Zalo. | `[x] PASS` |
| TC_UI_038 | UI | Positive | Đặt hàng gọn trong một màn | Bật đặt hàng, giỏ có 1 sản phẩm, chưa lưu người nhận. | 1. Mở giỏ, tăng số lượng lên 2, bấm nút chính<br>2. Điền người nhận, lưu<br>3. Bấm Đặt hàng khi chưa tích đồng ý<br>4. Tích đồng ý, bấm Đặt hàng<br>5. Mở /checkout | Dòng hàng giữ nguyên bố cục khi số lượng từ 2. Nút chính lần đầu mở tấm điền thông tin; lưu xong nút ghi Đặt hàng kèm tổng tiền; chưa đồng ý thì không gửi; đặt xong không rời màn giỏ lần nào. /checkout mở cùng màn. | `[x] PASS` |
| TC_UI_047 | UI | Positive | Carousel tự chạy, dừng được, trang đứng đúng chỗ | Bật đặt hàng, giỏ có 1 sản phẩm. Khung 384 × 785, chuyển động bật; một máy bật giảm chuyển động. | 1. Cuộn tới từng carousel (banner, Sản phẩm bán chạy, Ưu đãi, Hỗ trợ, Gợi ý thêm trong giỏ), đợi sang trang<br>2. Bấm Tạm dừng, đợi lâu hơn một trang<br>3. Mở máy bật giảm chuyển động | Mỗi carousel tự sang trang; banner và Hỗ trợ một trang nằm giữa khung, hàng sản phẩm thấy 2–3 thẻ và thẻ đang xem sát lề trái; bấm Tạm dừng thì đứng yên; máy bật giảm chuyển động thì không tự chạy. | `[x] PASS` |
| TC_UI_048 | UI | Positive | Danh mục: vuốt hoặc chạm để đổi, sản phẩm hiện ngay bên dưới | Bật đặt hàng. Khung 384 × 785. | 1. Mở Danh mục<br>2. Vuốt sân khấu sang trái<br>3. Chạm ảnh nhỏ thứ tư<br>4. Chọn "Dụng cụ cầm tay"<br>5. Quay lại "Máy công cụ"<br>6. Danh mục có nhiều sản phẩm hơn số đang hiện: bấm "Xem cả n sản phẩm" | Vuốt hay chạm đều đổi cùng một danh mục ở sân khấu, hàng ảnh nhỏ và danh sách sản phẩm; đã hiện hết thì không mời xem tất cả; danh mục có hàng đứng trước; quay lại nhóm cũ vẫn ở danh mục vừa xem; Xem tất cả mở đúng danh mục. | `[x] PASS` |
| TC_UI_049 | UI | Positive | Thanh menu dưới có ở giỏ hàng và trang chi tiết | Bật đặt hàng, giỏ có 1 sản phẩm. Khung 384 × 785, 320 × 640 và 820 × 1180. | 1. Mở giỏ hàng, trang chi tiết: đo thanh menu và thanh mua<br>2. Cuộn hết trang<br>3. Từ trang chi tiết bấm tab Giỏ hàng, rồi tab Trang chủ | Thanh menu đủ 4 mục, hiện trọn; thanh Đặt hàng / Thêm vào giỏ nằm sát trên, không đè nhau; nội dung cuối trang không bị che; bấm tab chuyển đúng màn. | `[x] PASS` |
| TC_UI_050 | UI | Edge | Carousel không bị treo khi trình duyệt giành cú chạm | Khung 384 × 785, chuyển động bật, cảm ứng thật. | 1. Đặt ngón tay lên hàng "Sản phẩm bán chạy" rồi cuộn trang, đợi 7 giây<br>2. Vuốt ngang nửa chừng rồi cú chạm bị hủy, đợi 1 giây rồi 9 giây<br>3. Đẩy app xuống nền đúng lúc đang chuyển trang rồi mở lại | Sau mỗi lần, thẻ nằm đúng lề và carousel tự chạy tiếp, không đứng yên và không kẹt lệch. | `[x] PASS` |
| TC_UI_051 | UI | Positive | Bản đồ nhỏ của cửa hàng mở Google Maps đúng địa chỉ | Bật đặt hàng, giỏ có 1 sản phẩm. | 1. Tấm Thông tin nhận hàng, chọn Nhận tại cửa hàng, chạm bản đồ<br>2. Đặt đơn, mở chi tiết đơn, chạm bản đồ<br>3. Chọn Giao tận nơi | Có bản đồ nhỏ cho điểm nhận đang chọn; chạm thì mở Google Maps với địa chỉ đặt sẵn; không tới được Google thì vẫn có hình bản đồ, không hiện trang lỗi; giao tận nơi thì không có bản đồ. | `[x] PASS` |
| TC_UI_052 | UI | Positive | Giờ hỗ trợ: ngày tháng đúng, chạm từng ngày để xem giờ | Giờ máy giả: thứ Tư 23/12/2026 10:00 và thứ Bảy 26/12/2026 13:00 (giờ Việt Nam). | 1. Mở Hỗ trợ, đọc tờ lịch và bảy ngày tới<br>2. Chạm Chủ Nhật, chạm Thứ Bảy<br>3. Lặp lại vào chiều thứ Bảy | Tờ lịch đúng ngày hôm nay, có vạch giờ hiện tại; bảy ngày bắt đầu từ hôm nay; Chủ Nhật ghi Nghỉ kèm lúc mở lại, Thứ Bảy 08:00–12:00; ngoài giờ thì báo mở lại khi nào. | `[x] PASS` |
| TC_UI_053 | UI | Edge | Hai sản phẩm có đường dẫn chỉ khác ký tự cuối: chuyển qua lại không trắng màn | 293 trong 933 sản phẩm thật có đường dẫn chỉ khác ký tự cuối với sản phẩm khác (dạng …-250a và …-250b). | 1. Mở sản phẩm A<br>2. Ở "Sản phẩm liên quan" chạm sản phẩm B<br>3. Chạm lại A trong danh sách của B<br>4. Bấm Quay lại | Lần chuyển nào trang mới cũng hiện đủ tên, giá và nút mua; chỉ còn một trang trong khung. | `[x] PASS` |
| TC_UI_054 | UI | Negative | Mất mạng giữa chừng: màn đang xem giữ nguyên, có dải báo và nút Thử lại phản hồi | Đang ở danh sách sản phẩm đã tải xong. | 1. Tắt mạng<br>2. Bấm "Thử lại" khi vẫn chưa có mạng<br>3. Bật mạng lại | Sản phẩm vẫn còn trên màn; dải "Đang mất mạng" rộng hết màn, nằm sát trên các mục của thanh menu, chữ đọc rõ; bấm Thử lại thấy app đang thử rồi báo vẫn chưa có mạng; có mạng thì dải tự mất. | `[x] PASS` |
| TC_UI_055 | UI | Positive | Nhận báo giá số lượng lớn: chọn máy, nhập số lượng, quay lại đúng form và gửi đủ | Mở từ tab Hỗ trợ, chưa chọn sản phẩm nào. | 1. Điền họ tên, SĐT<br>2. Bấm "Chọn sản phẩm", chọn hai máy, bấm Tiếp tục<br>3. Nhập số lượng 25 và 40<br>4. Gửi yêu cầu | Quay lại đúng form Nhận báo giá, chữ đã điền còn nguyên; mỗi máy có ô số lượng; máy chủ nhận đúng số lượng từng máy; màn thành công nhắc lại máy và số lượng. | `[x] PASS` |
| TC_UI_056 | UI | Edge | Lướt trang không bị nhảy: trang ở yên chỗ khách vừa cuộn tới | Khách quen (có giỏ, đã xem). Điện thoại 384 × 785 và máy tính bảng 820 × 1180. | 1. Mở Trang chủ, Danh mục, danh sách sản phẩm, chi tiết, giỏ, Hỗ trợ<br>2. Cuộn xuống từng nấc 230px<br>3. Sau mỗi nấc đọc lại vị trí trang | Khối hiện dần, ảnh tải xong hay thẻ đổi trạng thái đều không đẩy trang đi chỗ khác. | `[x] PASS` |
| TC_UI_057 | UI | Negative | Màn báo lỗi và tấm lọc khi máy chủ hỏng: nút cao bình thường, không khối nào đè nhau | Máy chủ trả lỗi cho sản phẩm và danh mục. Điện thoại 384 × 785. | 1. Mở danh sách khi /products lỗi 500<br>2. Mở app khi máy chủ báo bảo trì<br>3. Mở tấm lọc khi /categories lỗi<br>4. Máy chủ chạy lại, bấm Thử lại | Nút Thử lại, Gọi hotline cao 44 đến 64px, nằm trọn trong màn; bảo trì báo ở cả giỏ hàng; các nhóm trong tấm lọc xếp nối nhau, không đè; bấm Thử lại thì danh sách hiện ra. | `[x] PASS` |
| TC_UI_058 | UI | Edge | Mở app khi mạng chậm: khung chờ đứng đúng chỗ nội dung, không xô màn, thanh menu đủ mục từ đầu | Khách từng mở app (đặt hàng đang bật). Mỗi lần gọi máy chủ trễ 700 ms trở lên. | 1. Mở "/" và /home<br>2. Ghi mọi lần bố cục bị xô từ lúc trống tới lúc đủ dữ liệu<br>3. Đếm mục của thanh menu ở khung đầu tiên | Tổng độ xô bố cục dưới 0,02; thanh menu có 4 mục ngay từ đầu, không đổi từ 3 sang 4. | `[x] PASS` |
| TC_UI_059 | UI | Edge | Cỡ chữ Android 100% đến 150%: khung nở theo chữ, giá thẳng hàng, bộ − số + trong giỏ đứng yên | WebView Android phóng chữ nhưng giữ nguyên khung px và đơn vị em (đo trên máy thật). | 1. Đặt cỡ chữ 100%, 115%, 130%, 150%<br>2. Trang chủ: so khối tên với hai dòng chữ, so hàng giá các thẻ<br>3. Giỏ: đổi số lượng 1, 2, 10, 99 và đo vị trí bộ − số + | App đo đúng hệ số phóng chữ; khối tên đủ chỗ cho hai dòng nên giá các thẻ thẳng hàng; ô số lượng không nhảy dòng khi tiền dài ra; không có gì tràn ngang. | `[x] PASS` |
| TC_UI_039 | UI | Edge | Số đếm 1 / 99 / 99+: không xô biểu tượng, không đè chữ | Giỏ lần lượt có 1, 9, 99, 100 và 9.999 chiếc; cỡ chữ máy 100% và 150%. | 1. Đặt số lượng trong giỏ<br>2. Đọc huy hiệu ở thanh tab<br>3. So vị trí biểu tượng và nhãn giữa các mức | 1, 9, 99 hiện đúng số; từ 100 hiện 99+; số đúng nằm trong nhãn đọc màn hình; biểu tượng và nhãn không xê dịch; huy hiệu không chạm biểu tượng tab bên cạnh. | `[x] PASS` |
| TC_UI_040 | UI | Edge | Dữ liệu dài hết mức không vỡ giao diện: điện thoại Galaxy S25 Ultra trong Zalo (384 × 785, cỡ chữ 115%) | Họ tên 60, số nhà 200, ghi chú 500 ký tự liền không dấu cách; 4 dòng hàng × 9.999 chiếc (tổng hàng chục tỷ). | 1. Trang chủ, giỏ<br>2. Hai tấm nhập liệu<br>3. Đặt hàng, màn thành công, chi tiết đơn, danh sách đơn<br>4. Yêu cầu tư vấn, chi tiết có giá sỉ, so sánh, hỗ trợ, tấm lọc, tấm mã giảm giá<br>5. Dò lỗi bố cục từng màn | Không trang nào tràn ngang; không chữ nào ra khỏi màn, tràn nút, bị cắt cụt hay đè nhau. | `[x] PASS` |
| TC_UI_041 | UI | Edge | Dữ liệu dài hết mức không vỡ giao diện: điện thoại nhỏ, chữ lớn (320 × 568, cỡ chữ 150%) | Họ tên 60, số nhà 200, ghi chú 500 ký tự liền không dấu cách; 4 dòng hàng × 9.999 chiếc (tổng hàng chục tỷ). | 1. Trang chủ, giỏ<br>2. Hai tấm nhập liệu<br>3. Đặt hàng, màn thành công, chi tiết đơn, danh sách đơn<br>4. Yêu cầu tư vấn, chi tiết có giá sỉ, so sánh, hỗ trợ, tấm lọc, tấm mã giảm giá<br>5. Dò lỗi bố cục từng màn | Không trang nào tràn ngang; không chữ nào ra khỏi màn, tràn nút, bị cắt cụt hay đè nhau. | `[x] PASS` |
| TC_UI_042 | UI | Edge | Dữ liệu dài hết mức không vỡ giao diện: cỡ chữ lớn nhất của Android (384 × 785, 200%) | Họ tên 60, số nhà 200, ghi chú 500 ký tự liền không dấu cách; 4 dòng hàng × 9.999 chiếc (tổng hàng chục tỷ). | 1. Trang chủ, giỏ<br>2. Hai tấm nhập liệu<br>3. Đặt hàng, màn thành công, chi tiết đơn, danh sách đơn<br>4. Yêu cầu tư vấn, chi tiết có giá sỉ, so sánh, hỗ trợ, tấm lọc, tấm mã giảm giá<br>5. Dò lỗi bố cục từng màn | Không trang nào tràn ngang; không chữ nào ra khỏi màn, tràn nút, bị cắt cụt hay đè nhau. | `[x] PASS` |
| TC_UI_043 | UI | Edge | Dữ liệu dài hết mức không vỡ giao diện: máy tính bảng (820 × 1180, cỡ chữ 130%) | Họ tên 60, số nhà 200, ghi chú 500 ký tự liền không dấu cách; 4 dòng hàng × 9.999 chiếc (tổng hàng chục tỷ). | 1. Trang chủ, giỏ<br>2. Hai tấm nhập liệu<br>3. Đặt hàng, màn thành công, chi tiết đơn, danh sách đơn<br>4. Yêu cầu tư vấn, chi tiết có giá sỉ, so sánh, hỗ trợ, tấm lọc, tấm mã giảm giá<br>5. Dò lỗi bố cục từng màn | Không trang nào tràn ngang; không chữ nào ra khỏi màn, tràn nút, bị cắt cụt hay đè nhau. | `[x] PASS` |
| TC_UI_044 | UI | Edge | Dữ liệu dài hết mức không vỡ giao diện: phông chữ máy rộng hơn bình thường (DejaVu Sans, 384 × 785, 115%) | Họ tên 60, số nhà 200, ghi chú 500 ký tự liền không dấu cách; 4 dòng hàng × 9.999 chiếc (tổng hàng chục tỷ). | 1. Trang chủ, giỏ<br>2. Hai tấm nhập liệu<br>3. Đặt hàng, màn thành công, chi tiết đơn, danh sách đơn<br>4. Yêu cầu tư vấn, chi tiết có giá sỉ, so sánh, hỗ trợ, tấm lọc, tấm mã giảm giá<br>5. Dò lỗi bố cục từng màn | Không trang nào tràn ngang; không chữ nào ra khỏi màn, tràn nút, bị cắt cụt hay đè nhau. | `[x] PASS` |
| TC_UI_045 | UI | Positive | Thao tác mượt: đổi tab, mở chi tiết, quay lại, thêm giỏ, mở tấm | Bản build thật, CPU chậm 4 lần. | 1. Đi qua 4 tab<br>2. Mở chi tiết, quay lại<br>3. Thêm vào giỏ, mở giỏ, mở và đóng tấm nhận hàng<br>4. Đo khung hình trong 0,9 giây sau mỗi thao tác | Khung hình trung vị ≤ 20ms ở mọi thao tác; không tác vụ nào quá 250ms; bố cục không nhảy (CLS < 0,1). | `[ ] FAIL` |
| TC_UI_046 | UI | Positive | Banner trang chủ: vuốt ngang đổi máy, vuốt dọc vẫn cuộn trang, chạm nút vẫn mở máy | Trang chủ có nhiều máy trên banner. | 1. Vuốt trái 120px<br>2. Vuốt nhẹ 20px<br>3. Vuốt phải 120px<br>4. Chạm nút mũi tên | Vuốt đủ xa thì đổi đúng một trang; vuốt nhẹ thì trở lại chỗ cũ; vuốt không bị tính là bấm nút. | `[x] PASS` |
| TC_UI_060 | UI | Negative | Riêng API trang chủ hỏng: các màn khác và hotline vẫn dùng được | GET /home trả 500, mọi API khác bình thường. | 1. Mở /home<br>2. Mở /products<br>3. Mở /contact | Trang chủ báo lỗi kèm nút Thử lại, thanh menu còn nguyên; danh sách sản phẩm và số hotline vẫn hiện. | `[x] PASS` |
| TC_UI_061 | UI | Edge | Cuối mọi trang không bị thanh đáy che | Giỏ có hàng nên giỏ thu nhỏ hiện. Chữ hệ thống 115% và 130%. | 1. Mở từng màn, cuộn hết trang<br>2. So đáy dòng cuối với mép trên của thanh đáy cao nhất | Dòng cuối của trang nằm trọn phía trên thanh menu, giỏ thu nhỏ, thanh mua. | `[x] PASS` |
| TC_UI_062 | UI | Positive | Xem một sản phẩm rồi quay lại: danh sách đứng đúng chỗ cũ | Danh sách sản phẩm đã cuộn xuống. | 1. Cuộn danh sách<br>2. Chạm một thẻ<br>3. Bấm quay lại<br>4. So vị trí thẻ vừa chạm | Thẻ vừa chạm nằm đúng chỗ cũ (lệch không quá 2px). | `[x] PASS` |
| TC_UI_063 | UI | Negative | Tải hỏng phần mã của một màn: không trắng màn, có nút Thử lại | Tệp mã của màn So sánh bị ngắt giữa chừng. | 1. Mở /compare khi tệp mã không tải được | Màn hiện lời báo và nút Thử lại, không trống trơn. | `[x] PASS` |
| TC_UI_064 | UI | Positive | Banner trang chủ không lặp câu, tên danh mục không bị ảnh che | Chữ hệ thống 130%, máy 320px. | 1. Đọc câu mở đầu của mọi trang banner<br>2. Lật từng danh mục, so chữ với khung ảnh trắng<br>3. Đổi nhóm hàng, so chiều cao sân khấu | Các câu khác nhau; chữ không nằm dưới khung ảnh; sân khấu cao bằng nhau ở ba nhóm. | `[x] PASS` |
| TC_UI_065 | UI | Positive | Đầu trang cân trên dưới, thẳng hàng viên nút Zalo | iPhone 390px, máy bảng 820px. | 1. Mở trang chủ, danh mục, chi tiết, giỏ<br>2. Đo khoảng trên và dưới logo | Tâm logo ở 20px (tâm viên nút Zalo); biểu tượng bên trái và logo cách mép trên, mép dưới bằng nhau, từ 8px trở lên. | `[x] PASS` |
| TC_UI_066 | UI | Edge | Kéo để tải lại: chỉ khi kéo dọc, không đè logo và banner | Trang chủ ở đỉnh trang, ngón tay thật. | 1. Vuốt ngang banner lệch xuống 70px<br>2. Kéo dọc 200px rồi thả<br>3. Kéo dọc rồi hệ thống hủy cú chạm | Vuốt ngang không hiện huy hiệu; kéo dọc mở dải riêng phía trên đầu trang, đẩy đầu trang và banner xuống; thả hay hủy thì dải thu về 0. | `[x] PASS` |
| TC_UI_067 | UI | Positive | Mọi banner trang chủ có đủ hai thông số, kể cả banner đầu lúc vừa hiện | Máy chủ trả lời chậm 350 ms. | 1. Mở app, bắt khung hình đầu tiên có banner<br>2. Xem lần lượt mọi banner | Banner đầu có hai thông số ngay khi hiện; mọi banner có hai thông số, cùng vị trí. | `[x] PASS` |
| TC_UI_068 | UI | Edge | Ảnh ở trang chi tiết đứng yên từ khung chờ tới khi tải xong, mọi máy cùng cỡ | Bấm thẻ ở trang chủ; điện thoại và máy bảng. | 1. Bấm một thẻ, đo ảnh ở khung chờ và ảnh thật<br>2. Mở lần lượt 12 máy, đo cạnh dài của máy trong khung | Khung ảnh không đổi vị trí và kích thước; cạnh dài các máy bằng nhau, không vượt 90% bề ngang. | `[x] PASS` |
| TC_UI_069 | UI | Positive | Sản phẩm đã xem: đúng tên mục, thẻ nào cũng có giá, ảnh đủ nét | Đã xem bàn cắt gạch (chờ báo giá), bộ cờ lê, máy mài. Màn 3x như iPhone. | 1. Xem ba sản phẩm<br>2. Về trang chủ, đọc hàng Sản phẩm đã xem<br>3. So cỡ ảnh gốc với cỡ hiển thị | Tiêu đề trùng với màn Sản phẩm đã xem; sản phẩm chưa có giá ghi “Liên hệ báo giá”; ảnh gốc không nhỏ hơn cỡ hiển thị trên màn 3x. | `[x] PASS` |
| TC_UI_070 | UI | Negative | Xem chính sách dữ liệu khi đặt hàng: đọc được ngay trong app | Giỏ có hàng. | 1. Ở giỏ, bấm “Xem chính sách dữ liệu”<br>2. Đọc, bấm “Đã hiểu” | Tấm giải thích mở trong app, không mở trang ngoài; đóng lại thì vẫn ở giỏ, ô đồng ý không tự tích. | `[x] PASS` |
| TC_UI_071 | UI | Edge | Máy bảng: giỏ 768px một hàng, xoay máy không lặp thẻ, 1366px thẳng lề | iPad Mini dọc 768, máy bảng 820 xoay sang 1180, iPad Pro ngang 1366, máy gập 720×540. | 1. Giỏ ở 768px: so hàng của tiền và bộ − số +<br>2. Trang chủ ở 820px rồi xoay ngang<br>3. Chi tiết ở 1366px: so lề thanh mua và nội dung<br>4. Trang chủ 720×540: vị trí nút của banner | Tiền và bộ số lượng cùng hàng; không thẻ nào hiện hai lần cùng màn; lề lệch không quá 1px; nút banner nằm trên thanh menu. | `[x] PASS` |
| TC_UI_072 | UI | Edge | iPhone mở bàn phím trong tấm trượt: đầu tấm và nút đáy vẫn nằm trong vùng nhìn | iPhone không co trang khi mở bàn phím mà đẩy khung nhìn xuống (giả lập visualViewport: cao 420px, lệch 180px). | 1. Mở tấm Thông tin nhận hàng<br>2. Bàn phím mở, khung nhìn lệch 180px<br>3. Bàn phím đóng | Nút đóng nằm dưới mép trên và nút Lưu nằm trên mép dưới của vùng nhìn; đóng bàn phím thì tấm về như cũ. Máy bảng cũng vậy. | `[x] PASS` |
| TC_UI_073 | UI | Edge | Ảnh lớn: chụm thu nhỏ rồi nhấc lệch tay, xoay máy lúc đang phóng to, ảnh không kẹt lệch | Màn ảnh lớn của máy mài, hai ngón tay thật. | 1. Chụm hai ngón, nhấc một ngón, kéo ngón còn lại 60px rồi nhấc<br>2. Phóng 200%, kéo sát mép, xoay ngang máy bảng | Sau khi chụm, ảnh về giữa; sau khi xoay, ảnh phóng to không hở mép. | `[x] PASS` |
| TC_UI_074 | UI | Edge | Danh mục: xoay máy bảng thì lưới vẫn đầy hai hàng, không gọi lại máy chủ | Danh mục có 12 sản phẩm. | 1. Mở Danh mục ở 820×1180<br>2. Xoay sang 1180×820 rồi thu về 390 | 6 thẻ trên 3 cột, 8 thẻ trên 4 cột, 4 thẻ trên 2 cột; không có lượt gọi danh sách sản phẩm nào thêm. | `[x] PASS` |
| TC_UI_075 | UI | Positive | Hiệu ứng thêm vào giỏ: máy nhấc lên từ đúng ảnh, bay cong rồi rơi vào giỏ, số trên giỏ đổi lúc chạm | Điện thoại 384px, máy bảng 1180px. | 1. Bấm + trên thẻ, rồi “Thêm vào giỏ” ở chi tiết<br>2. Theo dõi từng khung hình<br>3. Bấm + bốn lần liền<br>4. Bật Giảm chuyển động, bấm + | Xuất phát từ tâm ảnh máy; đi lên rồi rơi xuống, không giật ngược; kết thúc tại biểu tượng giỏ; số cũ giữ tới lúc chạm; xong không còn ảnh thừa; giảm chuyển động thì không bay. | `[x] PASS` |
| TC_UI_076 | UI | Edge | Bàn phím mở không làm ảnh co lại; máy có sẵn và máy đặt trước cùng cỡ ảnh trên máy bảng ngang | Trong Zalo Android (bàn phím thu trang lại 300px); máy bảng ngang 1180 × 820. | 1. Chọn ô số lượng ở chi tiết, mở bàn phím<br>2. So chiều cao ảnh<br>3. Trên máy bảng so ảnh hai máy | Chiều cao ảnh giữ nguyên. | `[x] PASS` |
| TC_UI_077 | UI | Edge | Thẻ chờ cao bằng thẻ thật, kể cả dòng số lượng còn | Máy chủ mẫu trễ 350 ms; 384px và 820px. | 1. Mở danh sách, đo thẻ chờ đầu tiên<br>2. Đợi dữ liệu, đo thẻ thật không có giá gạch | Lệch không quá 6px, dữ liệu về không đẩy hàng dưới xuống. | `[x] PASS` |

<details><summary>Bằng chứng / số đo của lớp này</summary>

- **TC_UI_001** (PASS): 320×568, 360×740, 390×844, 430×932 × 12 màn: không tràn ngang, không lỗi JS
- **TC_UI_002** (PASS): 768×1024, 1024×768, 844×390 × 12 màn: không tràn ngang, không lỗi JS
- **TC_UI_003** (PASS): 4 màn, mọi nút chính nằm trọn trong 320px
- **TC_UI_004** (PASS): nút đầu trang y=56, đáy thanh tab 810/844, đáy nút giỏ 741
- **TC_UI_005** (PASS): 320px: 110–210; 360px: 130–230; 390px: 145–245
- **TC_UI_006** (PASS): ô ghi chú y=286–314/420, nút gửi y=356–408/420, đều bấm được
- **TC_UI_007** (PASS): khung chờ hiện rồi được thay bằng dữ liệu ở /products 329ms, /products/dev-preview-dczc02-26 340ms, /home 358ms
- **TC_UI_008** (PASS): 3 lần bấm liên tiếp → 1 khóa chống trùng, 1 đơn trong lịch sử
- **TC_UI_009** (PASS): 1 dòng, số lượng 1, huy hiệu 1
- **TC_UI_010** (PASS): 2 lần gửi → 1 yêu cầu, mã 00000001
- **TC_UI_011** (PASS): cuộn 1011px → quay lại còn 1011px; quay lại tiếp vẫn trong app
- **TC_UI_012** (PASS): độ sáng nền 1.00, ô nhập 1.00, chữ 0.11
- **TC_UI_013** (PASS): banner đứng ở trang 1 sau 7 giây
- **TC_UI_014** (PASS): 20 thẻ dữ liệu thật, tên dài nhất 57 ký tự, tối đa 3 dòng
- **TC_UI_015** (PASS): 20 khung thay thế, 0 ảnh vỡ
- **TC_UI_016** (PASS): 10 màn, 0 lỗi serious/critical
- **TC_UI_017** (PASS): 6 màn: mọi vùng chạm ≥ 24×24; nút chính cao 52px
- **TC_UI_018** (PASS): role=dialog, focus trong menu, Esc đóng và trả focus
- **TC_UI_019** (PASS): 404 trang và 404 sản phẩm đều có thông báo + lối về
- **TC_UI_020** (PASS): 6 màn trống đều có biểu tượng + nút hành động
- **TC_UI_021** (PASS): 390px=2, 768px=3, 1024px=4
- **TC_UI_022** (PASS): 230 khung trong 4s, trung vị 16.7ms, p95 16.7ms, tác vụ dài nhất 105ms (CPU chậm 4×)
- **TC_UI_023** (BLOCKED): Cần máy thật có Zalo. Phòng thử chỉ giả lập được (TC_UI_004, 005, 006, 011 đã đạt).
- **TC_UI_024** (PASS): 412px đạt, 360px đạt: bấm Áp dụng được, danh sách sắp theo tên
- **TC_UI_025** (PASS): Thẻ và trang chi tiết: tự báo tại nút, không thông báo. Giỏ: 618–683px trên thanh "Đặt hàng" (693px); nút Hoàn tác bấm được
- **TC_UI_026** (PASS): 412px và 360px: 4 tab, không còn nút nổi; Chat Zalo, hotline, gửi yêu cầu và hướng dẫn hoạt động. 20:00: "Ngoài giờ, mở lại 08:00 Thứ Năm", nút chính "Gửi yêu cầu"
- **TC_UI_027** (PASS): 412px và 360px: thanh gửi yêu cầu hiện và bấm được ngay màn đầu (kể cả sản phẩm đặt trước); nút gọi có số, nút chat mở zalo.me; thông báo so sánh tự tắt; /orders đủ lối thoát. Bản bật đặt hàng: thanh mua hiện ngay màn đầu
- **TC_UI_028** (PASS): Lớp phủ che đầu trang (tấm lọc, tấm chọn tỉnh); 57 luật :hover đều trong @media (hover: hover); khối bán chạy 16–223px; thanh "Đặt hàng" tràn mép, sát đáy màn (-1px); hai nút cuối đơn cách 12px; 360px không tràn, 4 tab chi tiết vừa màn
- **TC_UI_029** (PASS): Khung di động ở cả ba cỡ; 800px lề 32; 1280px lề 32; tấm lọc 560px, tìm kiếm 2 cột, thẻ tóm tắt cuộn cùng trang; 600px lề 16.
- **TC_UI_030** (PASS): Chi tiết hai cột, So sánh theo cột, danh sách chọn hai cột ở 712/800/920/1280px; ảnh lớn và tiến trình đơn đúng ở 800px.
- **TC_UI_031** (PASS): 75 lượt ô nhập đều từ 16px; giỏ hàng máy tính bảng không đè nhau ở 820, 1180 và 1280px.
- **TC_UI_032** (PASS): 13 màn × 2 cỡ máy đều có logo
- **TC_UI_033** (PASS): 60 lượt đo không vỡ
- **TC_UI_034** (PASS): 126 lượt đo, vùng viên nút luôn trống
- **TC_UI_035** (PASS): 71 ảnh hiện đủ, không tệp nào 404
- **TC_UI_036** (PASS): 10 màn ở cỡ chữ 115%: đầu trang thẳng hàng, không cắt chữ, biểu tượng đúng tâm
- **TC_UI_037** (PASS): giỏ trống không có thanh; 3 màn thanh nằm trên thanh tab, mở đúng giỏ; đầu trang tối → sáng khi cuộn; nút quét mã chỉ có trong Zalo
- **TC_UI_038** (PASS): một màn, 1 tấm điền thông tin; nút chính: "Đặt hàng 2.580.000 ₫"; chưa đồng ý thì không gửi
- **TC_UI_047** (PASS): 5 carousel tự sang trang, đứng đúng chỗ, dừng được; hàng sản phẩm thấy 2–3 thẻ; giảm chuyển động: đứng yên
- **TC_UI_048** (PASS): vuốt: Máy khoan & vặn vít → Dụng cụ bê tông & xây nề; chạm: Máy cưa & cắt; nhớ danh mục của từng nhóm; "Xem cả 11 sản phẩm" mở đúng danh sách
- **TC_UI_049** (PASS): 384, 320, 820px: 4 mục, thanh mua nằm sát trên thanh menu, cuối trang không bị che
- **TC_UI_050** (PASS): cuộn dọc, cú chạm bị hủy và app chạy nền: thẻ về đúng lề, tự chạy tiếp
- **TC_UI_051** (PASS): mở Google Maps: "Chợ Bến Thành, Thành phố Hồ Chí Minh"; không có mạng Google thì còn hình vẽ
- **TC_UI_052** (PASS): Thứ Tư 23 Tháng 12: 08:00–17:30; Chủ Nhật nghỉ; chiều thứ Bảy: Mở lại 08:00 Thứ Hai
- **TC_UI_053** (PASS): A → B → A → B: màn nào cũng đủ tên, giá, nút mua
- **TC_UI_054** (PASS): 20 sản phẩm giữ nguyên; dải báo tương phản 16.9:1, tự mất khi có mạng
- **TC_UI_055** (PASS): 2 máy, 25 và 40 chiếc: gửi đúng, form giữ nguyên, màn thành công nhắc lại
- **TC_UI_056** (PASS): 55 nấc cuộn trên 6 màn × 2 cỡ máy: không nấc nào bị trôi
- **TC_UI_057** (PASS): 4 nhóm lọc không đè nhau; nút lỗi cao 44–64px; bảo trì báo ở trang chủ và giỏ
- **TC_UI_058** (PASS): độ xô bố cục: 384px / 0, 384px /home 0, 820px /home 0; thanh menu 4 mục từ khung đầu
- **TC_UI_059** (PASS): 100%, 115%, 130%, 150%: giá thẳng hàng, bộ − số + đứng yên từ 1 tới 99 chiếc
- **TC_UI_039** (PASS): 100%: 1, 9, 99, 99+, 99+; 150%: 1, 9, 99, 99+, 99+; biểu tượng và nhãn đứng yên
- **TC_UI_040** (PASS): 14 màn: 0 lỗi bố cục
- **TC_UI_041** (PASS): 14 màn: 0 lỗi bố cục
- **TC_UI_042** (PASS): 14 màn: 0 lỗi bố cục
- **TC_UI_043** (PASS): 14 màn: 0 lỗi bố cục
- **TC_UI_044** (PASS): 14 màn: 0 lỗi bố cục
- **TC_UI_045** (FAIL): quay lại: tác vụ dài 316ms
- **TC_UI_046** (PASS): vuốt trái/phải đổi đúng một trang, vuốt nhẹ giữ nguyên, nút vẫn mở trang chi tiết
- **TC_UI_060** (PASS): danh sách, hotline và thanh menu dùng được khi /home trả 500
- **TC_UI_061** (PASS): 10 màn ở 2 cỡ máy: dòng cuối nằm trên thanh đáy
- **TC_UI_062** (PASS): /products lệch 0px, /home lệch 0px
- **TC_UI_063** (PASS): Chưa mở được trang này Vui lòng thử lại. Thử lại Trang chủ Danh mục Giỏ hàng Hỗ trợ
- **TC_UI_064** (PASS): 4 câu khác nhau; sân khấu 256px ở cả ba nhóm
- **TC_UI_065** (PASS): trên/dưới logo: 10/10px
- **TC_UI_066** (PASS): vuốt ngang 0px, kéo dọc 72px, thu về 0
- **TC_UI_067** (PASS): 4 banner, mỗi banner 2 thông số
- **TC_UI_068** (PASS): 390px: 12 máy cạnh dài 270px; 820px: 12 máy cạnh dài 322px
- **TC_UI_069** (PASS): giá: 1.590.000 ₫ \| 290.000 ₫ \| Liên hệ báo giá
- **TC_UI_070** (PASS): tấm trong app, không địa chỉ ngoài
- **TC_UI_071** (PASS): 768: lệch 0px; 1366: lề 43px; 720×540: banner tới 387px
- **TC_UI_072** (PASS): 390px: 248–588 trong 180–600; 820px: 238–962 trong 180–1020
- **TC_UI_073** (PASS): chụm xong về giữa; xoay từ lệch 410px, hở 0px
- **TC_UI_074** (PASS): thẻ/cột khi 820, 1180, 390: 6/3, 8/4, 4/2
- **TC_UI_075** (PASS): 384px thẻ 36 khung, 384px chi tiết 39 khung, 1180px thẻ 39 khung, 1180px chi tiết 39 khung; bấm 4 lần đủ 4
- **TC_UI_076** (PASS): điện thoại 285px, máy bảng 460px
- **TC_UI_077** (PASS): 384px: chờ 339px, thật 358/358/339/339/358/358; dòng chờ 139px, thật 139/139/139/101/138; 820px: chờ 424px, thật 444/444/444/444/444/444; dòng chờ 139px, thật 139/139/118/118/139

</details>

### 2. Business Logic & Workflow

| Test ID | Tầng hệ thống | Phân loại | Tên kịch bản | Điều kiện & Dữ liệu mẫu | Các bước thực hiện | Kết quả mong đợi | Trạng thái |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| TC_BL_024 | Logic | Edge | Mọi ô nhập đều có giới hạn độ dài, dán 5.000 ký tự không vượt được | Chuỗi 5.000 ký tự liền không dấu cách. | 1. Dán vào từng ô: họ tên, SĐT, địa chỉ, ghi chú, mã giảm giá, mã đơn, SĐT tra cứu, tìm kiếm, tìm tỉnh, chọn sản phẩm, yêu cầu tư vấn<br>2. Đọc độ dài còn lại | Họ tên 60, SĐT 20, số nhà 200, ghi chú 500, mã giảm giá 20, mã đơn 32, tìm kiếm 80; gần đầy thì hiện bộ đếm ký tự. | `[x] PASS` |
| TC_BL_025 | Logic | Negative | Ô chuyên dụng chỉ nhận đúng loại ký tự (họ tên, SĐT, số lượng, mã giảm giá, mã đơn) | Chuỗi lẫn chữ, ký hiệu, chữ số toàn chiều rộng. | 1. Dán "Trần-Lê @Ánh* 2 🔧" vào họ tên ở form đặt hàng và form tư vấn; dán "0901abc<b>234 567" và số toàn chiều rộng vào SĐT<br>2. Gõ -5, 1e3, 0 vào số lượng; dán 99999; gõ từng phím 99999<br>3. Dán "hoanam5';--<x>" vào mã giảm giá, "pv-000123<x>" vào mã đơn | Ký tự lạ bị loại ngay khi gõ; họ tên chỉ còn chữ, số, dấu cách; số lượng luôn là số nguyên từ 1 đến 9.999, quá mức thì giữ số hợp lệ đang có và báo Tối đa 9.999. | `[x] PASS` |
| TC_BL_029 | Logic | Edge | Đang dùng mã miễn phí ship rồi đổi sang nhận tại cửa hàng: vẫn đặt được đơn | Giỏ đủ điều kiện mã FREESHIP. | 1. Dùng mã FREESHIP<br>2. Chọn nhận tại cửa hàng<br>3. Đặt hàng | Đơn đặt thành công, không bị mã chặn lại. | `[x] PASS` |
| TC_BL_030 | Logic | Edge | Chạm đúp nút + trên thẻ chỉ thêm một chiếc và không mở trang khác | Giỏ trống. | 1. Chạm hai lần liền nhau (80 ms) vào nút + của một thẻ | Giỏ có đúng 1 chiếc, vẫn ở màn danh sách. | `[x] PASS` |
| TC_BL_031 | Logic | Negative | Cấu hình cửa hàng tạm hỏng: giỏ hàng và thanh menu vẫn còn | Khách từng mở app, giỏ có 1 sản phẩm; GET /config trả 500. | 1. Thêm hàng<br>2. /config hỏng<br>3. Mở lại /cart | Dòng hàng vẫn hiện, thanh menu vẫn có mục Giỏ hàng. | `[x] PASS` |
| TC_BL_032 | Logic | Edge | Tra cứu đơn khi gõ mã không có gạch nối, chữ thường | Đã có một đơn. | 1. Đặt một đơn<br>2. Ở Đơn hàng của tôi, gõ mã viết liền chữ thường và số điện thoại | Mở đúng đơn. | `[x] PASS` |
| TC_BL_033 | Logic | Edge | Gõ số lượng quá mức ở trang chi tiết: giữ số đang có, trang không trôi | Trong Zalo, bàn phím đang mở (vùng nhìn thấp đi 300px). | 1. Gõ 5555 rồi thêm một số 5<br>2. Bấm xóa lùi<br>3. So vị trí cuộn sau mỗi phím | Ô giữ 5555 kèm câu “Tối đa 9.999 mỗi sản phẩm”; xóa lùi còn 555; trang đứng yên. | `[x] PASS` |
| TC_BL_034 | Logic | Negative | Tắt app khi đơn chưa rõ kết quả: mở lại đặt đúng đơn đó thì không thành hai đơn | Máy chủ đã tạo đơn nhưng câu trả lời bị rớt. | 1. Đặt hàng, rớt mạng lúc nhận trả lời<br>2. Tải lại app, điền lại y như cũ, đặt lại<br>3. Đọc bộ nhớ máy | Cùng Idempotency-Key và cùng nội dung; máy chủ chỉ có 1 đơn; bộ nhớ không giữ số điện thoại, đặt xong thì xóa dấu vết. | `[x] PASS` |
| TC_BL_035 | Logic | Edge | Đơn đặt bằng số khác số đã lưu: hỏi số, không báo lỗi, không tốn thêm lượt tra sai | Máy lưu số A, lịch sử có hai đơn đang xử lý: PV-000111 đặt bằng số B, PV-000222 đặt bằng số A. | 1. Mở danh sách đơn<br>2. Mở PV-000111<br>3. Đếm số lần gọi tra cứu | Đơn PV-000222 vẫn được cập nhật; PV-000111 hiện ô nhập số trống, không câu báo lỗi; số sai chỉ thử một lần. | `[x] PASS` |
| TC_BL_036 | Logic | Edge | Thêm vào giỏ vượt 9.999: nói rõ còn thêm được bao nhiêu, không cắt lặng lẽ | Giỏ đang có 5.555 chiếc. | 1. Ở trang chi tiết chọn 5.555, thêm vào giỏ<br>2. Bấm thêm lần nữa | Giỏ vẫn 5.555; thông báo ghi thêm được tối đa 4.444 chiếc nữa; nút không ghi “Đã thêm”. | `[x] PASS` |
| TC_BL_037 | Logic | Edge | Để giỏ mở qua đêm: ngày nhận cũ tự đổi và app nói ra, đặt hàng được ngay | Giỏ đã điền đủ, ngày nhận là ngày mai. | 1. Chỉnh đồng hồ sang hai ngày sau<br>2. Mở lại app<br>3. Đặt hàng | Ngày nhận đổi sang ngày hợp lệ kèm thông báo; đơn đặt được ở lần bấm đầu. | `[x] PASS` |
| TC_BL_038 | Logic | Negative | Bản thử trong Zalo không điền tên, số mẫu; không mời quan tâm OA khi chưa khai báo | App chạy dữ liệu mẫu trong Zalo, rồi trên trình duyệt. | 1. Trong Zalo: mở tấm người nhận, đặt xong đọc màn thành công<br>2. Trên trình duyệt: mở tấm, bấm Điền nhanh | Trong Zalo hai ô không có “Nguyễn Văn An / 0901234567” và không có thẻ quan tâm; trên trình duyệt chỉ điền khi bấm và ghi rõ là thông tin mẫu. | `[x] PASS` |
| TC_BL_039 | Logic | Negative | Gửi yêu cầu bị rớt mạng, thoát ra rồi vào gửi lại: vẫn là một yêu cầu | Form tư vấn từ trang chi tiết. | 1. Điền form, gửi, rớt mạng<br>2. Bấm Back rồi vào lại form<br>3. Gửi lại | Hai lần gửi dùng cùng một Idempotency-Key. | `[x] PASS` |
| TC_BL_040 | Logic | Positive | Hiện số lượng còn và giá ở mọi nơi có sản phẩm; hết hàng thì là đặt trước | DCPR16351 còn 7 chiếc, DCMY125 hết hàng; cả bản đã bật và chưa bật đặt hàng. | 1. Xem danh sách, tìm kiếm, chi tiết<br>2. So nhãn của máy còn hàng và máy hết hàng | Máy còn hàng ghi “Còn … chiếc”; máy hết hàng ghi “Đặt trước”, không ghi số; chỗ nào cũng có giá hoặc “Liên hệ báo giá”. | `[x] PASS` |
| TC_BL_041 | Logic | Negative | Không đặt được quá số còn trong kho, kho bớt hàng thì giỏ báo ngay tại dòng | DCPR16351 còn 7 chiếc. | 1. Ở chi tiết gõ 9<br>2. Thêm 7 rồi thêm nữa<br>3. Ở thẻ bấm +<br>4. Giả lập giỏ có 9 chiếc rồi mở giỏ, bấm Đặt hàng, bấm “Lấy 7 chiếc” | Luôn nói kho còn bao nhiêu; giỏ không vượt 7; dòng vượt không tự đổi số mà có nút lấy số còn lại. | `[x] PASS` |
| TC_BL_042 | Logic | Edge | Dòng máy nhiều mã: đúng mã đang mở, đổi mã giữ số lượng, mã chưa tra được không mượn giá của máy khác | Máy chủ xếp mã khác lên đầu danh sách phiên bản, không ghi giá và tình trạng của từng mã (đúng như máy chủ thật). | 1. Mở máy A, chọn 6 chiếc, đổi sang mã B, thêm vào giỏ<br>2. Quay về A khi lượt hỏi các mã cùng dòng bị treo, chọn mã B | A mở ra chọn đúng A; sang B thì tên, giá, tồn là của B và vẫn 6 chiếc; máy chủ treo thì trang vẫn mở trong 3 giây, B ghi “Liên hệ báo giá”. | `[x] PASS` |
| TC_BL_001 | Logic | Positive | Đặt hàng nhận tại cửa hàng (luồng chính) | Sản phẩm còn hàng DCPL2045 giá 1.290.000 ₫. | 1. Thêm vào giỏ<br>2. Điền người nhận, chọn Nhận tại cửa hàng<br>3. Kiểm tra đơn, đồng ý, Đặt hàng<br>4. Mở Đơn hàng của tôi | Màn thành công có mã đơn PV-…; đơn nằm ở tab Đang xử lý; giỏ được dọn; không tính phí giao. | `[x] PASS` |
| TC_BL_002 | Logic | Positive | Đặt hàng giao tận nơi với địa chỉ tỉnh/phường | Tiền hàng 1.290.000 ₫ (dưới mức miễn phí giao 2.000.000 ₫). | 1. Thêm vào giỏ<br>2. Chọn Giao tận nơi, chọn tỉnh, phường, nhập số nhà<br>3. Đặt hàng | Đơn tạo thành công; phí giao 30.000 ₫; tổng = tiền hàng + phí; địa chỉ lưu đủ số nhà, phường, tỉnh. | `[x] PASS` |
| TC_BL_003 | Logic | Negative | Hàng tạm hết không vào giỏ, chuyển sang đăng ký đặt trước | Sản phẩm DCMY125 đang ở trạng thái đặt trước. | 1. Mở chi tiết sản phẩm<br>2. Tìm nút Thêm vào giỏ/Mua ngay<br>3. Bấm nút đặt trước | Không có nút mua; nút Đăng ký đặt trước mở form yêu cầu; giỏ không đổi. | `[x] PASS` |
| TC_BL_004 | Logic | Edge | Biên số lượng: 0, âm, thập phân, 9.999, 10.000 | Giỏ có 1 dòng, giới hạn 1–9.999 chiếc. | 1. Ở giỏ, lần lượt gõ 0, -5, 1.5, 9999, 10000 vào ô số lượng rồi Enter<br>2. Đọc số lượng lưu sau mỗi lần | Số lượng luôn là số nguyên trong 1–9.999: giá trị sai bị từ chối hoặc đưa về biên gần nhất, không bao giờ lưu 0/âm/thập phân/quá 9.999. | `[x] PASS` |
| TC_BL_005 | Logic | Edge | Giỏ tối đa 20 dòng sản phẩm | Giỏ đã có đủ 20 dòng (nạp sẵn). | 1. Mở danh sách<br>2. Thêm một sản phẩm chưa có trong giỏ | Dòng thứ 21 bị từ chối kèm thông báo; giỏ vẫn 20 dòng. | `[x] PASS` |
| TC_BL_006 | Logic | Negative | Form nhận hàng chặn dữ liệu thiếu/sai | Tấm Thông tin nhận hàng, giao tận nơi. | 1. Xóa họ tên, nhập SĐT 12345, không chọn tỉnh/phường/địa chỉ<br>2. Bấm Xong<br>3. Sửa từng lỗi: tên 1 ký tự, SĐT chữ cái | Tấm không đóng, chưa đặt được hàng; mỗi ô sai có thông báo riêng, ô sai đầu tiên được focus. | `[x] PASS` |
| TC_BL_007 | Logic | Edge | Số điện thoại +84 / có dấu cách được nhận và chuẩn hóa | SĐT nhập "+84 901 234 567". | 1. Điền form với SĐT dạng quốc tế có dấu cách<br>2. Đặt hàng<br>3. Đọc SĐT máy chủ nhận | Form chấp nhận; máy chủ nhận dạng chuẩn 0901234567. | `[x] PASS` |
| TC_BL_008 | Logic | Edge | Họ tên 60 ký tự có dấu và số; ghi chú 500 ký tự có emoji | Tên dài đúng 60 ký tự gồm chữ có dấu tiếng Việt và số; ghi chú 500 ký tự. | 1. Điền form<br>2. Đặt hàng<br>3. So dữ liệu máy chủ nhận | Đơn tạo được; tên và ghi chú lưu nguyên vẹn, không cắt, không lỗi mã hóa. | `[x] PASS` |
| TC_BL_009 | Logic | Positive | Mã HOANAM5 giảm 5% (làm tròn xuống nghìn, tối đa 200.000 ₫) | Tiền hàng 1.290.000 ₫, mã HOANAM5 áp dụng cho đơn từ 1.000.000 ₫. | 1. Điền thông tin nhận hàng<br>2. Nhập HOANAM5, Áp dụng<br>3. Đặt hàng | Giảm 64.000 ₫ (5% = 64.500, làm tròn xuống nghìn); tổng = tiền hàng − giảm; máy chủ tính đúng như màn hình. | `[x] PASS` |
| TC_BL_010 | Logic | Negative | Mã sai và mã chưa đủ điều kiện bị từ chối rõ ràng | Giỏ 790.000 ₫ (DDF07-100), dưới mức 1.000.000 ₫ của HOANAM5. | 1. Nhập mã SAIMA<br>2. Nhập HOANAM5<br>3. Đóng tấm chọn mã rồi đặt hàng | Cả hai mã báo lỗi kèm lý do, không trừ tiền; mã lỗi không bao giờ được gắn vào đơn; đóng tấm chọn mã thì đặt hàng bình thường. | `[x] PASS` |
| TC_BL_011 | Logic | Edge | Ngưỡng miễn phí giao hàng 2.000.000 ₫ | DJZ03-6 giá 590.000 ₫/chiếc; phí giao 30.000 ₫. | 1. Giao tận nơi với 3 chiếc (1.770.000 ₫)<br>2. Tăng lên 4 chiếc (2.360.000 ₫) | Dưới ngưỡng tính 30.000 ₫; đạt ngưỡng thì phí = 0 và hiện Miễn phí. | `[x] PASS` |
| TC_BL_012 | Logic | Edge | Giá sỉ theo thùng: đổi bậc đúng tại biên | D130109 giá 90.000 ₫, thùng 24 chiếc: từ 1 thùng −3% (87.300), từ 5 thùng −6% (84.600). | 1. Đặt số lượng 23, 24, 119, 120<br>2. Đọc đơn giá và thành tiền mỗi dòng | 23 → 90.000; 24 → 87.300; 119 → 87.300; 120 → 84.600. Thành tiền = đơn giá × số lượng, là số nguyên. | `[x] PASS` |
| TC_BL_013 | Logic | Positive | Hủy đơn đang chờ và không hủy được lần hai | Đơn mới tạo, trạng thái cho phép hủy. | 1. Đặt một đơn<br>2. Tra cứu đơn bằng mã + SĐT, bấm Hủy đơn, chọn lý do, xác nhận<br>3. Tìm lại nút Hủy đơn | Đơn chuyển Đã hủy kèm lý do; nút Hủy đơn biến mất; máy chủ chỉ ghi một lần hủy. | `[x] PASS` |
| TC_BL_014 | Logic | Positive | Mua lại đơn cũ đưa đúng sản phẩm và số lượng vào giỏ | Đã có một đơn 3 chiếc DJZ03-6. | 1. Đặt đơn 3 chiếc<br>2. Mở Đơn hàng của tôi, bấm Mua lại | Giỏ có đúng sản phẩm đó với số lượng 3. | `[x] PASS` |
| TC_BL_015 | Logic | Negative | Tra cứu đơn: đúng mã + đúng SĐT mới xem được | Đơn mẫu PV-900001 đặt bằng SĐT 0901234567. | 1. Tra PV-900001 với SĐT sai 0900000000<br>2. Tra với SĐT đúng<br>3. Tra mã không tồn tại | SĐT sai và mã sai cùng báo không tìm thấy (không lộ đơn có tồn tại hay không); SĐT đúng mở chi tiết đơn. | `[x] PASS` |
| TC_BL_016 | Logic | Positive | Xóa dòng trong giỏ có Hoàn tác | Giỏ có 1 dòng số lượng 3. | 1. Bấm thùng rác<br>2. Bấm Hoàn tác trong 5 giây | Dòng trở lại đúng vị trí, đúng số lượng. | `[x] PASS` |
| TC_BL_017 | Logic | Positive | Lưu / bỏ lưu sản phẩm | Chưa lưu sản phẩm nào. | 1. Bấm tim ở hai thẻ<br>2. Mở Sản phẩm đã lưu<br>3. Bỏ tim một sản phẩm | Danh sách đã lưu có 2 rồi còn 1 sản phẩm; lưu lại sau khi tải lại trang. | `[x] PASS` |
| TC_BL_018 | Logic | Positive | Tìm kiếm không dấu, theo mã, ký tự đặc biệt | 12 sản phẩm mẫu. | 1. Tìm "may van vit" (không dấu)<br>2. Tìm mã DCPL2045<br>3. Tìm "%$#@!<>" và chuỗi 300 ký tự | Không dấu và mã đều ra đúng sản phẩm; chuỗi lạ ra trạng thái không có kết quả, không lỗi. | `[x] PASS` |
| TC_BL_019 | Logic | Positive | Lọc theo tình trạng hàng | Có cả hàng sẵn và hàng đặt trước. | 1. Mở danh sách<br>2. Chọn Sẵn hàng, rồi Đặt trước, rồi Tất cả | Mỗi bộ lọc chỉ hiện đúng nhóm; tổng hai nhóm bằng Tất cả. | `[x] PASS` |
| TC_BL_020 | Logic | Negative | Máy chủ tắt cờ đặt hàng: ẩn mua hàng, còn gửi yêu cầu | Cấu hình thật của máy chủ DEV hiện chưa bật feature_flags.orders. | 1. Mở danh sách và chi tiết với cấu hình thật<br>2. Mở /cart | Không có nút Thêm vào giỏ/Mua ngay; /cart báo đặt hàng trực tuyến chưa mở và dẫn sang gửi yêu cầu. | `[x] PASS` |
| TC_BL_021 | Logic | Negative | Sản phẩm trong giỏ vừa hết hàng: chặn đặt cho tới khi xóa | Giỏ có 1 sản phẩm; máy chủ báo sản phẩm đó không còn bán. | 1. Thêm vào giỏ<br>2. Máy chủ trả sản phẩm là missing<br>3. Mở lại giỏ | Dòng được đánh dấu hết hàng; nút Đặt hàng khóa kèm hướng dẫn xóa. | `[x] PASS` |
| TC_BL_022 | Logic | Edge | Giá đổi sau khi đã cho vào giỏ: cập nhật và báo cho khách | Sản phẩm trong giỏ 1.290.000 ₫; máy chủ đổi giá thành 1.350.000 ₫. | 1. Thêm vào giỏ<br>2. Máy chủ trả giá mới<br>3. Mở lại giỏ | Giỏ hiện giá mới, có dòng báo giá vừa cập nhật; tiền hàng tính theo giá mới. | `[x] PASS` |
| TC_BL_023 | Logic | Edge | Phân quyền theo vai trò, duyệt đa cấp, ủy quyền duyệt | Mini App là cửa hàng công khai, không có đăng nhập hay vai trò. | — | — | `N/A` |
| TC_BL_026 | Logic | Edge | Đơn chỉ có hàng chờ báo giá: không hiện 0 ₫, đặt được, mọi màn ghi "Chờ báo giá" | Giỏ chỉ có Bàn cắt gạch D211508 (chưa có giá). | 1. Mở giỏ<br>2. Điền người nhận, đặt hàng<br>3. Xem màn thành công và chi tiết đơn | Tổng tiền ghi "Chờ báo giá" ở giỏ, màn thành công, chi tiết đơn và danh sách đơn (kể cả đơn giao tận nơi có phí); không đâu có "0 ₫"; không hiện dòng còn thiếu bao nhiêu để miễn phí giao hàng. | `[x] PASS` |
| TC_BL_027 | Logic | Negative | Máy chủ từ chối một dòng hàng lúc đặt: app đưa khách tới đúng dòng đó | Giỏ có 1 sản phẩm; máy chủ trả lỗi cho items.0.product_id khi đặt. | 1. Điền đủ, bấm Đặt hàng<br>2. Máy chủ báo sản phẩm vừa hết hàng | Dòng hàng được đánh dấu kèm lời của máy chủ và nằm trong màn; thanh đặt hàng ghi lý do chung; giỏ không mất, không tạo đơn. | `[x] PASS` |
| TC_BL_028 | Logic | Negative | Máy chủ lỗi lúc kiểm tra mã giảm giá: có nút Thử lại, không báo nhầm là mã không dùng được | Giỏ có 1 sản phẩm; đang chạy mã HOANAM5; máy chủ trả 500 khi hỏi giá mã. | 1. Mở tấm Mã giảm giá<br>2. Máy chủ chạy lại, bấm Thử lại<br>3. Chọn mã, dùng mã<br>4. Máy chủ lại hỏng, mở lại giỏ | Tấm ghi "Chưa kiểm tra được mã giảm giá" kèm nút Thử lại, không xếp mã vào nhóm "Chưa dùng được"; thử lại thì mã hiện ra và dùng được; ở giỏ mã đang dùng mà hỏi không được cũng có nút Thử lại. | `[x] PASS` |

<details><summary>Bằng chứng / số đo của lớp này</summary>

- **TC_BL_024** (PASS): 13 ô: họ tên 60, SĐT 20, số nhà 200, tìm tỉnh 80, ghi chú 500, mã giảm giá 20, mã đơn 32, SĐT tra cứu 20, tìm kiếm 80, chọn sản phẩm 80, tên tư vấn 60, SĐT tư vấn 20, ghi chú tư vấn 500
- **TC_BL_025** (PASS): họ tên "Trần Lê Ánh 2"; số lượng "-5"→5, "1e3"→13, "0"→13, "99999"→13, "9 9 9 9 9"→9999, ""→9999; SĐT, mã giảm giá, mã đơn đã lọc
- **TC_BL_029** (PASS): đặt được đơn PV-000001
- **TC_BL_030** (PASS): giỏ 1 chiếc, vẫn ở danh sách
- **TC_BL_031** (PASS): giỏ còn 1 dòng, thanh menu còn mục Giỏ hàng
- **TC_BL_032** (PASS): gõ pv000001 mở đúng PV-000001
- **TC_BL_033** (PASS): 5 → 55 → 555 → 5555 → 5555 → 555; trang đứng ở 120px
- **TC_BL_034** (PASS): 2 lần gửi, 1 khóa, 1 đơn PV-QA-00001
- **TC_BL_035** (PASS): tra cứu: PV-000111 0901234567, PV-000222 0901234567
- **TC_BL_036** (PASS): giỏ giữ 5.555, báo còn thêm được 4.444
- **TC_BL_037** (PASS): Thứ Hai 28/12, 08:00–12:00 → Thứ Tư 30/12, 08:00–12:00, đơn PV-000001
- **TC_BL_038** (PASS): Zalo: ô trống; trình duyệt: “Đã điền thông tin mẫu”
- **TC_BL_039** (PASS): 2 lần gửi, 1 khóa
- **TC_BL_040** (PASS): 12 thẻ có giá và tình trạng
- **TC_BL_041** (PASS): giỏ giữ 7, bốn chỗ đều nói kho còn 7
- **TC_BL_042** (PASS): đổi mã giữ 6 chiếc, giá 2.000.000 ₫; máy chủ treo vẫn mở sau 2435 ms
- **TC_BL_001** (PASS): PV-000001: tiền hàng 1290000, phí giao 0, tổng 1290000
- **TC_BL_002** (PASS): tổng 1320000 = 1290000 + 30.000; địa chỉ "12 Lê Lợi, Phường Ba Đình, Thành phố Hà Nội"
- **TC_BL_003** (PASS): không có nút mua; mở form Đăng ký đặt trước; giỏ trống
- **TC_BL_004** (PASS): 0→1, -5→5, 1.5→15, 9999→9999, 10000→9999
- **TC_BL_005** (PASS): giỏ giữ 20 dòng; nút thêm báo giỏ đã đầy
- **TC_BL_006** (PASS): lỗi: tên "Vui lòng nhập họ và tên.", SĐT "Số điện thoại gồm 10 chữ số, ví dụ 0912 345 678.", địa chỉ "Vui lòng chọn tỉnh, thành phố."
- **TC_BL_007** (PASS): "+84 901 234 567" → "0901234567"
- **TC_BL_008** (PASS): tên 60 ký tự, ghi chú 500 ký tự, giữ nguyên emoji và dấu
- **TC_BL_009** (PASS): giảm 64000, tổng 1226000 (màn hình khớp máy chủ)
- **TC_BL_010** (PASS): Mã giảm giá không đúng. \| Mua thêm 210.000 ₫ để dùng mã này.
- **TC_BL_011** (PASS): 3 chiếc: tiền hàng 1770000, phí 30000; 4 chiếc: tiền hàng 2360000, phí 0
- **TC_BL_012** (PASS): 23×90000=2070000; 24×87300=2095200; 119×87300=10388700; 120×84600=10152000
- **TC_BL_013** (PASS): PV-000001 → Đã hủy, 1 khóa hủy, không còn nút Hủy đơn
- **TC_BL_014** (PASS): giỏ: dev-preview-djz03-6 × 3
- **TC_BL_015** (PASS): sai SĐT và sai mã cùng báo "Không tìm thấy đơn với mã và số điện thoại này. Kiểm tra lại mã đơn (dạng PV-…) và số điện thoại đặt hàng."; đúng thì mở đơn
- **TC_BL_016** (PASS): xóa → Hoàn tác → 1 dòng × 3
- **TC_BL_017** (PASS): lưu 2 → bỏ 1 → tải lại còn 1
- **TC_BL_018** (PASS): "may van vit" → 2 sp; "DCPL2045" → 1 sp; chuỗi lạ → 0, không lỗi
- **TC_BL_019** (PASS): tất cả 12 = sẵn hàng 11 + đặt trước 1
- **TC_BL_020** (PASS): cờ orders tắt: 0 nút mua, /cart dẫn sang gửi yêu cầu tư vấn
- **TC_BL_021** (PASS): dòng báo hết hàng/ngừng bán, nút Đặt hàng khóa
- **TC_BL_022** (PASS): tiền hàng 1.350.000 ₫ theo giá mới, có thông báo giá cập nhật
- **TC_BL_023** (N/A): Không áp dụng cho Mini App (khách vãng lai, không vai trò). Phân quyền/duyệt đơn nằm ở WMS phía máy chủ: xem nhóm INFRA/HA và danh sách bàn giao DEV.
- **TC_BL_026** (PASS): đơn PV-000001: Chờ báo giá ở giỏ, màn thành công và chi tiết đơn
- **TC_BL_027** (PASS): "Sản phẩm vừa hết hàng." hiện tại đúng dòng, trong màn; giỏ còn nguyên
- **TC_BL_028** (PASS): tấm mã và dòng mã ở giỏ đều thử lại được, mã HOANAM5 dùng lại sau khi máy chủ chạy

</details>

### 3. Data & Database

| Test ID | Tầng hệ thống | Phân loại | Tên kịch bản | Điều kiện & Dữ liệu mẫu | Các bước thực hiện | Kết quả mong đợi | Trạng thái |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| TC_DB_001 | Data | Edge | Tiền là số nguyên đồng, công thức tổng khớp từng dòng | 2 dòng: DCPL2045 × 1 (1.290.000) + DJZ03-6 × 2 (590.000); mã HOANAM5. | 1. Đặt đơn nhận tại cửa hàng có mã giảm giá<br>2. Đọc bản ghi đơn phía máy chủ mẫu | Tiền hàng 2.470.000 = tổng thành tiền các dòng; giảm 123.000 (5% = 123.500 làm tròn xuống nghìn); tổng 2.347.000; mọi số là số nguyên. | `[x] PASS` |
| TC_DB_002 | Data | Positive | Giỏ hàng còn nguyên sau khi tải lại và mở lại app | Giỏ có 2 dòng, một dòng số lượng 3. | 1. Thêm 2 sản phẩm<br>2. Tải lại trang<br>3. Đóng tab, mở tab mới | Cả hai lần giỏ vẫn đủ 2 dòng với đúng số lượng và giá. | `[x] PASS` |
| TC_DB_003 | Data | Negative | Dữ liệu lưu trên máy bị hỏng/sai phiên bản không làm sập app | 6 kiểu dữ liệu hỏng ghi sẵn vào mọi khóa lưu trữ: JSON cụt, null, sai kiểu, phiên bản 99, số lượng âm, chuỗi 200 kB. | 1. Ghi dữ liệu hỏng trước khi app chạy<br>2. Mở trang chủ, giỏ, đơn hàng, thanh toán | App vẫn dựng đủ 4 màn, không lỗi JavaScript; dữ liệu hỏng bị bỏ qua (giỏ coi như trống). | `[x] PASS` |
| TC_DB_004 | Data | Negative | Bộ nhớ máy đầy/bị chặn: giỏ vẫn dùng được trong phiên | localStorage.setItem ném QuotaExceededError (WebView hết dung lượng hoặc chế độ riêng tư). | 1. Mở danh sách<br>2. Thêm vào giỏ<br>3. Mở giỏ bằng nút trong app | Không lỗi JavaScript; sản phẩm có trong giỏ suốt phiên; app không treo. | `[x] PASS` |
| TC_DB_005 | Data | Edge | Lịch sử đơn trên máy giới hạn 30, đơn mới nhất ở đầu | Đã có 35 đơn cũ trong lịch sử trên máy. | 1. Nạp 35 đơn cũ<br>2. Đặt thêm một đơn | Lưu đúng 30 đơn, đơn vừa đặt đứng đầu, không trùng mã. | `[x] PASS` |
| TC_DB_006 | Data | Edge | Hai tab cùng mở: giỏ đồng bộ, không ghi đè lẫn nhau (Race Condition) | Tab A ở danh sách, tab B ở giỏ hàng, cùng một máy. | 1. Tab A thêm sản phẩm<br>2. Xem tab B (không tải lại)<br>3. Tab B xóa dòng<br>4. Xem lại tab A | Tab B thấy sản phẩm ngay; sau khi B xóa, tab A cũng hết sản phẩm trong giỏ (thẻ trở lại nút Thêm vào giỏ). | `[x] PASS` |
| TC_DB_007 | Data | Negative | Đặt hàng thất bại không để lại dữ liệu dở dang (Rollback phía app) | Máy chủ trả 500 cho POST /orders ở lần đầu. | 1. Đặt hàng (máy chủ lỗi 500)<br>2. Kiểm tra giỏ, lịch sử<br>3. Máy chủ hoạt động lại, bấm Thử lại | Lần lỗi: báo lỗi thân thiện, giỏ còn nguyên, lịch sử chưa có đơn. Thử lại: thành công, đúng 1 đơn, cùng Idempotency-Key. | `[x] PASS` |
| TC_DB_008 | Data | Edge | Múi giờ: ngày nhận hàng và giờ đặt tính theo giờ Việt Nam | Đồng hồ 22/12/2026 18:30 UTC = 01:30 ngày 23/12 giờ VN; máy khách đặt múi giờ Los Angeles. | 1. Mở bước Nhận hàng<br>2. Đọc ngày nhận sớm nhất<br>3. Đặt đơn, đọc giờ đặt trong chi tiết đơn | Ngày sớm nhất là 24/12 (ngày mai theo giờ VN), không phải 23/12; giờ đặt hiển thị 23/12/2026, 01:30 dù máy ở múi giờ khác. | `[x] PASS` |
| TC_DB_009 | Data | Positive | Số liệu trên app khớp bản ghi máy chủ | Một đơn giao tận nơi 3 chiếc DJZ03-6. | 1. Đặt đơn<br>2. So lịch sử trên máy, màn chi tiết đơn và bản ghi máy chủ | Mã đơn, tổng tiền, số dòng, số lượng giống nhau ở cả ba nơi. | `[x] PASS` |
| TC_DB_010 | Data | Edge | CSDL máy chủ: Transaction/Rollback, khóa duy nhất, chỉ mục, sao lưu | Cần quyền vào CSDL và log của máy chủ DEV. | 1. Tạo đơn rồi làm lỗi giữa chừng bước trừ tồn → kiểm tra Rollback<br>2. Gửi 2 yêu cầu cùng Idempotency-Key song song → kiểm tra unique constraint<br>3. EXPLAIN các truy vấn danh sách/tra cứu<br>4. Diễn tập khôi phục bản sao lưu | Không có đơn mồ côi, không trừ tồn hai lần; truy vấn dùng chỉ mục; khôi phục được dữ liệu. | `[ ] BLOCKED` |

<details><summary>Bằng chứng / số đo của lớp này</summary>

- **TC_DB_001** (PASS): tiền hàng 2470000 = Σ dòng; giảm 123000; phí 0; tổng 2347000
- **TC_DB_002** (PASS): dev-preview-dcpl2045×1,dev-preview-djz03-6×3
- **TC_DB_003** (PASS): 6 kiểu dữ liệu hỏng × 4 màn: không lỗi, dữ liệu hỏng bị loại
- **TC_DB_004** (PASS): không ghi được bộ nhớ nhưng giỏ vẫn có 1 dòng trong phiên, không lỗi
- **TC_DB_005** (PASS): 35 đơn cũ + 1 đơn mới → lưu 30, đầu danh sách PV-000002
- **TC_DB_006** (PASS): A thêm → B thấy ngay; B xóa → A cập nhật; bộ nhớ không bị ghi đè
- **TC_DB_007** (PASS): lỗi 500 → "Không gửi được đơn hàng lúc này. Vui lòng thử lại hoặc gọi hotline."; thử lại cùng khóa → 1 đơn
- **TC_DB_008** (PASS): ngày sớm nhất 2026-12-24; giờ đặt hiện 23/12/2026, 01:30 trên máy múi giờ Los Angeles
- **TC_DB_009** (PASS): PV-000001: tổng 1800000 giống nhau ở lịch sử, chi tiết và máy chủ
- **TC_DB_010** (BLOCKED): Không có quyền truy cập CSDL/log máy chủ từ môi trường kiểm thử này, và API tạo đơn trên DEV chưa được phép ghi thử. Bàn giao DEV backend chạy.

</details>

### 4. Cache & State

| Test ID | Tầng hệ thống | Phân loại | Tên kịch bản | Điều kiện & Dữ liệu mẫu | Các bước thực hiện | Kết quả mong đợi | Trạng thái |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| TC_CS_001 | Cache/State | Positive | Dữ liệu khởi động được nhớ 30 giây, quá hạn thì lấy mới (Cache Invalidation) | Đã mở trang chủ một lần; /home phía máy chủ chậm 2,5 giây. | 1. Tải lại trang trong vòng 30 giây<br>2. Sửa mốc lưu thành 31 giây trước rồi tải lại | Lần 1: nội dung hiện ngay từ bộ nhớ đệm (dưới 1,5 giây). Lần 2: bộ đệm hết hạn nên chờ dữ liệu mới từ máy chủ. | `[x] PASS` |
| TC_CS_002 | Cache/State | Positive | Danh mục tỉnh/phường nhớ 7 ngày, hết hạn thì tải lại | Dịch vụ địa chỉ trả danh sách tỉnh. | 1. Mở ô chọn tỉnh<br>2. Tải lại trang, mở lại<br>3. Sửa mốc lưu thành 8 ngày trước, tải lại, mở lại | Lần 2 không gọi mạng; lần 3 gọi lại đúng một lần. | `[x] PASS` |
| TC_CS_003 | Cache/State | Positive | Thông tin người nhận chỉ lưu khi khách đồng ý | Ô "Lưu thông tin cho lần đặt sau" mặc định không tích. | 1. Đặt đơn không tích ô lưu, mở lại thanh toán<br>2. Đặt đơn có tích ô lưu, tải lại, mở lại thanh toán | Không tích: bộ nhớ máy không có họ tên/SĐT, lần sau không tự điền lại số đã nhập. Có tích: form điền sẵn đúng thông tin đã lưu. | `[x] PASS` |
| TC_CS_004 | Cache/State | Edge | Tìm gần đây: tối đa 8, không trùng, mới nhất trước | 10 từ khóa có kết quả, từ thứ 11 trùng từ thứ 3 nhưng khác hoa/thường. | 1. Lần lượt tìm 10 mã sản phẩm<br>2. Tìm lại mã thứ 3 viết thường | Lưu đúng 8 từ, từ vừa tìm đứng đầu, không có hai dòng trùng nhau. | `[x] PASS` |
| TC_CS_005 | Cache/State | Positive | Thông tin nhận hàng giữ nguyên khi rời giỏ rồi vào lại | Đã nhập họ tên, SĐT, ghi chú trong màn Giỏ hàng. | 1. Nhập thông tin<br>2. Bấm Quay lại (rời giỏ)<br>3. Mở lại giỏ | Họ tên, SĐT, ghi chú còn nguyên. | `[x] PASS` |
| TC_CS_006 | Cache/State | Positive | Tệp tĩnh có mã băm theo nội dung (không dính bản cũ sau khi phát hành) | Bản build production. | 1. Liệt kê tệp JS/CSS trong assets<br>2. Đối chiếu với index.html | Mọi tệp JS/CSS mang mã băm trong tên; index.html trỏ đúng tệp có băm; không có source map. | `[x] PASS` |
| TC_CS_007 | Cache/State | Positive | Máy chủ thật không cho trung gian lưu đệm dữ liệu API | Máy chủ DEV thật, chỉ đọc. | 1. GET /products và /config<br>2. Đọc Cache-Control | Có no-store hoặc private: giá/tồn không bị CDN hay proxy trả bản cũ. | `[x] PASS` |
| TC_CS_008 | Cache/State | Edge | Cache máy chủ: Redis TTL, Cache Invalidation khi đổi giá, Cache Stampede, hàng đợi | Cần quyền vào Redis/hàng đợi và trang quản trị giá của WMS. | 1. Đổi giá ở WMS, đo thời gian app thấy giá mới<br>2. Xóa khóa nóng khi đang có tải → theo dõi số truy vấn CSDL<br>3. Dừng worker → kiểm tra thông điệp vào Dead Letter Queue rồi chạy lại | Giá mới xuất hiện trong thời hạn TTL đã thống nhất; không dội truy vấn khi mất khóa; không mất thông điệp. | `[ ] BLOCKED` |

<details><summary>Bằng chứng / số đo của lớp này</summary>

- **TC_CS_001** (PASS): còn hạn: 1016ms (từ bộ đệm); hết hạn: 3498ms (lấy mới)
- **TC_CS_002** (PASS): lần đầu 1 lần gọi; còn hạn 0; sau 8 ngày 1
- **TC_CS_003** (PASS): không đồng ý: không lưu, form trống; đồng ý: form điền sẵn sau khi tải lại
- **TC_CS_004** (PASS): dcsm03-100, D020501, D051612B, DZC05-26B, DJZ03-6, DCPR16351, DDF07-100, DCMY125
- **TC_CS_005** (PASS): giữ nguyên: Nguyễn Văn An \| 0901234567 \| Gọi trước 15 phút
- **TC_CS_006** (PASS): 63 tệp JS/CSS đều có mã băm; index.html trỏ 2 tệp hợp lệ; không có .map
- **TC_CS_007** (PASS): /products: no-store, private; /config: no-store, private
- **TC_CS_008** (BLOCKED): Không có quyền vào Redis/hàng đợi/WMS của máy chủ DEV từ môi trường này. Bàn giao DEV backend chạy.

</details>

### 5. API & Integration

| Test ID | Tầng hệ thống | Phân loại | Tên kịch bản | Điều kiện & Dữ liệu mẫu | Các bước thực hiện | Kết quả mong đợi | Trạng thái |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| TC_API_001 | API | Positive | POST /orders đúng hợp đồng: header, kiểu dữ liệu, không lộ PII trên URL | Đơn giao tận nơi, SĐT nhập dạng "+84 901 234 567". | 1. Đặt đơn qua bộ nối HTTP thật của app<br>2. Bắt yêu cầu gửi đi | Idempotency-Key dạng pv-… 16–64 ký tự, có X-Request-ID, Content-Type JSON; items có product_id + quantity nguyên; SĐT chuẩn hóa; consent=true; URL không chứa tên/SĐT. | `[x] PASS` |
| TC_API_002 | API | Negative | Rớt mạng lúc gửi đơn: thử lại cùng Idempotency-Key, không trùng đơn | Kết nối bị cắt ở lần POST /orders đầu tiên. | 1. Bấm Đặt hàng (mạng rớt)<br>2. Bấm Thử lại khi mạng có lại | Báo chưa nhận được phản hồi kèm nút Thử lại; lần thử lại dùng lại đúng khóa; máy chủ tạo 1 đơn. | `[x] PASS` |
| TC_API_003 | API | Edge | Sửa đơn sau lần gửi lỗi thì dùng Idempotency-Key mới | Lần gửi đầu bị rớt mạng. | 1. Đặt hàng (rớt mạng)<br>2. Mở lại Thời gian nhận, đổi ghi chú<br>3. Đặt lại, xác nhận “Vẫn đặt đơn này” | App nói đơn trước có thể đã tới; khách xác nhận mới gửi. Nội dung khác nên khóa khác (không bị máy chủ trả 409 do trùng khóa khác nội dung). | `[x] PASS` |
| TC_API_004 | API | Negative | Bấm liên tục nút Đặt hàng chỉ phát một yêu cầu | Máy chủ trả lời chậm 1,5 giây. | 1. Bấm Đặt hàng 5 lần liên tiếp<br>2. Đếm POST /orders | Chỉ 1 yêu cầu POST; nút khóa trong lúc chờ. | `[x] PASS` |
| TC_API_005 | API | Negative | Máy chủ treo: hết giờ 20 giây, báo lỗi và cho thử lại | POST /orders không trả lời. | 1. Bấm Đặt hàng<br>2. Chờ<br>3. Máy chủ hoạt động lại, bấm Thử lại | Sau khoảng 20 giây app dừng chờ, báo lỗi có nút Thử lại (không quay mãi); thử lại cùng khóa → 1 đơn. | `[x] PASS` |
| TC_API_006 | API | Negative | Bản đồ mã lỗi 409/422/428/429/500/502/503 sang thông báo an toàn | Máy chủ lần lượt trả từng mã lỗi cho POST /orders (502 là trang HTML của gateway). | 1. Với mỗi mã lỗi: đặt hàng<br>2. Đọc thông báo và trạng thái giỏ | Mỗi mã có thông báo tiếng Việt dễ hiểu, không lộ JSON/stack/mã nội bộ; giỏ giữ nguyên; 429 hiện thời gian chờ; 503 FEATURE_DISABLED dẫn sang gửi yêu cầu. | `[x] PASS` |
| TC_API_007 | API | Negative | Danh mục lỗi 500 / JSON hỏng: báo lỗi có Thử lại và phục hồi được | GET /products trả 500, sau đó trả JSON cụt, sau đó bình thường. | 1. Mở danh sách (500)<br>2. Thử lại (JSON hỏng)<br>3. Thử lại (bình thường) | Hai lần lỗi đều hiện màn báo lỗi thân thiện với nút Thử lại, không trắng trang; lần ba hiện sản phẩm. | `[x] PASS` |
| TC_API_008 | API | Negative | Dịch vụ địa chỉ (AddressKit) sập: vẫn chọn được tỉnh/phường | Mọi yêu cầu tới dịch vụ địa chỉ trả 503. | 1. Mở bước Nhận hàng, chọn Giao tận nơi<br>2. Mở ô tỉnh, chọn tỉnh; mở ô phường, chọn phường | App lùi về danh sách dự phòng, khách vẫn chọn được tỉnh và phường, không lỗi JavaScript. | `[x] PASS` |
| TC_API_009 | API | Edge | Tương thích ngược: máy chủ thêm trường lạ, thiếu trường tùy chọn, điểm cuối chưa có | Máy chủ trả thêm trường chưa biết, bỏ trường tùy chọn (ảnh, mô tả, giá); /promotions trả 404. | 1. Mở trang chủ, danh sách, chi tiết | App hiện bình thường (Tolerant Reader), khối ưu đãi tự ẩn, không lỗi JavaScript. | `[x] PASS` |
| TC_API_010 | API | Positive | Máy chủ DEV thật: hợp đồng các API đọc và phân trang con trỏ | Máy chủ DEV thật, chỉ gọi GET. | 1. GET config, home, categories, facets, fulfillment-options, products<br>2. Lấy 2 trang liên tiếp bằng next_cursor<br>3. Gọi limit=51 | Mọi phản hồi 200 đúng phong bì {success,data,meta}; 2 trang không trùng sản phẩm; limit vượt 50 bị từ chối 400. | `[x] PASS` |
| TC_API_011 | API | Negative | Máy chủ DEV thật từ chối ghi sai chuẩn (không tạo đơn nào) | Máy chủ DEV thật. Mọi yêu cầu đều cố ý sai để bị từ chối trước khi ghi. | 1. POST /orders không có Idempotency-Key<br>2. Khóa sai định dạng<br>3. Khóa đúng định dạng của app, thân rỗng<br>4. JSON cụt | Lần lượt 428, 400, 422 kèm lỗi từng trường, 400; không lần nào trả 2xx hay 500. | `[x] PASS` |
| TC_API_012 | API | Negative | Máy chủ DEV thật: tham số sai, đường dẫn lạ, phương thức sai | Máy chủ DEV thật, chỉ đọc. | 1. cursor rác, sort lạ, domain lạ<br>2. slug không tồn tại<br>3. DELETE /products, GET /orders | 400 với mã lỗi rõ; 404; 405. Không có 500. | `[x] PASS` |
| TC_API_013 | API | Positive | Máy chủ DEV thật: các API trong hợp đồng đặt hàng đã dựng đủ | Hợp đồng docs/orders (P4–P8, P10–P12). | 1. Gọi thử từng điểm cuối: tra cứu đơn, hủy đơn, ưu đãi, kiểm tra mã, tỉnh/phường, SĐT Zalo, bán chạy | Không điểm cuối nào trả 404 RESOURCE_NOT_FOUND (dù có thể trả 4xx khác vì dữ liệu thử). | `[ ] BLOCKED` |
| TC_API_014 | API | Edge | Webhook cổng thanh toán / đối tác thứ ba (chữ ký, gửi lặp, sai thứ tự) | Hệ thống hiện chỉ thanh toán khi nhận hàng (COD), không tích hợp cổng thanh toán hay Webhook. | — | — | `N/A` |

<details><summary>Bằng chứng / số đo của lớp này</summary>

- **TC_API_001** (PASS): key pv-ULyQDoM…, X-Request-ID client-my5a8cj7-6, trường: items,full_name,phone,fulfillment_method,pickup_point_id,address,province_code,province_name,district_name,ward_name,requested_date,time_slot,note,consent,privacy_version
- **TC_API_002** (PASS): 2 lần gửi cùng khóa, 1 đơn; thông báo "Chưa gửi được đơn. Kiểm tra mạng rồi bấm “Thử lại”, đơn sẽ không bị tạo trùng."
- **TC_API_003** (PASS): khóa cũ pv-mPCCbe… ≠ khóa mới pv-_1sPIl…; 1 đơn
- **TC_API_004** (PASS): 5 lần bấm → 1 POST, 1 đơn
- **TC_API_005** (PASS): hết giờ sau 20.4 giây, thử lại cùng khóa thành công
- **TC_API_006** (PASS): 409→"Đơn hàng đã thay đổi so với lần gửi trước. Vui"; 422→"Có thông tin chưa đúng. Vui lòng xem lại các ô"; 428→"Đơn hàng đã thay đổi so với lần gửi trước. Vui"; 429→"Bạn thao tác hơi nhanh. Vui lòng thử lại sau k"; 500→"Không gửi được đơn hàng lúc này. Vui lòng thử "; 502→"Không gửi được đơn hàng lúc này. Vui lòng thử "; 503→"Đặt hàng trực tuyến đang tạm dừng. Bạn có thể "
- **TC_API_007** (PASS): 500 → màn lỗi + Thử lại; JSON hỏng → màn lỗi + Thử lại; phục hồi → có sản phẩm
- **TC_API_008** (PASS): dùng danh sách dự phòng: Thành phố Hà Nội / Phường Hoàn Kiếm
- **TC_API_009** (PASS): 10 thẻ hiện đủ dù thiếu trường tùy chọn; /promotions 404 → khối ưu đãi ẩn; không lỗi
- **TC_API_010** (PASS): 6 API đọc đúng phong bì; 2 trang × 20 không trùng; limit=51 → 400
- **TC_API_011** (PASS): không khóa → 428; khóa sai → 400; khóa app + thân rỗng → 422; JSON cụt → 400; 422 nêu 6 trường
- **TC_API_012** (PASS): cursor=%%%rác → 400; sort=drop_table → 400; domain=XYZ → 400; /products/khong-ton-tai-qa-123 → 404; /khong-co-duong-dan-nay → 404; DELETE /products → 405; GET /orders → 405
- **TC_API_013** (BLOCKED): Máy chủ DEV chưa dựng 7/7 API trong hợp đồng: P6 tỉnh (GET /locations/provinces → 404); P10 ưu đãi (GET /promotions → 404); P12 bán chạy (GET /products → 400); P4 tra cứu đơn (POST /orders/lookup → GET trả 404); P5 hủy đơn (POST /orders/PV-000000/cancel → GET trả 404); P8 SĐT Zalo (POST /zalo/phone → GET trả 404); P11 kiểm tra mã (POST /vouchers/quote → GET trả 404). App đang chạy các phần này bằng máy chủ mẫu; chờ DEV backend.
- **TC_API_014** (N/A): Không áp dụng ở phiên bản này: không có cổng thanh toán, không có Webhook. Khi bổ sung thanh toán online cần thêm bộ ca: xác thực chữ ký, Webhook gửi lặp (Idempotency), đến sai thứ tự, timeout đối soát.

</details>

### 6. Security

| Test ID | Tầng hệ thống | Phân loại | Tên kịch bản | Điều kiện & Dữ liệu mẫu | Các bước thực hiện | Kết quả mong đợi | Trạng thái |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| TC_SEC_017 | Security | Negative | Ký tự ẩn, đảo chiều, dấu chồng (Zalgo) bị loại trước khi gửi | Họ tên có ký tự rộng 0 và U+202E; ghi chú có 40 dấu chồng và U+0000. | 1. Điền form, đặt hàng<br>2. Đọc dữ liệu máy chủ nhận | Máy chủ nhận chữ sạch: không ký tự điều khiển, không ký tự ẩn, tối đa hai dấu trên một chữ. | `[x] PASS` |
| TC_SEC_018 | Security | Negative | Đường dẫn bị sửa tay: không văng app, không gọi API lạ | Tham số trùng tên thuộc tính gốc của JavaScript, mã đơn và slug có ký tự lùi thư mục, từ khóa 5.000 ký tự. | 1. Mở /products?spec.constructor=x&spec.__proto__=y, /search?q=<5.000 ký tự><br>2. Mở /orders/..%2F..%2Fadmin, /orders/&lt;script&gt;<br>3. Mở /products/%2E%2E<br>4. Theo dõi lời gọi API | Không lỗi JavaScript; mã đơn sai dạng thì báo ngay, không gọi API; từ khóa gửi đi tối đa 80 ký tự; không lời gọi nào ra ngoài danh sách API công khai. | `[x] PASS` |
| TC_SEC_019 | Security | Negative | Bộ nhớ máy bị sửa tay: dữ liệu bẩn được làm sạch hoặc bỏ qua | Sửa localStorage: người nhận có thẻ script, giỏ có số lượng 1.000.000.000 và −5, từ khóa gần đây dài 9.000 ký tự. | 1. Ghi dữ liệu bẩn vào bộ nhớ máy<br>2. Mở trang chủ, giỏ, tấm nhận hàng, tìm kiếm | App mở bình thường; không số lượng nào ngoài 1–9.999; không chuỗi nào vượt giới hạn; mã không chạy. | `[x] PASS` |
| TC_SEC_001 | Security | Negative | XSS phản chiếu qua ô tìm kiếm và tham số URL | 4 chuỗi tấn công: &lt;img src=x onerror="window.__xss=1"> , &lt;script>window.__xss=1&lt;/script> , ">&lt;svg onload=window.__xss=1> , javascript:window.__xss=1 | 1. Mở /products?q=<chuỗi> và /search?q=<chuỗi><br>2. Gõ chuỗi vào ô tìm kiếm | Chuỗi hiện ra như chữ thường; không thẻ script/img nào được tạo; mã không chạy. | `[x] PASS` |
| TC_SEC_002 | Security | Negative | XSS lưu trữ qua dữ liệu máy chủ (tên, mô tả, thông số, ảnh) | Máy chủ trả sản phẩm có tên/mô tả/thông số chứa mã độc, URL ảnh dạng javascript:. | 1. Mở danh sách, chi tiết, thêm vào giỏ, mở giỏ | Mọi nơi hiện dạng chữ; không có thuộc tính onerror/onload, không có href/src javascript:. | `[x] PASS` |
| TC_SEC_003 | Security | Negative | XSS qua dữ liệu khách nhập (họ tên, địa chỉ, ghi chú) | Họ tên, địa chỉ, ghi chú chứa thẻ img/script. | 1. Nhập dữ liệu độc hại vào từng ô rồi Lưu<br>2. Sửa lại cho đúng, đặt hàng<br>3. Xem màn thành công, chi tiết đơn | Họ tên tự bỏ mọi ký tự đặc biệt; địa chỉ và ghi chú báo lỗi rõ ràng, tấm không đóng, không gửi gì tới máy chủ; mã không chạy ở màn nào. | `[x] PASS` |
| TC_SEC_004 | Security | Negative | Mã nguồn không dùng hàm chèn HTML/chạy chuỗi nguy hiểm | Thư mục src (trừ tệp kiểm thử). | 1. Quét dangerouslySetInnerHTML, innerHTML =, outerHTML =, insertAdjacentHTML, document.write, eval(, new Function( | Không có lần dùng nào. | `[x] PASS` |
| TC_SEC_005 | Security | Negative | Không rò PII: URL, console, bộ nhớ máy | Đặt một đơn với họ tên, SĐT, địa chỉ; không tích lưu thông tin. | 1. Đặt đơn<br>2. Quét mọi URL đã gọi, mọi dòng console, localStorage và sessionStorage | SĐT/họ tên/địa chỉ chỉ có trong thân POST /orders; không có trên URL, console hay bộ nhớ máy. | `[x] PASS` |
| TC_SEC_006 | Security | Negative | IDOR: không xem được đơn người khác bằng cách đoán mã đơn | Đơn PV-900001, PV-900002 thuộc khách khác; máy này chưa từng đặt. | 1. Mở thẳng /orders/PV-900001 và /orders/PV-900002<br>2. Mở /orders/PV-000001, /orders/../admin | Chỉ hiện form tra cứu (cần cả SĐT); không lộ tên, SĐT, địa chỉ, sản phẩm, tổng tiền. | `[x] PASS` |
| TC_SEC_007 | Security | Negative | Bản phát hành không chứa bí mật, source map hay địa chỉ nội bộ | Bản build production và các tệp .env trong kho mã. | 1. Quét khóa riêng, token, JWT, mật khẩu, IP nội bộ trong bản build<br>2. Quét tên biến nhạy cảm trong .env* | Không có bí mật; .env chỉ chứa biến công khai VITE_*; không có tệp .map. | `[x] PASS` |
| TC_SEC_008 | Security | Negative | Liên kết ngoài an toàn, không chuyển hướng mở (Open Redirect) | Các màn chính và các URL có tham số chuyển hướng giả. | 1. Quét mọi thẻ a ở trang chủ, chi tiết, liên hệ, hướng dẫn<br>2. Mở /%5Cevil.example, /home?redirect=https://evil.example, /products?next=//evil.example | target=_blank luôn kèm rel noopener; không có href javascript:; app không rời khỏi tên miền của mình. | `[x] PASS` |
| TC_SEC_009 | Security | Positive | Máy chủ DEV thật: header bảo mật và CORS theo danh sách cho phép | Máy chủ DEV thật, chỉ đọc. | 1. GET /config với Origin của Zalo Mini App<br>2. GET /config với Origin lạ https://evil.example | Có HSTS, X-Content-Type-Options nosniff, X-Frame-Options; CORS chỉ cho nguồn Zalo, không trả * và không phản chiếu nguồn lạ. | `[x] PASS` |
| TC_SEC_010 | Security | Negative | Máy chủ DEV thật: SQL Injection và Path Traversal (chỉ đọc) | Các chuỗi: ' OR 1=1--, UNION SELECT, ; DROP TABLE, ../../etc/passwd, byte rỗng. | 1. Đưa chuỗi vào q, category, slug<br>2. Đọc mã trạng thái và nội dung | Chỉ trả 200 (0 kết quả hoặc kết quả bình thường), 400 hoặc 404; không 500; không lộ thông báo SQL hay stack. | `[x] PASS` |
| TC_SEC_011 | Security | Negative | Máy chủ DEV thật: không lộ phiên bản phần mềm máy chủ | Máy chủ DEV thật. | 1. Đọc header Server, X-Powered-By của một phản hồi bình thường và một phản hồi 404 | Không có số phiên bản (ví dụ nginx/1.28.3) hay X-Powered-By. | `[ ] FAIL` (chờ Backend) |
| TC_SEC_012 | Security | Negative | Thư viện phụ thuộc không có lỗ hổng mức cao/nghiêm trọng | package-lock.json hiện tại, chỉ tính thư viện đi vào bản phát hành. | 1. Chạy npm audit --omit=dev | 0 lỗ hổng mức high/critical. | `[x] PASS` |
| TC_SEC_016 | Security | Negative | Công cụ build/dev (không đi vào bản phát hành) không có lỗ hổng mức cao/nghiêm trọng ngoài ngoại lệ đã ghi nhận | Toàn bộ package-lock.json, tính cả devDependencies (zmp-cli, vite, vitest). Ngoại lệ có lý do nằm ở scripts/qa/audit-exceptions.json. | 1. Chạy npm audit (không --omit=dev)<br>2. Lọc mức high/critical<br>3. Đối chiếu từng mục với danh sách ngoại lệ còn hiệu lực | Không còn lỗ hổng high/critical nào ngoài ngoại lệ đã ghi nhận; ngoại lệ tự hết hiệu lực khi gói gốc có bản mới. | `[x] PASS` (có 1 ngoại lệ) |
| TC_SEC_013 | Security | Negative | Máy chủ DEV thật: có giới hạn tần suất và từ chối thân yêu cầu quá lớn | Máy chủ DEV thật. | 1. Đọc header X-RateLimit-* của GET<br>2. POST /orders với thân 2 MB (không có khóa hợp lệ nên chắc chắn bị từ chối) | Có X-RateLimit-Limit/Remaining; thân quá lớn bị từ chối bằng 4xx (413/400/422/428), không 5xx, không treo. | `[x] PASS` |
| TC_SEC_014 | Security | Negative | Dò SĐT khi tra cứu đơn (Brute Force), khóa tạm, nhật ký kiểm toán | Cần API tra cứu đơn (P4) chạy trên máy chủ. | 1. Gửi 50 lần tra cứu sai SĐT cho cùng một mã đơn<br>2. Kiểm tra bị chặn 429 và có ghi nhật ký<br>3. Kiểm tra thông báo đúng/sai không phân biệt | Bị giới hạn sau vài lần sai; không phân biệt "sai mã" với "sai SĐT"; có Audit Log. | `[ ] BLOCKED` |
| TC_SEC_015 | Security | Negative | Đăng nhập, JWT/Refresh Token, phân quyền RBAC, Session Fixation, CSRF | Mini App công khai: không đăng nhập, không cookie phiên, không vai trò. | — | — | `N/A` |

<details><summary>Bằng chứng / số đo của lớp này</summary>

- **TC_SEC_017** (PASS): tên "An Bình Lê", địa chỉ và ghi chú sạch
- **TC_SEC_018** (PASS): 7 đường dẫn xấu: 0 lỗi JavaScript, 0 lời gọi API đơn hàng, tham số dài nhất 100
- **TC_SEC_019** (PASS): 3 màn mở bình thường; tên khôi phục: (bỏ qua bản lưu)
- **TC_SEC_001** (PASS): 4 chuỗi × 3 đường dẫn + ô tìm kiếm: hiện dạng chữ, không chạy mã
- **TC_SEC_002** (PASS): danh sách, chi tiết, giỏ: dữ liệu độc hại hiện dạng chữ, 0 liên kết javascript:
- **TC_SEC_003** (PASS): PV-000001: ô tên còn "An img src x onerror window xss 1"; địa chỉ "Địa chỉ chỉ gồm chữ, số và các dấu . , / - ( ) : #"; ghi chú bị chặn
- **TC_SEC_004** (PASS): 174 tệp nguồn: 0 lần dùng
- **TC_SEC_005** (PASS): 15 URL, 38 dòng console, bộ nhớ máy: không có PII
- **TC_SEC_006** (PASS): 4 mã đơn đoán mò: chỉ hiện form tra cứu, không lộ dữ liệu
- **TC_SEC_007** (PASS): 82 tệp build + 3 tệp .env: không có bí mật, không có .map
- **TC_SEC_008** (PASS): liên kết ngoài đều có rel noopener; 4 URL chuyển hướng giả không rời app
- **TC_SEC_009** (PASS): HSTS max-age=31536000; includeSubDomains; nosniff; X-Frame-Options DENY; nguồn lạ không được phép
- **TC_SEC_010** (PASS): 21 yêu cầu: 200/404; không 500, không lộ lỗi SQL, không trễ bất thường
- **TC_SEC_011** (FAIL): Máy chủ lộ phiên bản: nginx/1.28.3 (Ubuntu). Cách sửa (DEV backend): thêm "server_tokens off;" vào khối http của nginx rồi reload.
- **TC_SEC_012** (PASS): high 0, critical 0, moderate 0, low 0
- **TC_SEC_016** (PASS): npm audit: 0 critical, 3 high, 6 moderate, 1 low trong 682 gói. Mọi mục high đều thuộc ngoại lệ đã ghi nhận: tar@7.5.24 (high). Lý do ở scripts/qa/audit-exceptions.json.
- **TC_SEC_013** (PASS): GET giới hạn 180/cửa sổ; thân 2 MB → 428 sau 42ms
- **TC_SEC_014** (BLOCKED): API tra cứu đơn (P4) chưa có trên máy chủ DEV (404) và không có quyền đọc nhật ký máy chủ. Phía app đã kiểm ở TC_BL_015 và TC_SEC_006.
- **TC_SEC_015** (N/A): Không áp dụng: app không có đăng nhập/phiên/cookie (xác nhận ở TC_HA_001), nên không có bề mặt cho JWT, RBAC, Session Fixation hay CSRF dựa trên cookie.

</details>

### 7. Performance

| Test ID | Tầng hệ thống | Phân loại | Tên kịch bản | Điều kiện & Dữ liệu mẫu | Các bước thực hiện | Kết quả mong đợi | Trạng thái |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| TC_PERF_001 | Performance | Edge | Khởi động lạnh trên máy yếu (CPU chậm 4 lần) | Bản build production, bộ nhớ đệm trống, CPU giả lập chậm 4 lần (cỡ máy Android phổ thông). | 1. Mở /home lần đầu<br>2. Đo thời điểm khung app hiện và thời điểm có sản phẩm | Khung app hiện dưới 2,5 giây; sản phẩm đầu tiên dưới 4 giây. | `[x] PASS` |
| TC_PERF_002 | Performance | Edge | Ngân sách dung lượng gói phát hành | Bản build production. | 1. Đo JS khởi động, CSS (nén gzip), ảnh lớn nhất, số phông, tổng gói | JS khởi động ≤ 150 kB gzip; CSS ≤ 150 kB gzip; ảnh lớn nhất ≤ 150 kB; ≤ 5 khai báo phông, nguồn đầu đều là woff2; tổng gói ≤ 3 MB. | `[x] PASS` |
| TC_PERF_003 | Performance | Edge | Bố cục không nhảy khi tải (CLS) | Bản build production, điện thoại 390px. | 1. Mở trang chủ, danh sách, chi tiết<br>2. Cộng dồn layout-shift không do người dùng trong 3 giây sau khi tải | CLS mỗi màn dưới 0,1. | `[x] PASS` |
| TC_PERF_004 | Performance | Positive | Ảnh ngoài màn hình tải lười, giải mã không chặn | Danh sách 12 sản phẩm trên điện thoại. | 1. Mở danh sách<br>2. Đọc thuộc tính loading/decoding của ảnh dưới màn hình đầu | Mọi ảnh sản phẩm dưới màn hình đầu có loading=lazy; ảnh chưa tải xong có decoding=async (ảnh đã có sẵn thì vẽ ngay, khỏi chớp trắng); ô ảnh giữ chỗ sẵn (cao > 0) trước khi ảnh về. | `[x] PASS` |
| TC_PERF_005 | Performance | Edge | Danh sách dài 300 sản phẩm: cuộn tải thêm, DOM không phình | Máy chủ trả 300 sản phẩm, 20 sản phẩm mỗi trang (con trỏ); danh sách từ 80 sản phẩm chuyển sang lưới ảo hóa. | 1. Mở danh sách<br>2. Cuộn xuống cuối, bấm Xem thêm sản phẩm 10 lần (220 sản phẩm)<br>3. Đếm thẻ trong DOM và số lần gọi API | Mỗi trang gọi đúng 1 lần, không trùng con trỏ; số thẻ thật trong DOM ≤ 120 (ảo hóa) dù đã tải hơn 200 sản phẩm. | `[x] PASS` |
| TC_PERF_006 | Performance | Edge | Không rò bộ nhớ khi đi lại nhiều lần (Memory Leak) | Bản build production. | 1. Lặp 14 vòng: danh sách → chi tiết → quay lại → trang chủ<br>2. Sau vòng 4 và vòng 14: ép thu gom rác, đo heap và số nút DOM | Heap tăng không quá 6 MB và số nút DOM tăng không quá 20% giữa vòng 4 và vòng 14. | `[x] PASS` |
| TC_PERF_007 | Performance | Edge | Tiết kiệm yêu cầu: không gọi trùng, ô tìm kiếm có debounce | Bộ nối HTTP thật của app, máy chủ giả lập ghi lại mọi lần gọi. | 1. Mở trang chủ, đếm lần gọi API và lần gọi trùng URL<br>2. Gõ nhanh 11 ký tự vào ô tìm kiếm | Trang chủ gọi ≤ 9 API, cộng thông số của từng banner (≤ 4, đọc trước để banner nào cũng đủ thông số khi vuốt tới); không URL nào bị gọi quá 1 lần; 11 ký tự gõ liền chỉ sinh ≤ 2 lần tìm. | `[x] PASS` |
| TC_PERF_008 | Performance | Positive | Máy chủ DEV thật: nén phản hồi, dung lượng và độ trễ | Máy chủ DEV thật, chỉ đọc. Đo từ máy kiểm thử ở nước ngoài qua proxy nên độ trễ cao hơn thực tế trong nước. | 1. GET /home, /products?limit=20 có Accept-Encoding gzip<br>2. Gọi /products 5 lần, lấy trung vị thời gian tới byte đầu | Có nén gzip/br; /home ≤ 400 kB sau giải nén; trung vị TTFB dưới 3 giây (ngưỡng nới vì đo từ xa). | `[x] PASS` |
| TC_PERF_009 | Performance | Edge | Tải lớn phía máy chủ: Load/Stress/Spike Test, N+1 Query, Connection Pool | Cần môi trường staging riêng và sự đồng ý của chủ hệ thống; kịch bản k6 có sẵn ở scripts/qa/load/k6-catalogue.js. | 1. Chạy k6 tăng dần tới 500 người dùng đồng thời trong 10 phút<br>2. Spike 0 → 500 trong 10 giây<br>3. Bật slow query log, đếm truy vấn cho 1 lần GET /products (N+1 Query)<br>4. Theo dõi Connection Pool và hàng đợi | p95 dưới 800ms, lỗi dưới 1%; không truy vấn N+1; pool không cạn; hệ thống tự hồi sau spike. | `[ ] BLOCKED` |

<details><summary>Bằng chứng / số đo của lớp này</summary>

- **TC_PERF_001** (PASS): trung vị 3 lần: khung app 2127ms, sản phẩm 2430ms
- **TC_PERF_002** (PASS): JS khởi động 140 kB gzip, CSS 107 kB gzip, ảnh lớn nhất 72 kB, 4 @font-face đều woff2, tổng 2339 kB
- **TC_PERF_003** (PASS): /home 0.000; /products 0.000; /products/dev-preview-dczc02-26 0.000
- **TC_PERF_004** (PASS): 12 ảnh: 8 ảnh dưới màn hình đều lazy, decoding=async, ô ảnh giữ chỗ
- **TC_PERF_005** (PASS): tải 220 sản phẩm bằng 11 lần gọi không trùng; DOM giữ 18 thẻ
- **TC_PERF_006** (PASS): heap 7.1 → 7.1 MB (+0.0 MB); nút DOM 1343 → 1355
- **TC_PERF_007** (PASS): trang chủ 13 lần gọi (4 là thông số banner), 0 trùng; gõ 11 ký tự → 1 lần tìm
- **TC_PERF_008** (PASS): nén gzip; /home 69 kB (đã giải nén); TTFB /products trung vị 182ms, chậm nhất 200ms (đo từ xa, chỉ để tham khảo)
- **TC_PERF_009** (BLOCKED): Không chạy thử tải lên máy chủ DEV dùng chung khi chưa có sự đồng ý (có thể làm sập môi trường của đội khác) và không có quyền xem CSDL. Đã chuẩn bị kịch bản k6 để DEV chạy trên staging.

</details>

### 8. Server & Infrastructure

| Test ID | Tầng hệ thống | Phân loại | Tên kịch bản | Điều kiện & Dữ liệu mẫu | Các bước thực hiện | Kết quả mong đợi | Trạng thái |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| TC_INFRA_001 | Infrastructure | Positive | Máy chủ DEV thật: điểm kiểm tra sức khỏe ổn định | Máy chủ DEV thật. | 1. Gọi /health/version 5 lần liên tiếp | Cả 5 lần trả 200, status OK, có contract_version, không ở chế độ bảo trì. | `[x] PASS` |
| TC_INFRA_002 | Infrastructure | Negative | Máy chủ sập hoàn toàn (503): app báo lỗi tử tế và tự phục hồi | Mọi API trả 503 kèm trang HTML của gateway. | 1. Mở app khi máy chủ sập<br>2. Máy chủ hoạt động lại, bấm Thử lại | Không trắng trang: có khung app, thông báo dễ hiểu, nút Thử lại; sau khi phục hồi bấm Thử lại là dùng được, không cần tải lại app. | `[x] PASS` |
| TC_INFRA_003 | Infrastructure | Negative | Máy chủ bật bảo trì / tắt tính năng đặt hàng giữa phiên | Khách đang ở bước Xác nhận thì máy chủ trả 503 FEATURE_DISABLED cho POST /orders. | 1. Bấm Đặt hàng<br>2. Đọc thông báo và lối đi tiếp | Báo đặt hàng trực tuyến tạm dừng, đưa nút Gửi yêu cầu tư vấn; giỏ giữ nguyên; không tạo đơn. | `[x] PASS` |
| TC_INFRA_004 | Infrastructure | Edge | Tài nguyên máy chủ: CPU/RAM/ổ đĩa, log rotation, sao lưu, cron, giám sát | Cần quyền SSH/giám sát máy chủ. | 1. Làm đầy ổ đĩa log → dịch vụ còn chạy?<br>2. Giết tiến trình API → tự khởi động lại?<br>3. Khôi phục bản sao lưu đêm qua<br>4. Kiểm tra cảnh báo khi CPU > 85%, 5xx > 1% | Dịch vụ tự hồi, log được xoay vòng, sao lưu khôi phục được, có cảnh báo. | `[ ] BLOCKED` |

<details><summary>Bằng chứng / số đo của lớp này</summary>

- **TC_INFRA_001** (PASS): 5/5 lần OK; contract_version 1.2.0
- **TC_INFRA_002** (PASS): sập: "Chưa tải được nội dung" + nút Thử lại; phục hồi: nội dung hiện lại không cần tải lại app [đạt ở lần chạy lại; lần đầu trượt: locator.click: Timeout 60000ms exceeded. ⏎ Call log: ⏎ [2m  - waiting for getByRole('button', { name: /Thử lại/ }).first()[22m ⏎ [2m    - locator resolved to]
- **TC_INFRA_003** (PASS): "Đặt hàng trực tuyến đang tạm dừng. Bạn có thể gửi yêu cầu tư vấn với các sản phẩm đã chọn." + nút Gửi yêu cầu tư vấn; giỏ còn nguyên
- **TC_INFRA_004** (BLOCKED): Không có quyền SSH/giám sát máy chủ DEV từ môi trường này. Bàn giao DEV/vận hành chạy.

</details>

### 9. Load Balancing & HA

| Test ID | Tầng hệ thống | Phân loại | Tên kịch bản | Điều kiện & Dữ liệu mẫu | Các bước thực hiện | Kết quả mong đợi | Trạng thái |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| TC_HA_001 | Load Balancing/HA | Positive | App không giữ phiên phía máy chủ (không cần Sticky Session) | Đi hết luồng đặt hàng qua bộ nối HTTP thật. | 1. Đặt một đơn<br>2. Quét cookie của trang và header Cookie/Authorization của mọi yêu cầu API<br>3. Kiểm tra máy chủ thật có Set-Cookie không | Không cookie, không token phiên: mọi yêu cầu độc lập, nút nào của cụm máy chủ cũng xử lý được. | `[x] PASS` |
| TC_HA_002 | Load Balancing/HA | Negative | Failover giữa chừng: nút A đã tạo đơn nhưng mất phản hồi, thử lại sang nút B | POST /orders lần đầu: máy chủ tạo đơn xong thì gateway trả 502. Lần hai tới nút khác, cùng Idempotency-Key. | 1. Bấm Đặt hàng (nhận 502)<br>2. Bấm Thử lại | Lần hai nhận bản phát lại (idempotent replay) của đúng đơn đó: app báo thành công một lần, máy chủ chỉ có 1 đơn. | `[x] PASS` |
| TC_HA_003 | Load Balancing/HA | Positive | Máy chủ DEV thật: các lần gọi liên tiếp trả dữ liệu nhất quán (không lệch phiên bản giữa các nút) | Máy chủ DEV thật, chỉ đọc. | 1. Gọi /health/version và /products?limit=5 sáu lần liên tiếp<br>2. So contract_version, tổng số sản phẩm và thứ tự | Sáu lần giống hệt nhau. | `[x] PASS` |
| TC_HA_004 | Load Balancing/HA | Edge | Cân bằng tải và dự phòng: tắt một nút, Sticky Session, failover CSDL, phát hành không gián đoạn | Cần quyền điều khiển Load Balancer và cụm máy chủ. | 1. Tắt 1 trong N nút khi đang có tải → tỉ lệ lỗi?<br>2. Health check loại nút lỗi trong bao lâu?<br>3. Chuyển CSDL sang bản dự phòng → mất bao nhiêu giao dịch?<br>4. Phát hành cuốn chiếu khi đang có đơn đang gửi | Lỗi dưới 1% khi mất một nút; nút lỗi bị loại trong 10 giây; không mất đơn; phát hành không làm rớt yêu cầu đang xử lý. | `[ ] BLOCKED` |

<details><summary>Bằng chứng / số đo của lớp này</summary>

- **TC_HA_001** (PASS): 15 yêu cầu API: 0 cookie, 0 token phiên; máy chủ thật không Set-Cookie
- **TC_HA_002** (PASS): 502 sau khi đã ghi → thử lại nhận phát lại PV-QA-00001; 1 đơn duy nhất
- **TC_HA_003** (PASS): 6/6 lần giống nhau: contract_version 1.2.0, 933 sản phẩm, cùng thứ tự
- **TC_HA_004** (BLOCKED): Không có quyền vào Load Balancer/cụm máy chủ. Phía app đã chứng minh chịu được failover (TC_HA_001, TC_HA_002, TC_API_002). Bàn giao DEV/vận hành diễn tập.

</details>

