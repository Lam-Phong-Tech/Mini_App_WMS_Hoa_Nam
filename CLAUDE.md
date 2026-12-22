# Hoa Nam Tools — Zalo Mini App (nhánh `mini_product`)

Ngữ cảnh làm việc để phiên Claude Code mới tiếp tục được. Trả lời người dùng bằng **tiếng Việt**.

## Dự án
- Zalo Mini App bán dụng cụ (catalogue + đặt hàng) cho Hoa Nam. Stack: React 18, TypeScript, Vite 5, zmp-ui, zmp-sdk, SCSS, Vitest.
- Người dùng được phép cập nhật và ghi đè nhánh `mini_product`. Không tạo PR nếu không được yêu cầu.
- Giữ thương hiệu Hoa Nam (navy/teal). Không bịa đánh giá, đếm ngược hay "sắp hết hàng" giả.

## Nghiệp vụ đã chốt
- Đặt hàng tính theo **chiếc**; **thùng** chỉ là quy đổi hiển thị (giá sỉ theo bậc thùng).
- Hàng hết: cho **đặt trước** (preorder). Hiện hàng sẵn có.
- Backend chưa có API đặt hàng: app chạy trên **mock sát nghiệp vụ** (`src/services/dev-mock-commerce.ts`, lưu localStorage, không gửi về Hoa Nam).
- Tài liệu API cho DEV backend: `docs/orders/API_CONTRACT_PV_ORDERS.md`, `docs/orders/API_BO_SUNG_MOCK.md`, phân tích: `docs/orders/PHAN_TICH_DAT_HANG_PV.md`.

