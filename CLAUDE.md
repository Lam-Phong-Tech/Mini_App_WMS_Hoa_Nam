# Hoa Nam Tools — Zalo Mini App (nhánh `mini_product`)

**Tiếp nhận từ phiên khác? Đọc `docs/BAN_GIAO.md`: đang chờ gì, việc kế tiếp, cách đưa bản lên Zalo.**

Ngữ cảnh làm việc để phiên Claude Code mới tiếp tục được. Trả lời người dùng bằng **tiếng Việt**. Tệp này ghi **hiện trạng**; lịch sử từng đợt (đợt 1 đến vòng 38, nhiều chi tiết đã bị thay) ở `docs/LICH_SU_GIAO_DIEN.md`, chỉ mở khi cần biết vì sao một quyết định cũ ra đời.

## Dự án
- Zalo Mini App bán dụng cụ (catalogue + đặt hàng) cho Hoa Nam. React 18, TypeScript, Vite 6, zmp-ui, zmp-sdk, SCSS, Vitest 5 (cần Node ≥ 22.12). Chỉ chạy trên điện thoại và máy tính bảng.
- Người dùng được phép cập nhật và ghi đè nhánh `mini_product`. Không tạo PR nếu không được yêu cầu.
- Giữ thương hiệu "hoanam." (navy `#0b4f6e`, xanh `#1186b4`, chấm cam chỉ ở logo). Không bịa đánh giá, đếm ngược, "sắp hết hàng", "đã bán", chính sách bảo hành, thông số.

## Nghiệp vụ đã chốt
- Đặt hàng tính theo **chiếc**; **thùng** chỉ là quy đổi hiển thị (giá sỉ theo bậc thùng). Trong giỏ đếm "chiếc", trong đơn đếm "sản phẩm" (số loại).
- **Khách chốt 27/12/2026, không hỏi lại**: hiện **số lượng còn** ("Còn 48 chiếc", cộng **cả hai kho**, một Mini App chung); hết thì ghi "Đặt trước"; **giá công khai** ở mọi nơi, kể cả khi chưa bật đặt hàng. Máy chủ chưa gửi `stock_quantity` thì chỉ ghi "Sẵn hàng", không đoán số. Gặp điều chưa rõ thì tra tài liệu trong `docs/orders` trước khi hỏi chủ dự án.
- **Chủ dự án chọn 29/12/2026**: đơn từ **50.000.000 ₫** (tiền hàng sau giảm giá, chưa gồm phí giao; đúng 50 triệu cũng tính) **vẫn gửi được, không chặn**; mọi màn ghi Hoa Nam gọi chốt thanh toán, không ghi "Chưa cần trả trước" hay "khi nhận hàng". Mỗi đơn tối đa **50 loại**; yêu cầu tư vấn vẫn 20. Cả hai mức máy chủ gửi được trong P1.
- Hàng hết: cho **đặt trước** (đăng ký, chưa cần trả tiền). Hàng "Liên hệ báo giá" vẫn cho vào giỏ, mọi chỗ có tiền ghi "Chờ báo giá", không bao giờ hiện "0 ₫".
- Backend chưa có API đặt hàng: app chạy trên **mock sát nghiệp vụ** (`src/services/dev-mock-commerce.ts`, lưu localStorage, không gửi về Hoa Nam). Tài liệu cho DEV backend: `docs/orders/API_CONTRACT_PV_ORDERS.md`, `API_BO_SUNG_MOCK.md`, `LUAT_NHAP_LIEU.md`; phân tích `PHAN_TICH_DAT_HANG_PV.md`.
- Hai số liên hệ dự phòng trong `config/floating-support.ts` (hotline 098 636 6675, `zalo.me/0983154255`) người dùng đã xác nhận. **Địa chỉ cửa hàng trong mock là địa chỉ mẫu (Chợ Bến Thành)**, phải thay bằng địa chỉ thật trước khi gửi Zalo duyệt.

