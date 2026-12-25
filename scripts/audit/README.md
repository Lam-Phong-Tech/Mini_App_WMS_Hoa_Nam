# Bộ rà giao diện

Chụp mọi màn ở đúng cỡ máy thật, dò lỗi tự động và mở app để bấm thử. Bộ kiểm thử chính nằm ở `scripts/qa` (`npm run qa:system`); bộ này dùng để tìm lỗi nhỏ mà ca kiểm thử không thấy. Mọi thứ sinh ra nằm ở `.tmp/audit` (không lên git).

## Chuẩn bị
1. `npm ci`. Cần Playwright kèm Chromium có sẵn trên máy (máy cloud của Claude Code đã có).
2. Dựng bản để soi: `bash scripts/audit/dungn.sh fast slow off http` (cần `.env` chỉ khi đưa lên Zalo, không cần ở đây).
   - `fast` 4320: dữ liệu mẫu, trả lời nhanh. `slow` 4321: trả lời sau 6 giây, để xem khung chờ.
   - `off` 4322: cửa hàng chưa bật đặt hàng. `http` 4323: bộ nối API thật với máy chủ giả, dùng để giả lỗi.
3. Mở máy chủ tĩnh cho từng bản, chạy nền: `node scripts/audit/serve1.cjs .tmp/audit/nd-fast 4320` (tương tự cho các bản khác).
4. Kịch bản dùng dữ liệu thật (`lib/offline.cjs`, `lib/chi-tiet.cjs`): `python3 scripts/audit/lay-du-lieu.py` một lần. Chỉ đọc từ máy chủ thử.

## Chạy
- Chụp hàng loạt: `bash scripts/audit/chay.sh <tên> phone,tab home,cart` → ảnh ở `.tmp/audit/<tên>/<máy>/<nhóm>/NN-ten-<khung>.png`, lỗi dò được ở `_bodo.jsonl`, nhật ký ở `.tmp/audit/logs`.
  - Máy: `phone` (máy thật 384 × 785, chữ 115%, xem kỹ nhất), `phone100`, `s25u`, `narrow`, `tiny` (320 × 568, chữ 130%), `big` (chữ 150%), `tab` (820 × 1180), `tabL` (1280 × 748).
  - Nhóm: home, cat, list, search, detail, quote, cart, orders, cancel, misc, support, loading.
- Trạng thái hiếm (mất mạng, máy chủ lỗi, đơn hỏng, bàn phím mở): `node scripts/audit/scenes-hiem.cjs phone all`. Tệp ảnh có chữ `HONG` là cảnh chụp hụt.
- Ghép lưới: `python3 scripts/audit/luoi.py ra.png <số cột> <bề ngang> a.png b.png …` (điện thoại: 5 cột × 370).
- Dò riêng trong `do/`: `nhay` (trang tự nhảy), `cls` (xô lệch khi tải), `gio` (giỏ và đặt hàng), `dsdai` (933 sản phẩm, quay lại đúng chỗ), `dinh-dong` (nút + − đứng yên), `yeucau` (yêu cầu tư vấn).

## Viết kịch bản riêng
Đặt trong `scripts/audit/do/`:
```js
const R=require('../rv.cjs');const {flows}=R;
(async()=>{
  const s=await R.open({device:'phone',seed:'cart',out:R.TMP+'/thu'}); // seed: 'cart' | 'full' (đơn, đã xem, đã lưu) | bỏ trống = khách mới
  s.page.setDefaultTimeout(6000);
  await s.go('/cart',1000);
  await s.shot('ten');                 // s.shots('ten',6) = chụp cuộn
  await R.close();
})().catch(async e=>{console.error(e);await R.close();process.exit(1)});
```
- `build:'slow'|'off'|'http'`; `zoom:1.3`; `reducedMotion:'reduce'`; `device:{width:360,height:740,zoom:1.15}`. Bản `http` có `s.api.on(call=>…, (call,macdinh)=>({status,json}))`.
- `s.page.goBack()` là nút Back của Android. `s.pageErrors` có vài dòng `Object` là do cầu nối Zalo giả, bỏ qua.
- `flows`: `addFirstInStock`, `addBySlug`, `openCheckout`, `openRecipient`, `fillRecipient`, `fillDelivery`, `openTime`, `saveSheet`, `applyVoucher`, `placeOrder`, `openOrder`, `pick`. Ví dụ đủ mọi cảnh ở `scenes39.cjs`.
- Tên sản phẩm có khoảng trắng không ngắt (nbsp): chuẩn hóa trước khi so chữ.