## Đã làm (mới nhất trên cùng)
- Đợt 14 giỏ hàng (CSS mục "Đợt 14"): xóa dòng có "Hoàn tác" 5 giây (`actions.remove` trong `useCartActions`, `cart.restore`, `restoreCartLine`); nút xóa 44px ở góc trên phải dòng (xa nút +), số lượng và thành tiền cùng hàng; ô số lượng: chạm là chọn hết, Enter để xong, gõ quá 9.999 thì về 9.999 kèm ghi chú; ảnh/tên mở trang chi tiết; đủ mức thì hiện "Phí giao hàng: Miễn phí"; điện thoại chỉ còn một nút Tiếp tục (thanh dính), thanh dính đọc được bằng trình đọc màn hình; ẩn nút hỗ trợ nổi ở giỏ, thay bằng dòng "Cần hỗ trợ" (`OrderHelpLine`); giỏ trống ẩn thanh bước, thêm nút "Đơn hàng của tôi"; "4 dòng" → "4 sản phẩm".
- Đợt 13: (1) thẻ sản phẩm đã có trong giỏ (1 dòng) thành bộ `− số +` (`.order-card-stepper`, về 1 thì nút thùng rác bỏ khỏi giỏ). (2) Địa chỉ dùng **AddressKit** (`src/services/address-kit.ts`, cache localStorage 7 ngày): CORS của AddressKit chỉ mở cho tên miền Casso nên chạy thử gọi qua proxy Vite `/address-kit-proxy` (vite.config.mts), bản thật cần BE proxy và đặt `VITE_ADDRESS_KIT_URL` (ghi trong `API_BO_SUNG_MOCK.md` mục 4); lỗi thì lùi về P6/P7. Ô tỉnh/phường là `LocationPicker` (tấm chọn có tìm không dấu). Bản xem thử trên claude.ai không có proxy nên dùng danh sách mẫu. (3) Bước Nhận hàng tự điền họ tên + SĐT Zalo một lần mỗi lần mở app khi ô còn trống (`zaloAutoTried`), có "Lấy lại". (4) Tải/chuyển trang: nạp sẵn mọi chunk trang khi rảnh (`routeLoaders` trong layout.tsx), màn chờ có logo + vòng xoay mờ dần, thanh tiến trình đầu màn `RouteProgress` (chạy khi chuyển trang và khi có `[aria-busy=true]`), vòng xoay cho chữ "Đang tải…" và nút đang xử lý, tấm chọn trượt lên. CSS mục "Đợt 13".
- Đợt 12 trang chi tiết: mã sản phẩm (mã chính, thiếu thì model) hiện trên tên; thanh mua dính `.detail-template__conversion` có `is-tucked` (IntersectionObserver trên `.order-detail-purchase`) nên chỉ hiện khi khối mua trong trang đã cuộn khuất; ẩn nút hỗ trợ nổi ở trang chi tiết (đè nút Mua ngay; trang đã có khối "Cần tư vấn" và thanh mua). CSS mục "Đợt 12".
- Đợt 11 luồng đặt trước: nút "Đặt trước" (thẻ + chi tiết) vào thẳng `/quote` (bỏ bước danh sách chọn; "Hỏi hàng"/tư vấn vẫn qua `/selection`); `/quote` khi mọi sản phẩm là đặt trước: tiêu đề "Đăng ký đặt trước", nút "Gửi đăng ký đặt trước", Quay lại = `navigate(-1)`; màn thành công riêng cho đặt trước, mã yêu cầu trong khung có nút Sao chép, thêm "Tiếp tục mua sắm"; ẩn danh sách trùng trong form và dòng chữ nhỏ trên tiêu đề (CSS mục "Đợt 11"). Nút dính trang chi tiết: "Đăng ký đặt trước".
- Đợt 10 luồng đặt hàng: mã đơn mock bỏ chữ DEV (`PV-000001`, đơn mẫu `PV-900001/2`); mở đơn không hỏi lại SĐT nếu khách đã chọn "Lưu thông tin nhận hàng" (dùng `savedRecipient.phone`, form tra cứu điền sẵn); hộp Hủy đơn ẩn thanh tab dưới và nút hỗ trợ (CSS mục "Đợt 10", dùng `:has`).
- Đợt 9 rà soát (CSS mục "Đợt 9"): bỏ mọi chữ "DEV" còn hiện cho khách (thanh toán, đơn hàng, Zalo); đầu trang đồng nhất (nút quay lại dạng viên, h1 22px, mô tả 13px, bỏ dòng chữ nhỏ trên tiêu đề ở Tìm kiếm/Liên hệ); trang Liên hệ ẩn kênh chưa cấu hình (không hiện "đang cập nhật"); `/selection` vào từ nút Đặt trước có tiêu đề "Đăng ký đặt trước", nút Quay lại, sản phẩm đã chọn lên đầu; chi tiết: danh mục ngay dưới tên, khối Công dụng có lề, thẻ liên quan cùng kiểu; trang chủ: 3 lối tắt thành lưới; mã giảm giá xuống dòng không tràn cột (tablet); khe dưới khối miễn phí ship; bỏ "0 sản phẩm" ở Đã lưu trống.
- Đợt 8b: thẻ sản phẩm hết hàng có nút "Đặt trước" (cam nhạt, viền, icon đồng hồ) thay chân thẻ trống; bấm vào dùng chung luồng "Đăng ký đặt trước" của trang chi tiết (chọn sẵn sản phẩm ở `/selection`, cờ `preorder`). Hàng chưa xác nhận tồn: nút "Hỏi hàng". `useOptionalQuoteWorkflow()` trả `null` khi thiếu provider.
- Đợt 8: trang chủ thay "Sản phẩm vừa xem"/"Gợi ý cho bạn" bằng **"Sản phẩm bán chạy"** (`sort=best_selling`, API P12 trong `API_BO_SUNG_MOCK.md`; mock xếp theo `DEV_PREVIEW_SALES_RANK`; lỗi/rỗng thì ẩn khối; "Xem thêm" mở `/products?sort=best_selling`). Sản phẩm đã xem vẫn mở từ nút "Sản phẩm đã xem". Thẻ sản phẩm mới (CSS mục "Đợt 8"): ảnh nền sáng có quầng + bóng đáy (không dùng `filter: drop-shadow` vì Chromium vẽ khung mờ), nhãn tình trạng và tim cùng hàng, tên cố định 2 dòng, giá thẳng hàng, nút "Thêm vào giỏ" đầy đủ 40px ở đáy thẻ (thay nút "+" tròn). Dữ liệu mẫu dùng chung một ảnh khoan cho mọi sản phẩm; ảnh thật đến từ API.
- Đợt 7 chuyển động (`src/motion/`, CSS mục "Đợt 7" cuối `order-preview.scss`): Framer Motion (`LazyMotion strict` → chỉ dùng `m.*`, `MotionConfig reducedMotion="user"`) cho banner trượt tự chạy 4,5s/kéo tay, vạch tab dưới, viên lọc tình trạng hàng, số tiền đếm (`AnimatedNumber`), mờ dần chuyển trang. GSAP (`src/motion/gsap.ts`, nạp lười) cho hiện dần khi lướt, bóng đầu trang + banner thu nhỏ khi cuộn (ScrollTrigger), ảnh bay vào giỏ (`fly-to-cart.ts`, đích `[data-cart-target]`). Lenis cuộn mượt trong `.hn-page` (`syncTouch:false`: cảm ứng giữ cuộn gốc), bấm lại tab đang mở cuộn lên đầu. TanStack Virtual thêm cho kết quả tìm kiếm ≥ 80 dòng. Ưu đãi tự trượt 4s. Không thêm Locomotive Scroll (v5 chạy trên chính Lenis) và SmoothUI (bộ mẫu Tailwind/Framer, dựng lại bằng Framer + SCSS).
- Đợt 6: bỏ dải "DEV · DỮ LIỆU MẪU" (OrderPreviewBanner), nhãn "Giá mẫu · DEV", "Mẫu DEV", ghi chú DEMO DEV ở trang chủ (người dùng yêu cầu; DEV tự biết đang dùng mock). Banner trang chủ thành carousel `src/components/home-hero-carousel.tsx` (trang giới thiệu + tối đa 3 sản phẩm nổi bật còn hàng, ưu tiên đang giảm giá; tự chuyển 5 giây, chấm có thanh tiến trình; chữ và ảnh hai cột riêng). Ưu đãi (`promotion-strip.tsx`) dạng phiếu có cuống màu, khía răng, ánh sáng lướt, chấm chỉ trang. Người mới chưa xem sản phẩm nào: khối "Gợi ý cho bạn" thay cho khối trống; hàng vừa xem/gợi ý trượt ngang. Sửa nhỏ: khe dưới thanh Tiếp tục ở giỏ, nút hỗ trợ 48px, đầu trang Đã xem/Đã lưu/Hướng dẫn đồng bộ.
- Đợt 5 (mục "Đợt 5" cuối `order-preview.scss`): bỏ gradient/bóng dày (người dùng chê "nhựa"), thẻ trắng viền mảnh 1px, bo 12–16px, thẻ ưu đãi nền sáng kiểu phiếu, nút "+" tròn góc ảnh thẻ sản phẩm, tab dưới có vạch chỉ báo. Hiệu ứng: `src/hooks/use-scroll-reveal.ts` (hiện dần khi lướt, gắn trong AppShell, thay GSAP cũ), ảnh `PublicImage` có `is-loading`/`is-loaded` (nhấp nháy → mờ dần), skeleton mới, chuyển trang mờ dần, nhấn lún, số giỏ nảy. `VITE_DEV_MOCK_LATENCY_MS=650` trong `.env.order-preview` để thấy khung tải với dữ liệu mẫu.
- Đợt 4b điện thoại + máy tính bảng (mục "Đợt 4b" cuối `order-preview.scss`): dưới 1200px luôn là khung di động (ẩn hàng menu máy tính, thanh tab dưới dạng viên nổi giữa), lưới sản phẩm 2/3/4 cột (điện thoại / tablet dọc / tablet ngang, cả trong `virtual-product-grid.tsx`), chi tiết một cột trên tablet dọc và ảnh vuông bám cuộn khi xoay ngang, giỏ/thanh toán hai cột từ 680px, giá thẳng hàng tên. Ưu tiên: Zalo Mini App chỉ chạy trên điện thoại và máy tính bảng.
- Đợt 4 giao diện kiểu app (CSS cuối `order-preview.scss`, mục "Đợt 4"): nền xám nhạt, thẻ trắng bo 20, đầu trang gọn, banner màu, danh mục ô icon lên đầu, thẻ sản phẩm ảnh nền nhạt + tim nổi, bước đặt hàng dạng chấm, giỏ có stepper viên, nút quay lại tròn trên ảnh chi tiết. Ảnh so sánh trước/sau đã gửi người dùng.
- `7c3713e` bản xem thử web: hiện ảnh sản phẩm, bỏ lỗi đăng nhập Zalo/font bị chặn.
- `584f601`, `4efe654` lệnh `npm run build:web-preview` (một tệp HTML, router trong bộ nhớ).
- `536cfd0` 4 điểm nhỏ: icon danh mục không trùng, ô Lưu/So sánh full width, bỏ thẻ trống ở /quote, ẩn nút hỗ trợ nổi ở checkout (thay bằng dòng hỗ trợ).
- `ada7cca` 8 lỗi logic đặt hàng (chống trùng đơn qua `getCheckoutSession` trong order-context, áp lại mã, dòng hết hàng, điền Zalo, hủy đơn, biến thể, timeline hủy, giá biến thể trong mock).
- `3afdfcf` rà soát UI (ảnh hero nội bộ, tab dưới, trang 404, giá "/ chiếc").
- `61eca6b` Đợt 3: ưu đãi (P10), giá niêm yết gạch ngang, giá sỉ theo thùng, mã giảm giá (P11 + `voucher_code` trong P2).
- `eefd2a7` Đợt 2, `8215d64` Đợt 1, `47bfcf7` theo dõi/hủy đơn, chọn tỉnh/phường.