## Máy thật trong Zalo (đo từ ảnh chụp máy của người dùng)
- Vùng app **384 × 785**, cỡ chữ hệ thống **115%**, viên nút "⋯ ✕" của Zalo 87 × 33px cách trên 3px, phải 6px, tâm ở 20px. Không đặt gì đứng yên trong 106 × 44px góc trên phải (nội dung cuộn qua chỉ cần dừng ở mép đầu trang 40px).
- **Android phóng mọi font-size theo cỡ chữ của máy nhưng KHÔNG phóng px và cũng KHÔNG phóng `em` của khung.** Khung phải nở theo chữ thì viết `#{em(6)}` (hàm ở đầu `order-preview.scss`, nhân với `--em-fit` do `src/config/text-scale.ts` đo lúc mở app), không viết `6em`; giãn dòng viết số không đơn vị. `text-scale.test.ts` khóa luật này. Máy để chữ rất to thì `<html data-tight-text>`.
- Giả lập đúng như máy thật: `scripts/qa/text-zoom.cjs` (`textZoom(1.15)` chạy trong trang). Màn mới phải thử 100, 115, 130, 150, 200%, bề ngang 320 / 360 / 384 và máy bảng 820 / 1280.
- Zalo **không dùng `index.html` của app**; tệp trong `public/` tính theo vị trí tệp mã (`resolvePackagedAsset`). Nút bánh răng xám trên bản Testing do Zalo chèn. Màn chờ của Zalo lấy từ hồ sơ Mini App (tệp để tải lên: `docs/brand/hoanam-icon-512.png`).

## Quyết định giao diện đang có hiệu lực
- **"Showroom sáng"**: nền trắng, sản phẩm nằm trên ô "studio" xám nhạt; nền tối chỉ ở banner trang chủ, sân khấu Danh mục, Hỗ trợ và ảnh trang chi tiết. Logo luôn ở giữa đầu trang.
- Mỗi màn **một** nút chính navy đặc; nút phụ trắng viền navy (`order-button--secondary`); liên kết chữ `.stage-link`; viên đang chọn nền mực, chưa chọn nền `--st-quiet`. Đỏ chỉ cho giảm giá và nút xác nhận hủy. Không nút vàng, cam, xanh lá.
- Dòng sản phẩm: ảnh trên ô studio, tên đậm, mã ngay dưới tên, giá các thẻ cùng hàng thẳng nhau; tên tối đa 3 dòng. Ngăn mục bằng đường mảnh, không lồng khung trong khung; dùng dấu phẩy hoặc xuống dòng, không dùng "·".
- Chữ ≥ 13px, ô nhập ≥ 16px, vùng chạm ≥ 44px, tương phản ≥ 4,5:1.
- Thanh menu dưới: bật đặt hàng 4 mục (Trang chủ, Danh mục, Giỏ hàng, Hỗ trợ), chưa bật 3 mục. Hiện ở mọi màn mua hàng; dải mất mạng và giỏ thu nhỏ là hai hàng của chính thanh này. Ẩn khi mở form gửi yêu cầu và khi bàn phím mở.
- Đặt hàng **một màn** (`/cart` và `/checkout` cùng mở `OrderCartPage`): người nhận, thời gian, mã giảm giá là từng dòng, bấm mở tấm trượt. Nút "Đặt hàng" dùng `aria-disabled` để bấm vào vẫn đưa khách tới chỗ còn thiếu.
- Thêm vào giỏ không bật thông báo: thẻ đổi thành bộ − số +, nút ở chi tiết đổi thành "Đã thêm". Xóa khỏi giỏ có "Hoàn tác".
- Ngày nhận "Thứ Bảy 26/12", mốc giờ "25/12/2026, 08:43", số máy "0901 234 567" (`formatLocalPhone`), tiền "1.290.000 ₫", "Đến 08/01". Lỗi bắt buộc viết "Vui lòng nhập…". Nói "điện thoại này", "bạn". Tên riêng và số kèm đơn vị không gãy dòng (`keepNames`, `keepUnits`, `formatSpecText`).
- **Câu bị bộ nghiệm thu khóa, không đổi**: "Đã hiển thị x / y sản phẩm", "Chọn sản phẩm để gửi cùng yêu cầu của bạn.", "Danh sách chỉ lưu trên máy này", tên tấm "Thêm sản phẩm so sánh", "Ngoài giờ, mở lại …", "Đang làm việc, đến …".

