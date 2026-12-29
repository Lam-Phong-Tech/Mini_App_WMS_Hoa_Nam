# Bàn giao để làm tiếp ở phiên khác

Cập nhật 2026-12-29. Đọc `CLAUDE.md` trước, rồi tới tệp này. Trả lời chủ dự án bằng tiếng Việt.

## Đang ở đâu
- **Chưa phải bản cuối.** Tester thử bản Zalo **83** trên iPhone và báo 9 lỗi. Đã sửa cả 9, kèm các lỗi tự rà soát (vòng 40, lỗi 45 đến 60 trong báo cáo kiểm thử).
- **Bản Zalo 85 (vòng 42, 29/12/2026) đã đưa lên**, mã `6121b48` trên nhánh `mini_product`. Bản trước là 84 (vòng 41). Đang chờ tester kiểm lại, nhất là trên iPhone.
- Báo cáo của tester: Google Sheet `TC_MiniApp_N_HN` (3 tab Trang chủ, Danh mục, Giỏ hàng), đọc bằng `/export?format=csv&gid=…`. Cột Status ghi "Fixed" từ trước khi mã được sửa, đừng dựa vào cột này.
- Bản 85 chạy **dữ liệu mẫu**: giá, mã giảm giá, địa chỉ cửa hàng đều là mẫu; đơn chỉ nằm trên máy người đặt.
- **Khách chốt 27/12/2026** (đã làm, vòng 41): hiện số lượng còn cộng cả hai kho, hết thì "Đặt trước"; giá công khai; đặt theo chiếc; làm lại hiệu ứng rơi vào giỏ (chờ khách xem lại). Bản mẫu đang dùng **số tồn mẫu**.
- **Vòng 42 (29/12/2026, chủ dự án chọn)**: đơn từ 50 triệu vẫn gửi được, Hoa Nam gọi chốt thanh toán; mỗi đơn tối đa 50 loại (lỗi 70 đến 72). Hoa Nam chưa xác nhận hai mức này.
- Kiểm thử gần nhất (29/12/2026): 622 ca đơn vị đạt; toàn hệ thống 189 ca: 174 đạt, 4 trượt, 8 bị chặn, 3 không áp dụng. Bốn ca trượt: `TC_SEC_011` (máy chủ DEV để lộ phiên bản nginx), `TC_UI_045` và `TC_CS_001` (đo tốc độ trên máy đang chậm), `TC_UI_034` (quá giờ, chạy riêng thì đạt). Lý do từng ca: `docs/qa/BAO_CAO_KIEM_THU.md` mục 1.
- Chưa kiểm lại trên iPhone thật sau khi sửa: màu thanh trạng thái, cảm giác kéo tải lại, bàn phím trong tấm trượt mới chỉ giả lập. Ô tìm trên iPhone có thể phải chạm lần hai mới bật bàn phím (chưa sửa, cần máy thật).

- **Agent theo dõi file test** (từ 29/12/2026): tác vụ định kỳ `hoa-nam-theo-doi-file-test` trên máy chủ dự án, 2 tiếng một lần, tự sửa lỗi mới và báo cáo. Muốn tự sửa lỗi trong file test thì chạy `node E:/Hoa-nam-final/.qa-tools/theo-doi/quet.cjs khoa` trước và `mo-khoa` sau, để hai bên không sửa đè nhau.

## Việc kế tiếp: khi có báo cáo của tester
1. Gom mọi lỗi thành một danh sách, bỏ trùng, tái hiện từng lỗi bằng `scripts/audit` ở đúng cỡ máy và cỡ chữ của tester.
2. Không phải lỗi app: nút bánh răng xám (Zalo chèn vào bản thử), viên nút "⋯ ✕", giá và địa chỉ mẫu.
3. Sửa một lượt, thêm ca kiểm thử cho từng lỗi. Mã ca trống tiếp theo: `TC_UI_078`, `TC_BL_045`, `TC_SEC_020`.
4. Chạy lại toàn bộ: `npx tsc --noEmit`, `npx eslint src`, `npx vitest run`, `npm run qa:system` (khoảng một giờ với `--pool=1` khi máy bận; không sửa `src`, `public`, `scripts/qa` hay `.env` trong lúc chạy).
5. Cập nhật link web và bản Zalo **ở đúng địa chỉ cũ** (mục dưới), rồi soạn sẵn một tin ngắn để chủ dự án nhắn tester tải lại.