## Việc còn mở
- Xem thử trên điện thoại thật của người dùng (Android, adb wifi trong mạng nhà) — cần chạy từ máy tính của họ.
- Chờ backend dựng API theo hợp đồng trong `docs/orders/`, rồi chuyển `VITE_USE_DEV_MOCK=false`, `VITE_ENABLE_ORDERS=true`.

## Lệnh
- Kiểm tra: `npm run typecheck`, `npm run lint`, `npm test`, `npx vite build`.
- Xem thử trên trình duyệt: `npm run start:order-preview` (cổng 3153). Trên Android qua cáp/wifi: `adb reverse tcp:3153 tcp:3153` rồi mở `http://127.0.0.1:3153/home` trong Chrome.
- Trong Zalo: `npx zmp-cli start --mode order-preview`, chọn Device, quét QR bằng Zalo.
- Bản một tệp: `npm run build:web-preview` → `web-preview/index.html` (không commit). Bản này đang được đăng làm trang xem thử riêng tư của người dùng trên claude.ai.

## Quy ước mã
- CSS mới thêm vào cuối `src/css/order-preview.scss` (có test khóa thứ tự import, không thêm tệp CSS mới).
- `useOrderCart()` trả `null` khi tắt đặt hàng. zmp-sdk chỉ nạp qua `src/services/zalo-runtime.ts`.
- Ảnh trong `public/` dùng `import.meta.env.DEV ? "/x" : \`${import.meta.env.BASE_URL}x\``.
- Snackbar: `type: "default", icon: false` (font icon Zalo không tải được ngoài Zalo).