## Cấu trúc giao diện
- `components/app-shell.tsx`: khung mọi màn (đầu trang, tiêu đề, thanh menu, mất mạng, tiện ích, nơi đặt tấm trượt). `useHeaderTone` đổi đầu trang sáng/tối theo nền phía sau.
- `components/bottom-sheet.tsx`: **mọi** tấm trượt (menu, lọc, người nhận, tỉnh/phường, mã giảm giá, hủy đơn…). Nút Back của máy đóng tấm trước (`motion/back-guard.ts`; đóng tấm có `history.back()` bất đồng bộ).
- `components/auto-carousel.tsx`: **mọi** carousel (Swiper lõi, tải sau; tự chạy khi hiện từ nửa khung, có nút tạm dừng, dừng khi giảm chuyển động). `ProductRail` là hàng thẻ 2–3 sản phẩm.
- `catalogue/product-card.tsx`, `order-controls.tsx` (nút thêm, bộ − số +, khối mua, thanh mua), `chip-choice.tsx`, `count-badge.tsx` (9+/99+), `system-state-panel.tsx` (mất mạng, bảo trì, lỗi; **không có** kiểu "đang tải"), `catalogue-feedback.tsx` và `home-waiting.tsx` (khung chờ đúng chỗ, đúng cỡ).
- Khởi động: `/` chuyển thẳng sang `/home` (`useRedirect`), `HomeWaiting` là khung chờ; `expectsOrdering()` nhớ lần trước cửa hàng có mở đặt hàng để thanh menu đủ mục ngay từ khung đầu.
- `motion/nav.ts`: mọi trang dùng `useNavigate` ở đây (View Transitions), `useBack(fallback)`, `useReplaceSearch`, `useRedirect`. Framer Motion chỉ `domAnimation` (không `drag`, `layout`, `layoutId`); ảnh bay vào giỏ dùng Web Animations (`motion/fly-to-cart.ts`), không còn GSAP; Lenis chỉ trên máy có chuột.
- `validation/text-input.ts`: giới hạn và luật cho mọi ô nhập và mọi giá trị từ ngoài (URL, bộ nhớ máy, Zalo, mã quét). Ô mới phải có `maxLength` từ `INPUT_LIMITS`. Họ tên chỉ chữ, số, dấu cách.
- Lỗi đặt hàng: `getLineErrors` đưa lỗi máy chủ về đúng dòng hàng, `classifyOrderFailure` chọn câu và nút. `formatRetryWait` cho lỗi 429.
- Thông báo ngắn: `useAppSnackbar` (tự đứng trên thanh đáy đang hiện), `type: "default", icon: false`.

## Vòng 42 (bản thử Zalo 85, 2026-12-29): đơn từ 50 triệu và 50 loại mỗi đơn
- Một luật duy nhất: `needsPaymentCall({ subtotal, discount }, from)` trong `order-service.ts`; mức từ P1 `confirm_payment_from` (thiếu là 50 triệu, `null` là không áp dụng). Sau khi đặt thì theo `payment_to_confirm` của đơn; câu ở chi tiết đơn là `describePayment`.
- Tra nhiều sản phẩm đi qua `services/product-lookup.ts`: `lookupProducts` chia lượt 50 mã (máy chủ không nhận hơn), `mapInBatches` đọc chi tiết từng nhóm 10. Không gọi thẳng `getProductsByIds` với danh sách dài.
- Ca hồi quy: TC_BL_005, TC_BL_043, TC_BL_044.