## Quy ước thiết kế đã chốt (báo khi app LÀM SAI các điều này)
- Một nút chính navy đặc `#0b4f6e` mỗi màn; nút phụ trắng viền navy; đỏ chỉ cho giảm giá; không nút vàng/cam; chấm cam chỉ ở logo.
- Logo luôn ở giữa đầu trang. Lề nội dung `--hn-gutter` 16px (12px khi <360, 32px khi ≥701).
- Vùng chạm ≥ 44px (tối thiểu 40), ô nhập ≥ 16px chữ, tương phản ≥ 4,5:1.
- Tên sản phẩm tối đa 3 dòng và không bị cắt ở 115%; mã đi liền ngay dưới tên, giá các thẻ cùng hàng thẳng nhau.
- Tiếng Việt tự nhiên, xưng "bạn"; câu ngắn; không có dấu gạch ngang dài; tên nút là động từ nói đúng việc.

## Không phải lỗi (đã chốt với chủ dự án hoặc đã cân nhắc, đừng báo)
- Câu "Đã hiển thị x / y sản phẩm" (khóa bởi bộ nghiệm thu); "Bản xem thử: đơn chưa được gửi tới Hoa Nam." và "Cửa hàng Hoa Nam (mẫu)", "(địa chỉ mẫu)" (đang chạy dữ liệu mẫu); "Tiền hàng / Phí giao hàng / Tổng tiền"; "Giao tận nơi / Nhận tại cửa hàng"; "Chọn sản phẩm để gửi cùng yêu cầu của bạn."; "Danh sách chỉ lưu trên máy này"; tấm So sánh tên "Thêm sản phẩm so sánh"; cuống phiếu "Miễn phí ship"; số trong giỏ tính theo "chiếc", số trong đơn theo "sản phẩm".
- Thanh menu dưới hiện cả ở giỏ và chi tiết; carousel tự chạy và có nút tạm dừng; bản đồ là hình vẽ khi máy không tới được Google; tên/SĐT người nhận bị che bớt ở chi tiết đơn; lỗi mạng ngoài trong console; "Liên hệ báo giá" vẫn cho vào giỏ và có "Mua ngay"; bộ − số + của thẻ nằm đè lên phần dưới ảnh.
- Cột thứ ba trống ở So sánh trên máy tính bảng; chữ "mô-/men" xuống dòng ở dấu nối; tóm tắt đơn cuộn cùng trang ở máy bảng ngang thấp; tên máy ở màn ảnh lớn sát mép trên; thông báo nổi che nội dung trong vài giây; các cảnh quét mã đều hiện cùng một câu (cầu nối Zalo giả lập không trả lời); cảnh `misc/04-so-sanh-3` chụp hụt vì danh mục mẫu chỉ có 2 máy.
- Trạng thái đơn mẫu tự đổi sau vài phút; danh mục mẫu nhóm "Phụ kiện" trống.
- Vị trí và hình dạng viên nút "⋯ ✕".

## Cách báo lỗi
Mỗi lỗi: một việc cụ thể, chỉ đúng chỗ, có bằng chứng (đường dẫn ảnh, số đo hoặc các bước bấm). Nêu nguyên nhân trong mã (tệp:dòng hoặc selector) khi tìm được và cách sửa ngắn gọn. Đừng gộp nhiều lỗi vào một dòng. Đừng báo điều chung chung ("nên đẹp hơn"). Lỗi lặt vặt vẫn báo: lệch 2–6px, chữ rớt dòng lẻ, hai kiểu nút khác nhau cho cùng một việc, khoảng cách không đều, hai đường kẻ sát nhau, chữ bị cắt, icon không thẳng hàng…
Mức độ: `cao` (sai việc, mất dữ liệu, không bấm được, che mất nội dung), `vua` (khách thấy ngay, trông cẩu thả), `nho` (nhà thiết kế mới thấy).