## QR và link cố định cho tester (chủ dự án yêu cầu 27/12/2026)
Chủ dự án **không gửi QR hay link mới nữa**, chỉ nhắn tester tải lại. Thẻ để gửi một lần: `docs/tester/the-tester.png` (mã rời: `qr-zalo.png`, `qr-web.png`).
- **Máy bảng, Chrome:** https://claude.ai/artifact/TadFm5YyPsypYZ2kNmPfhZ. Mỗi đợt sửa xong và kiểm thử đạt thì dựng lại và đăng đè vào đúng link này, không tạo link mới.
- **Điện thoại, Zalo:** `https://zalo.me/s/1760850009175431684/?env=TESTING`, không ghi số bản. Chủ dự án quét mở được và chọn làm mã cố định ngày 27/12/2026 (lúc đó là bản 84). **Đã kiểm 29/12/2026: mã tự mở bản mới nhất** (chủ dự án quét ra bản 85), các lần sau không cần đổi mã **trước khi** báo tester; nếu còn bản cũ thì tạm dùng `…/?env=TESTING&version=<số bản>` và làm trang web cố định có nút mở bản mới nhất. Bỏ `?env=TESTING` thì Zalo báo "đang trong giai đoạn phát triển" (tìm bản phát hành, app chưa có). Bản Development không cố định được: mỗi lần đưa lên đổi `version=zdev-…`.
- Tin nhắn cho tester phải có: số vòng, đã sửa gì, cần kiểm gì, cách tải lại (Zalo: đóng hẳn app rồi mở lại; Chrome: tải lại trang).

## Đưa bản mới lên Zalo
Mini App ID `1760850009175431684`. Mỗi tháng tối đa 60 bản thử, đến bản 85 đã dùng 16. Chỉ tài khoản Admin hoặc Developer mở được bản thử.

1. Cài một lần: `python3 -m pip install qrcode opencv-python-headless pillow`.
2. **Đăng nhập** (mã đăng nhập hết hạn sau khoảng hai ngày, khi đó báo "Permission denied"): chạy nền `node scripts/zalo/dang-nhap.cjs 30`, mở http://localhost:3160 cho chủ dự án quét. Trang tự đổi mã mới sau mỗi 60 giây, chờ 30 phút.
3. `node scripts/zalo/dua-len.cjs "mo ta ngan"` (cần `NODE_PATH` có Playwright): dựng, đưa lên, kiểm gói không chứa mã đăng nhập, mở thử 6 màn của đúng bản trên Zalo. Nối hai lệnh bằng `&&` thì quét xong là tự đưa lên. Hai tệp cũ `dang-nhap.py`, `dua-len.sh` chỉ chạy trên Linux.
4. Sửa số bản trong `CLAUDE.md` và tệp này, commit, push.

`.env` giữ mã đăng nhập, không bao giờ commit hay in ra. Không hỏi mật khẩu hay mã trong chat.

## Còn thiếu trước khi gửi Zalo duyệt
**Chủ dự án:** địa chỉ cửa hàng thật kèm link Google Maps (đang tạm giữ địa chỉ mẫu theo yêu cầu); nhờ người thử trên iPhone; cấu hình Zalo OA.

**DEV:**
- 7 API đặt hàng còn thiếu: `docs/orders/API_BO_SUNG_MOCK.md`, hợp đồng ở `docs/orders/API_CONTRACT_PV_ORDERS.md`. Máy chủ phải kiểm tra lại dữ liệu nhập theo `docs/orders/LUAT_NHAP_LIEU.md`.
- Giá và **số lượng còn** (`stock_quantity`, cộng cả hai kho) cho 933 sản phẩm thật: hiện API chưa trả cả hai, nên app nối máy chủ thật sẽ ghi "Liên hệ báo giá" và "Sẵn hàng".
- Tên và logo trong hồ sơ Mini App trên trang quản lý của Zalo (`docs/brand/hoanam-icon-512.png`).
- `server_tokens off;` cho nginx.
- Dữ liệu sai: "Tiết kiệm nhiên liệu" ở máy dùng pin; ảnh quá nhỏ ở DCPB298S, DCPL16-162S, DCPB356.

Khi DEV xong API: chuyển sang `VITE_USE_DEV_MOCK=false`, `VITE_ENABLE_ORDERS=true`, kiểm lại luồng đặt hàng rồi mới làm bản gửi duyệt.

## Giới hạn phải giữ
- Không tạo đơn hay yêu cầu báo giá trên máy chủ DEV thật, không thử tải, nếu chủ dự án chưa đồng ý. Chỉ đọc.
- Không bịa đánh giá, số đã bán, xếp hạng, bảo hành, địa chỉ hay thông số.
- Không hiện chữ "DEV" trong giao diện. Không tạo Pull Request nếu chưa được yêu cầu.

## Nơi khác
- **Link công khai cho tester kiểm máy bảng** bằng Chrome DevTools: https://claude.ai/artifact/TadFm5YyPsypYZ2kNmPfhZ (đăng `web-preview/index.html`, không khung máy. Đang là vòng 42, mã `6121b48`, đăng 29/12/2026, phiên bản artifact `1798555573-4094`; cập nhật thì mọi tester đang mở sẽ bị tải lại trang).
- Bản xem thử trên trình duyệt (Bản 44, chỉ chủ dự án mở được): https://claude.ai/artifact/MhheupPLL6r3oagtG5oHCy. Dựng lại bằng `npm run build:web-preview`.
- Lịch sử các vòng làm giao diện: `docs/LICH_SU_GIAO_DIEN.md`. Bộ rà giao diện: `scripts/audit/README.md`.