## Vòng 41 (bản thử Zalo 84, 2026-12-27): số lượng còn, giá công khai, hiệu ứng giỏ, đợt tester thứ hai
Ca hồi quy: `scripts/qa/cases-request.cjs`; lỗi 61 đến 69 trong báo cáo kiểm thử.
- **Số còn**: `stock` nằm trong `Sellable` và `CartLine`; giới hạn đặt luôn lấy từ `getMaxQuantity(stock)`, câu giải thích từ `describeCartLimit`, nhãn từ `getStockLabel`. Kho bớt hàng thì không tự giảm số của khách: dòng báo "Kho chỉ còn X chiếc" kèm nút "Lấy X chiếc".
- **Nhiều mã cùng dòng**: `variants[]` của máy chủ thật là các **sản phẩm khác**. Chọn mã qua `pickVariant` (không lấy phần tử đầu), đổi mã là mở trang của mã đó và giữ số lượng; mã `is_sibling` không mượn giá, tồn, tình trạng của trang đang mở.
- **Hiệu ứng giỏ**: máy nhấc lên từ đúng ảnh, bay một đường cong rồi rơi vào giỏ trong 480–700 ms; số trên tab và giỏ thu nhỏ cùng đổi lúc chạm (`useLandedCount`). Đừng đọc số giỏ ngay sau cú bấm trong ca kiểm thử, phải chờ.
- **Đầu trang 40px**, biểu tượng 22px không nền, tâm 20px; dải tải lại nằm **phía trên** đầu trang (`topStrip`).
- **Trang chủ nhẹ hơn**: lưới “Tất cả sản phẩm” đi qua `GrowingProductGrid` (lượt đầu một hàng, các khung hình sau dựng dần). Thêm dòng vào thẻ sản phẩm thì đo lại TC_UI_045.
- `--hn-vh` (`config/stable-viewport.ts`): 1% chiều cao màn không tính bàn phím; khối ảnh dùng biến này để không co khi bàn phím mở.
- Ca kiểm thử cần máy chủ không công bố số còn thì mở phiên với `stockUnknown: true`.

## Vòng 40 (2026-12-27): lỗi tester trên iPhone và đợt tự rà soát
Chi tiết ở `docs/qa/BAO_CAO_KIEM_THU.md` mục 4, lỗi 45 đến 60; ca hồi quy: `scripts/qa/cases-tester.cjs`, `cases-sweep.cjs`.
- Tâm logo ở 20px, trùng viên nút Zalo. Màu thanh trạng thái gửi qua `startNativeChrome` (gửi lại nhiều lần vì iOS bỏ qua lệnh quá sớm).
- **Kéo để tải lại** có dải riêng, chỉ nhận kéo dọc (`getPullAxis`).
- **iPhone mở bàn phím thì đẩy khung nhìn, không co trang**: tấm trượt dùng `--sheet-top` và `--sheet-keyboard`. Ô nằm trong thanh dính đáy thì không tự cuộn. Muốn bật bàn phím từ mã phải chọn ô ngay trong cú chạm.
- **Ô tìm mới** phải trải `SEARCH_FIELD_PROPS` (test khóa).
- **Đơn chưa rõ kết quả**: `order/open-order.ts` giữ khóa chống trùng 24 giờ, không giữ thông tin cá nhân. Gửi đơn đi qua `keys.getAttempt`, không tự dựng payload khác cho cùng khóa.
- **Dữ liệu mẫu trong Zalo**: không điền tên, số mẫu; việc nào không làm được thì ẩn, không báo thành công.
- **Hàng thẻ** (`auto-carousel`): chỉ bớt lượt lặp khi khung đổi bề rộng thật. Bớt trong `resize` lúc Swiper vừa dựng là vòng lặp vô tận, treo trang.
- Tên mục thống nhất “Sản phẩm đã xem”. Ảnh mẫu bộ cờ lê là `D051612B`.

## Vòng 39: những thứ mới, đọc trước khi sửa (bản thử Zalo 83, 2026-12-25)
Người dùng báo "còn rất nhiều lỗi lặt vặt"; cả app được rà lại bằng ảnh chụp, bộ dò và chạy thử từng luồng trên năm cỡ máy, sửa tận gốc. Danh sách lỗi: `docs/qa/BAO_CAO_KIEM_THU.md` mục 4 (từ lỗi 32); ca hồi quy: `scripts/qa/cases-flow.cjs`.
- **Chừa đáy trang** chỉ bằng `--content-end` trên `.hn-content`, không đặt `padding-bottom`.
- **Không trắng màn**: màn và khối tải sau đi qua `lazyPart` / `PartBoundary` (`components/lazy-part.tsx`), tải hỏng thì có nút Thử lại. `/home` hỏng chỉ trang chủ báo lỗi; `/config` hỏng thì dùng bản đã lưu (`state/stored-config.ts`, `getShownBootstrap`). Màn chạy được khi mất mạng đặt `worksOffline` cho `AppShell`. Giỏ và đơn khi chưa có đặt hàng: `OrderingUnavailable`.
- **Chạm đúp**: `motion/tap-guard.ts` bỏ cú chạm thứ hai nếu rơi vào nút *khác* trong 450 ms và 32 px.
- **Danh sách**: từ 80 dòng dùng `VirtualRows` (chiều cao dòng ở `row-heights.ts`), quay lại đứng đúng chỗ nhờ `data-card={product_id}`, hàng ngang nhớ chỗ bằng `useRailMemory`. Lọc tình trạng dùng `useStockFilter`; đổi bộ lọc giữ kết quả cũ tới khi có kết quả mới (`useHeldResults`).
- **Sản phẩm có phiên bản**: phiên bản nằm trong URL (`?variant_id=`), theo sang giỏ, form đặt trước và nút Back.
- **Đặt hàng**: khung giờ theo giờ mở cửa (`getTimeSlots`), giữ nguyên ý khách muốn (`WantedTime`) khi đổi cách nhận; mã miễn phí ship (`isShippingVoucher`) hết cần thì tự gỡ kèm lời giải thích, không chặn đơn. `describeReorder` nói đúng số món đã thêm; `normalizeOrderCode` nhận mã viết liền, chữ thường.
- **Chữ**: tiêu đề màn và tấm trượt đi qua `keepWords`, tên sản phẩm và câu từ máy chủ qua `keepUnits`, thông số dài qua `breakable`; vì vậy chuỗi có dấu cách cứng, test so chữ phải chấp nhận. Đơn giá viết "190.000 ₫/chiếc".
- **Trang chủ, Danh mục**: `getHeroSlides` không cho hai banner trùng câu; sân khấu cao cố định bằng `--stage-h`, khung chờ dùng cùng biến; ảnh chưa tách nền nằm trong khung trắng, chữ không chạy xuống dưới khung. Ảnh thiếu dùng một luật `.public-image--fallback`.
- **So sánh**: chọn máy bằng `ModelPicker` (có tìm, tải thêm). `catalogue/product-highlights.ts` tách mô tả dài thành gạch đầu dòng.
- **Bẫy**: lưới có `min-width: min-content` bỏ qua con `min-width: 0`, dùng `display: block`.
- **Dữ liệu cần DEV sửa**: máy dùng pin ghi "Tiết kiệm nhiên liệu"; ảnh gốc quá nhỏ ở DCPB298S, DCPL16-162S, DCPB356. Ảnh mẫu mờ: `DJZ03-6.webp` (máy chủ không có ảnh nét hơn).

## Quy ước CSS
- Mọi CSS của app ở `src/css/order-preview.scss`, chia mục, **mỗi thành phần một lớp, viết ở một chỗ**; sửa đúng chỗ đó, không chồng thêm luật ở cuối tệp. Không thêm tệp CSS (có test khóa danh sách), không sửa `uat-*.scss`, `app.scss`, `hoa-nam-theme.scss`.
- Tiền tố `.hn-shell.hn-theme.hn-stage`; riêng thanh menu dưới nằm ngoài `.hn-shell` nên bắt đầu bằng `.hn-page`. Biến màu `--st-*`, lề `--hn-gutter`, chiều cao đo được `--hn-tabbar-h`, `--hn-buybar-h`, `--hn-toast-bottom` đặt trên `.hn-page`.
- Mốc bề rộng chỉ dùng 359, 600, 700, 701, 1000 (test `tablet-27`). Lưới sản phẩm 2 / 3 / 4 cột.
- Bẫy đã gặp: `.cha > & {}` dưới bộ chọn dài biên dịch sai, viết luật riêng; `uat-reference.scss` ép `flex-direction: column` cho `.system-state__actions`; `text-wrap` dạng rút gọn đặt lại `nowrap`, dùng `text-wrap-style`; không đặt `container-type` trên `.hn-page` / `.hn-content` (thanh cố định nằm trong); `subgrid` cần `overflow-anchor: none`; không `filter: drop-shadow` cho ảnh có nền; không `animation-fill-mode: both` ở khối bọc trang.
- `postcss.config.js` bọc mọi `:hover` vào `@media (hover: hover)` và bỏ luật nhắm vào lớp không còn trong mã; lớp ghép động phải có phần đầu chứa `--` hoặc `is-` viết trong mẫu chuỗi. Đổi tên lớp trong TSX mà quên CSS thì luật biến mất ở bản phát hành.
- Ngân sách: CSS ≤ 150 kB gzip (hiện khoảng 107), JS khởi động ≤ 150 kB.

## Quy ước mã khác
- `useOrderCart()` trả `null` khi tắt đặt hàng. zmp-sdk chỉ nạp qua `src/services/zalo-runtime.ts`.
- Ảnh trong `public/` dùng `import.meta.env.DEV ? "/x" : \`${import.meta.env.BASE_URL}x\``.
- Vitest chạy môi trường node (không jsdom): test thuần hoặc `renderToStaticMarkup`.
- `overrides` trong `package.json` (vite cho `zmp-vite-plugin`, axios, basic-ftp) phải giữ; không ép `tar` lên 8, không lên vite 7 khi `zmp-vite-plugin` chưa hỗ trợ.

## Lệnh
- Kiểm tra: `npm run typecheck`, `npm run lint`, `npm test`.
- Xem trên trình duyệt: `npm run start:order-preview` (cổng 3153).
- Kiểm thử hệ thống: `npm run qa:system` (Playwright + axe-core qua `NODE_PATH`, chạy được trên Windows; `--only=UI,BL`, `--id=TC_…`, `--pool=2`, `QA_PORT_BASE=4200` để chạy hai lượt cùng lúc; máy bận: `--pool=1 --min-free=1000 --slow=2`, bị tắt ngang: thêm `--resume`). Bốn môi trường `mock`, `http`, `dist`, `catalogue`. Chỉ lần chạy đầy đủ mới ghi lại bảng trong `docs/qa/BAO_CAO_KIEM_THU.md`; mục 1 và 4 của báo cáo sửa tay. Sửa vùng nào thì chạy lại ca hồi quy ghi ở mục 4. Máy chủ DEV thật chỉ được đọc và ghi cố ý sai, không tạo đơn, không thử tải.
- Bản xem thử một trang: `npm run build:web-preview` → `web-preview/frame/index.html` + `app.html` (không commit).
- **QR và link cho tester là cố định** (`docs/tester/the-tester.png`): link web đăng đè vào đúng địa chỉ cũ; QR Zalo là đường dẫn có `?env=TESTING`, không số bản (thiếu tham số này thì không mở được). Chưa kiểm mã này có tự sang bản mới hơn 84: phải quét ra đúng bản 85 rồi mới báo tester; chi tiết ở `docs/BAN_GIAO.md`.
- **Đưa bản thử lên Zalo** (App ID `1760850009175431684`): `.env` cục bộ giữ `APP_ID`, `ZMP_TOKEN` (hết hạn sau khoảng hai ngày, báo "Permission denied" thì chạy `npx zmp-cli login`, người dùng quét QR trong 60 giây), không commit; `npx zmp-cli deploy --testing --passive --mode order-preview --desc "…"`. Hạn mức 60 bản Testing / 30 ngày. Chỉ Admin/Developer của Mini App mở được.

## Việc còn mở
- Người dùng: địa chỉ cửa hàng thật, xác nhận trên máy thật (nhất là iPhone). DEV: tên và logo hồ sơ Mini App (ticket Zalo), 7 API còn thiếu, `server_tokens off`, kiểm tra nhập liệu phía máy chủ, proxy AddressKit (`VITE_ADDRESS_KIT_URL`), cấu hình Zalo OA. Sau đó chuyển `VITE_USE_DEV_MOCK=false`, `VITE_ENABLE_ORDERS=true` và chạy lại `npm run qa:system`, `scripts/qa/load/k6-catalogue.js` trên staging.
- Ngoại lệ bảo mật `tar` trong zmp-cli: `scripts/qa/audit-exceptions.json`, tự hết khi có zmp-cli mới.
