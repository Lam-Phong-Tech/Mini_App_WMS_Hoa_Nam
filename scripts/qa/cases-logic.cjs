/* Lớp 2: Business Logic & Workflow. */
"use strict";

const { expect, flows, money, measure } = require("./lib.cjs");

const L = "Logic";
const totals = async (session) => {
  await session.page.waitForTimeout(1100); // số tiền đang đếm
  return session.page.evaluate(() => Object.fromEntries([...document.querySelectorAll(".order-totals dl > div")].map((row) => [row.querySelector("dt").textContent.trim().replace(/\s*\(.*\)$/, ""), row.querySelector("dd").textContent.trim()])));
};
const fieldError = (session, id) => session.page.locator(`#order-${id}-error`).innerText({ timeout: 2500 }).catch(() => null);
const toConfirm = async (session, recipient) => {
  await flows.openCheckout(session);
  await flows.fillRecipient(session, recipient);
  await flows.review(session);
};

module.exports = [
  {
    id: "TC_BL_001", layer: L, kind: "Positive", env: "mock", name: "Đặt hàng nhận tại cửa hàng (luồng chính)",
    pre: "Sản phẩm còn hàng DCPL2045 giá 1.290.000 ₫.", steps: "1. Thêm vào giỏ<br>2. Điền người nhận, chọn Nhận tại cửa hàng<br>3. Kiểm tra đơn, đồng ý, Đặt hàng<br>4. Mở Đơn hàng của tôi",
    expected: "Màn thành công có mã đơn PV-…; đơn nằm ở tab Đang xử lý; giỏ được dọn; không tính phí giao.",
    run: async (t) => {
      const session = await t.open();
      const code = await flows.orderPickup(session);
      expect(code, "Không thấy mã đơn trên màn thành công");
      const order = (await session.mockServer()).orders.find((item) => item.accepted.code === code);
      expect(order && order.accepted.shipping_fee === 0 && order.accepted.total === order.accepted.subtotal, `Tiền đơn sai: ${JSON.stringify(order?.accepted)}`);
      expect((await session.cartLines()).length === 0, "Giỏ chưa được dọn sau khi đặt");
      await session.go("/orders");
      expect((await session.text(".hn-content")).includes(code), "Đơn không hiện trong Đơn hàng của tôi");
      return `${code}: tiền hàng ${order.accepted.subtotal}, phí giao 0, tổng ${order.accepted.total}`;
    },
  },
  {
    id: "TC_BL_002", layer: L, kind: "Positive", env: "mock", name: "Đặt hàng giao tận nơi với địa chỉ tỉnh/phường",
    pre: "Tiền hàng 1.290.000 ₫ (dưới mức miễn phí giao 2.000.000 ₫).", steps: "1. Thêm vào giỏ<br>2. Chọn Giao tận nơi, chọn tỉnh, phường, nhập số nhà<br>3. Đặt hàng",
    expected: "Đơn tạo thành công; phí giao 30.000 ₫; tổng = tiền hàng + phí; địa chỉ lưu đủ số nhà, phường, tỉnh.",
    run: async (t) => {
      const session = await t.open();
      await flows.addFirstInStock(session);
      await flows.openCheckout(session);
      await flows.fillRecipient(session, { method: "DELIVERY" });
      await flows.fillDelivery(session, "12 Lê Lợi");
      await flows.review(session);
      const shown = await totals(session);
      await flows.placeOrder(session);
      const order = (await session.mockServer()).orders.at(-1);
      expect(order.accepted.shipping_fee === 30_000, `Phí giao ${order.accepted.shipping_fee}`);
      expect(order.accepted.total === order.accepted.subtotal + 30_000, "Tổng không bằng tiền hàng + phí giao");
      expect(money(shown["Tổng tiền"]) === order.accepted.total, `Giỏ hàng hiện ${shown["Tổng tiền"]}, máy chủ tính ${order.accepted.total}`);
      expect(/12 Lê Lợi/.test(order.address) && /Hà Nội/.test(order.address), `Địa chỉ lưu: ${order.address}`);
      return `tổng ${order.accepted.total} = ${order.accepted.subtotal} + 30.000; địa chỉ "${order.address}"`;
    },
  },
  {
    id: "TC_BL_003", layer: L, kind: "Negative", env: "mock", name: "Hàng tạm hết không vào giỏ, chuyển sang đăng ký đặt trước",
    pre: "Sản phẩm DCMY125 đang ở trạng thái đặt trước.", steps: "1. Mở chi tiết sản phẩm<br>2. Tìm nút Thêm vào giỏ/Mua ngay<br>3. Bấm nút đặt trước",
    expected: "Không có nút mua; nút Đăng ký đặt trước mở form yêu cầu; giỏ không đổi.",
    run: async (t) => {
      const session = await t.open();
      await session.go("/products/dev-preview-dcmy125");
      const buy = await session.page.locator("button", { hasText: /^\s*(Thêm vào giỏ.*|Mua ngay)$/ }).count();
      expect(buy === 0, `Vẫn có ${buy} nút mua cho hàng đặt trước`);
      await session.page.locator("button", { hasText: /đặt trước/i }).first().click();
      await session.page.waitForSelector('.lead-form button[type="submit"]', { timeout: 10_000 });
      expect((await session.cartLines()).length === 0, "Hàng đặt trước lọt vào giỏ");
      return "không có nút mua; mở form Đăng ký đặt trước; giỏ trống";
    },
  },
  {
    id: "TC_BL_004", layer: L, kind: "Edge", env: "mock", name: "Biên số lượng: 0, âm, thập phân, 9.999, 10.000",
    pre: "Giỏ có 1 dòng, giới hạn 1–9.999 chiếc.", steps: "1. Ở giỏ, lần lượt gõ 0, -5, 1.5, 9999, 10000 vào ô số lượng rồi Enter<br>2. Đọc số lượng lưu sau mỗi lần",
    expected: "Số lượng luôn là số nguyên trong 1–9.999: giá trị sai bị từ chối hoặc đưa về biên gần nhất, không bao giờ lưu 0/âm/thập phân/quá 9.999.",
    run: async (t) => {
      const session = await t.open({ stockUnknown: true });
      await flows.addFirstInStock(session);
      await session.go("/cart");
      const seen = [];
      for (const value of ["0", "-5", "1.5", "9999", "10000"]) {
        const input = session.page.locator('.cart-lines .order-quantity input').first();
        await input.fill(value);
        await input.press("Enter");
        await session.page.waitForTimeout(450);
        const quantity = (await session.cartLines())[0]?.quantity;
        expect(Number.isInteger(quantity) && quantity >= 1 && quantity <= 9999, `Gõ ${value} → lưu ${quantity}`);
        seen.push(`${value}→${quantity}`);
      }
      expect(seen.at(-1) === "10000→9999" && seen.at(-2) === "9999→9999", `Biên trên sai: ${seen.join(", ")}`);
      return seen.join(", ");
    },
  },
  {
    id: "TC_BL_005", layer: L, kind: "Edge", env: "mock", name: "Giỏ tối đa 20 dòng sản phẩm",
    pre: "Giỏ đã có đủ 20 dòng (nạp sẵn).", steps: "1. Mở danh sách<br>2. Thêm một sản phẩm chưa có trong giỏ",
    expected: "Dòng thứ 21 bị từ chối kèm thông báo; giỏ vẫn 20 dòng.",
    run: async (t) => {
      const session = await t.open();
      await flows.addBySlug(session, "dev-preview-dczc02-26");
      const [line] = await session.cartLines();
      const lines = Array.from({ length: 20 }, (_, index) => ({ ...line, key: `qa-sku-${index}`, skuId: `qa-sku-${index}`, quantity: 1 }));
      await session.page.evaluate((value) => window.localStorage.setItem("hn-order-cart-v1", JSON.stringify({ version: 1, lines: value })), lines);
      await session.go("/products");
      const before = (await session.cartLines()).length;
      expect(before === 20, `Nạp sẵn ${before} dòng (cần 20)`);
      const add = session.page.locator(".order-add-button:not(.order-add-button--preorder)").first();
      const disabled = await add.isDisabled();
      if (!disabled) await add.click();
      await session.page.waitForTimeout(700);
      const after = (await session.cartLines()).length;
      expect(after === 20, `Giỏ thành ${after} dòng`);
      return `giỏ giữ 20 dòng; nút thêm ${disabled ? "bị khóa" : "báo giỏ đã đầy"}`;
    },
  },
  {
    id: "TC_BL_006", layer: L, kind: "Negative", env: "mock", name: "Form nhận hàng chặn dữ liệu thiếu/sai",
    pre: "Tấm Thông tin nhận hàng, giao tận nơi.", steps: "1. Xóa họ tên, nhập SĐT 12345, không chọn tỉnh/phường/địa chỉ<br>2. Bấm Xong<br>3. Sửa từng lỗi: tên 1 ký tự, SĐT chữ cái",
    expected: "Tấm không đóng, chưa đặt được hàng; mỗi ô sai có thông báo riêng, ô sai đầu tiên được focus.",
    run: async (t) => {
      const session = await t.open();
      await flows.addFirstInStock(session);
      await flows.openCheckout(session);
      await flows.fillRecipient(session, { name: "", phone: "12345", method: "DELIVERY" });
      await flows.review(session);
      const errors = { name: await fieldError(session, "full_name"), phone: await fieldError(session, "phone"), province: await fieldError(session, "province_code"), address: await fieldError(session, "address") };
      expect(errors.name && errors.phone && (errors.province || errors.address), `Thiếu thông báo lỗi: ${JSON.stringify(errors)}`);
      expect(await session.page.locator(".order-form-sheet").count() === 1 && await session.page.locator(".order-place > b").count() === 0, "Tấm đóng hoặc nút Đặt hàng mở dù form sai");
      const focused = await session.page.evaluate(() => document.activeElement?.id);
      expect(focused === "order-full_name", `Focus ở ${focused}, không phải ô sai đầu tiên`);
      await session.page.fill("#order-full_name", "A");
      await session.page.fill("#order-phone", "abcdefghij");
      await flows.review(session);
      expect(await fieldError(session, "full_name") && await fieldError(session, "phone"), "Tên 1 ký tự hoặc SĐT chữ cái lọt qua");
      return `lỗi: tên "${errors.name}", SĐT "${errors.phone}", địa chỉ "${errors.province ?? errors.address}"`;
    },
  },
  {
    id: "TC_BL_007", layer: L, kind: "Edge", env: "mock", name: "Số điện thoại +84 / có dấu cách được nhận và chuẩn hóa",
    pre: "SĐT nhập \"+84 901 234 567\".", steps: "1. Điền form với SĐT dạng quốc tế có dấu cách<br>2. Đặt hàng<br>3. Đọc SĐT máy chủ nhận",
    expected: "Form chấp nhận; máy chủ nhận dạng chuẩn 0901234567.",
    run: async (t) => {
      const session = await t.open();
      await flows.addFirstInStock(session);
      await toConfirm(session, { phone: "+84 901 234 567" });
      await flows.placeOrder(session);
      const order = (await session.mockServer()).orders.at(-1);
      expect(order.phone === "0901234567", `Máy chủ nhận SĐT "${order.phone}"`);
      return `"+84 901 234 567" → "${order.phone}"`;
    },
  },
  {
    id: "TC_BL_008", layer: L, kind: "Edge", env: "mock", name: "Họ tên 60 ký tự có dấu và số; ghi chú 500 ký tự có emoji",
    pre: "Tên dài đúng 60 ký tự gồm chữ có dấu tiếng Việt và số; ghi chú 500 ký tự.", steps: "1. Điền form<br>2. Đặt hàng<br>3. So dữ liệu máy chủ nhận",
    expected: "Đơn tạo được; tên và ghi chú lưu nguyên vẹn, không cắt, không lỗi mã hóa.",
    run: async (t) => {
      const session = await t.open();
      const name = `Nguyễn Thị Ánh Tuyết Trần Lê 2 ${"ơ".repeat(100)}`.slice(0, 60);
      const note = `Giao giờ hành chính 😀 "gọi trước" & để ở bảo vệ. ${"ghi chú ".repeat(200)}`.slice(0, 500);
      await flows.addFirstInStock(session);
      await flows.openCheckout(session);
      await flows.fillRecipient(session, { name });
      await flows.fillNote(session, note);
      await flows.review(session);
      await flows.placeOrder(session);
      const order = (await session.mockServer()).orders.at(-1);
      expect(order.full_name === name.trim(), `Tên lưu khác: ${order.full_name.length} ký tự`);
      expect(order.note === note.trim(), `Ghi chú lưu ${order.note?.length} ký tự`);
      return `tên ${order.full_name.length} ký tự, ghi chú ${order.note.length} ký tự, giữ nguyên emoji và dấu`;
    },
  },
  {
    id: "TC_BL_009", layer: L, kind: "Positive", env: "mock", name: "Mã HOANAM5 giảm 5% (làm tròn xuống nghìn, tối đa 200.000 ₫)",
    pre: "Tiền hàng 1.290.000 ₫, mã HOANAM5 áp dụng cho đơn từ 1.000.000 ₫.", steps: "1. Điền thông tin nhận hàng<br>2. Nhập HOANAM5, Áp dụng<br>3. Đặt hàng",
    expected: "Giảm 64.000 ₫ (5% = 64.500, làm tròn xuống nghìn); tổng = tiền hàng − giảm; máy chủ tính đúng như màn hình.",
    run: async (t) => {
      const session = await t.open();
      await flows.addFirstInStock(session);
      await toConfirm(session);
      expect(await flows.applyVoucher(session.page, "hoanam5") === null, "Mã HOANAM5 không áp dụng được");
      const shown = await totals(session);
      await flows.placeOrder(session);
      const { accepted } = (await session.mockServer()).orders.at(-1);
      expect(accepted.discount === 64_000, `Máy chủ giảm ${accepted.discount}`);
      expect(money(shown["Mã giảm giá"]) === 64_000 && money(shown["Tổng tiền"]) === 1_226_000, `Màn hình: ${JSON.stringify(shown)}`);
      expect(accepted.total === 1_226_000, `Tổng máy chủ ${accepted.total}`);
      return `giảm ${accepted.discount}, tổng ${accepted.total} (màn hình khớp máy chủ)`;
    },
  },
  {
    id: "TC_BL_010", layer: L, kind: "Negative", env: "mock", name: "Mã sai và mã chưa đủ điều kiện bị từ chối rõ ràng",
    pre: "Giỏ 790.000 ₫ (DDF07-100), dưới mức 1.000.000 ₫ của HOANAM5.", steps: "1. Nhập mã SAIMA<br>2. Nhập HOANAM5<br>3. Đóng tấm chọn mã rồi đặt hàng",
    expected: "Cả hai mã báo lỗi kèm lý do, không trừ tiền; mã lỗi không bao giờ được gắn vào đơn; đóng tấm chọn mã thì đặt hàng bình thường.",
    run: async (t) => {
      const session = await t.open();
      await flows.addBySlug(session, "dev-preview-ddf07-100");
      await toConfirm(session);
      const messages = [];
      for (const code of ["SAIMA", "HOANAM5"]) {
        const message = await flows.applyVoucher(session.page, code);
        expect(message && message.length > code.length + 5, `Mã ${code} không báo lý do ("${message}")`);
        messages.push(message);
        await session.page.locator('.voucher-sheet button[aria-label="Đóng"]').click();
        await session.page.waitForSelector(".voucher-sheet", { state: "detached", timeout: 5000 });
        expect(await session.page.locator(".voucher-row.is-applied").count() === 0, `Mã ${code} lỗi mà vẫn gắn vào đơn`);
        expect((await totals(session))["Mã giảm giá"] === undefined, `Mã ${code} vẫn trừ tiền`);
      }
      await flows.placeOrder(session);
      const { accepted } = (await session.mockServer()).orders.at(-1);
      expect(!accepted.discount, "Đơn vẫn có giảm giá");
      return messages.join(" | ");
    },
  },
  {
    id: "TC_BL_011", layer: L, kind: "Edge", env: "mock", name: "Ngưỡng miễn phí giao hàng 2.000.000 ₫",
    pre: "DJZ03-6 giá 590.000 ₫/chiếc; phí giao 30.000 ₫.", steps: "1. Giao tận nơi với 3 chiếc (1.770.000 ₫)<br>2. Tăng lên 4 chiếc (2.360.000 ₫)",
    expected: "Dưới ngưỡng tính 30.000 ₫; đạt ngưỡng thì phí = 0 và hiện Miễn phí.",
    run: async (t) => {
      const fees = [];
      for (const quantity of [3, 4]) {
        const session = await t.open();
        await flows.addBySlug(session, "dev-preview-djz03-6", quantity);
        await flows.openCheckout(session);
        await flows.fillRecipient(session, { method: "DELIVERY" });
        await flows.fillDelivery(session);
        await flows.review(session);
        const shown = await totals(session);
        await flows.placeOrder(session);
        const { accepted } = (await session.mockServer()).orders.at(-1);
        fees.push({ quantity, subtotal: accepted.subtotal, fee: accepted.shipping_fee, shown: shown["Phí giao hàng"] });
        await session.close();
      }
      expect(fees[0].fee === 30_000 && fees[0].subtotal < 2_000_000, `3 chiếc: ${JSON.stringify(fees[0])}`);
      expect(fees[1].fee === 0 && /Miễn phí/.test(fees[1].shown) && fees[1].subtotal >= 2_000_000, `4 chiếc: ${JSON.stringify(fees[1])}`);
      return fees.map((item) => `${item.quantity} chiếc: tiền hàng ${item.subtotal}, phí ${item.fee}`).join("; ");
    },
  },
  {
    id: "TC_BL_012", layer: L, kind: "Edge", env: "mock", name: "Giá sỉ theo thùng: đổi bậc đúng tại biên",
    pre: "D130109 giá 90.000 ₫, thùng 24 chiếc: từ 1 thùng −3% (87.300), từ 5 thùng −6% (84.600).", steps: "1. Đặt số lượng 23, 24, 119, 120<br>2. Đọc đơn giá và thành tiền mỗi dòng",
    expected: "23 → 90.000; 24 → 87.300; 119 → 87.300; 120 → 84.600. Thành tiền = đơn giá × số lượng, là số nguyên.",
    run: async (t) => {
      const session = await t.open();
      await flows.addBySlug(session, "dev-preview-d130109", 23);
      await session.go("/cart");
      const got = [];
      for (const [quantity, unit] of [[23, 90_000], [24, 87_300], [119, 87_300], [120, 84_600]]) {
        const input = session.page.locator('.cart-lines .order-quantity input').first();
        await input.fill(String(quantity));
        await input.press("Enter");
        const shown = await totals(session);
        expect(money(shown["Tiền hàng"]) === unit * quantity, `${quantity} chiếc: tiền hàng ${shown["Tiền hàng"]}, mong đợi ${unit * quantity}`);
        got.push(`${quantity}×${unit}=${unit * quantity}`);
      }
      return got.join("; ");
    },
  },
  {
    id: "TC_BL_013", layer: L, kind: "Positive", env: "mock", name: "Hủy đơn đang chờ và không hủy được lần hai",
    pre: "Đơn mới tạo, trạng thái cho phép hủy.", steps: "1. Đặt một đơn<br>2. Tra cứu đơn bằng mã + SĐT, bấm Hủy đơn, chọn lý do, xác nhận<br>3. Tìm lại nút Hủy đơn",
    expected: "Đơn chuyển Đã hủy kèm lý do; nút Hủy đơn biến mất; máy chủ chỉ ghi một lần hủy.",
    run: async (t) => {
      const session = await t.open();
      const code = await flows.orderPickup(session);
      await flows.openOrder(session, code);
      await session.page.getByRole("button", { name: "Hủy đơn" }).click();
      await session.page.waitForSelector(".hn-sheet__panel");
      await session.page.waitForTimeout(500);
      await flows.pick(session.page, 'input[name="cancel-reason"]');
      const hit = await measure.isTopmost(session.page, ".order-button--danger");
      expect(hit?.visible && hit.topmost, `Nút xác nhận Hủy đơn bị che hoặc nằm ngoài màn hình: ${JSON.stringify(hit)}`);
      await session.page.locator(".order-button--danger").click();
      await session.page.waitForFunction(() => /Đã hủy/.test(document.querySelector(".order-status-card")?.textContent ?? ""), null, { timeout: 12_000 });
      await session.page.waitForTimeout(600);
      expect(await session.page.getByRole("button", { name: "Hủy đơn" }).count() === 0, "Vẫn còn nút Hủy đơn sau khi hủy");
      const server = await session.mockServer();
      expect(Object.keys(server.cancelKeys).length === 1 && server.orders.at(-1).cancelled, "Máy chủ không ghi đúng một lần hủy");
      return `${code} → Đã hủy, 1 khóa hủy, không còn nút Hủy đơn`;
    },
  },
  {
    id: "TC_BL_014", layer: L, kind: "Positive", env: "mock", name: "Mua lại đơn cũ đưa đúng sản phẩm và số lượng vào giỏ",
    pre: "Đã có một đơn 3 chiếc DJZ03-6.", steps: "1. Đặt đơn 3 chiếc<br>2. Mở Đơn hàng của tôi, bấm Mua lại",
    expected: "Giỏ có đúng sản phẩm đó với số lượng 3.",
    run: async (t) => {
      const session = await t.open();
      await flows.addBySlug(session, "dev-preview-djz03-6", 3);
      await toConfirm(session);
      await flows.placeOrder(session);
      await session.go("/orders", 600);
      await session.page.locator("button", { hasText: "Mua lại" }).first().click();
      await session.page.waitForTimeout(1800);
      const lines = await session.cartLines();
      expect(lines.length === 1 && lines[0].quantity === 3 && /djz03-6/i.test(lines[0].product.slug), `Giỏ sau Mua lại: ${JSON.stringify(lines.map((line) => [line.product.slug, line.quantity]))}`);
      return "giỏ: dev-preview-djz03-6 × 3";
    },
  },
  {
    id: "TC_BL_015", layer: L, kind: "Negative", env: "mock", name: "Tra cứu đơn: đúng mã + đúng SĐT mới xem được",
    pre: "Đơn mẫu PV-900001 đặt bằng SĐT 0901234567.", steps: "1. Tra PV-900001 với SĐT sai 0900000000<br>2. Tra với SĐT đúng<br>3. Tra mã không tồn tại",
    expected: "SĐT sai và mã sai cùng báo không tìm thấy (không lộ đơn có tồn tại hay không); SĐT đúng mở chi tiết đơn.",
    run: async (t) => {
      const session = await t.open();
      const lookup = async (code, phone) => {
        await session.go("/orders", 400);
        await session.page.locator(".order-lookup input, form input").nth(0).fill(code);
        await session.page.locator(".order-lookup input, form input").nth(1).fill(phone);
        await session.page.getByRole("button", { name: /Tra cứu/ }).click();
        await session.page.waitForTimeout(1800);
        return { url: session.page.url(), text: await session.text(".hn-content") };
      };
      const wrongPhone = await lookup("PV-900001", "0900000000");
      const wrongCode = await lookup("PV-123456", "0901234567");
      expect(!/Nguyễn|12 Lê|Tiền hàng|Tổng tiền/.test(wrongPhone.text) && /không tìm thấy|kiểm tra lại/i.test(wrongPhone.text), `SĐT sai vẫn lộ thông tin: ${wrongPhone.text.slice(0, 120)}`);
      const message = (text) => text.split("\n").find((line) => /không tìm thấy|kiểm tra lại/i.test(line));
      expect(message(wrongPhone.text) === message(wrongCode.text), `Hai thông báo khác nhau: "${message(wrongPhone.text)}" / "${message(wrongCode.text)}"`);
      const right = await lookup("PV-900001", "0901234567");
      expect(/PV-900001/.test(right.text) && /orders\/PV-900001/.test(right.url), "SĐT đúng không mở được đơn");
      return `sai SĐT và sai mã cùng báo "${message(wrongPhone.text)}"; đúng thì mở đơn`;
    },
  },
  {
    id: "TC_BL_016", layer: L, kind: "Positive", env: "mock", name: "Xóa dòng trong giỏ có Hoàn tác",
    pre: "Giỏ có 1 dòng số lượng 3.", steps: "1. Bấm thùng rác<br>2. Bấm Hoàn tác trong 5 giây",
    expected: "Dòng trở lại đúng vị trí, đúng số lượng.",
    run: async (t) => {
      const session = await t.open();
      await flows.addBySlug(session, "dev-preview-djz03-6", 3);
      await session.go("/cart");
      await session.page.locator(".cart-line__remove").first().click();
      await session.page.waitForTimeout(500);
      expect((await session.cartLines()).length === 0, "Dòng chưa bị xóa");
      await session.page.getByText("Hoàn tác").first().click();
      await session.page.waitForTimeout(600);
      const lines = await session.cartLines();
      expect(lines.length === 1 && lines[0].quantity === 3, `Sau Hoàn tác: ${JSON.stringify(lines.map((line) => line.quantity))}`);
      return "xóa → Hoàn tác → 1 dòng × 3";
    },
  },
  {
    id: "TC_BL_017", layer: L, kind: "Positive", env: "mock", name: "Lưu / bỏ lưu sản phẩm",
    pre: "Chưa lưu sản phẩm nào.", steps: "1. Bấm tim ở hai thẻ<br>2. Mở Sản phẩm đã lưu<br>3. Bỏ tim một sản phẩm",
    expected: "Danh sách đã lưu có 2 rồi còn 1 sản phẩm; lưu lại sau khi tải lại trang.",
    run: async (t) => {
      const session = await t.open();
      await session.go("/products");
      for (const index of [0, 1]) await session.page.locator(".product-card__save").nth(index).click();
      await session.go("/saved", 500);
      expect(await session.page.locator(".product-card").count() === 2, "Đã lưu không đủ 2 sản phẩm");
      await session.page.locator(".product-card__save").first().click();
      await session.page.reload();
      await session.settle();
      await session.page.waitForTimeout(600);
      const left = await session.page.locator(".product-card").count();
      expect(left === 1, `Sau khi bỏ lưu và tải lại còn ${left}`);
      return "lưu 2 → bỏ 1 → tải lại còn 1";
    },
  },
  {
    id: "TC_BL_018", layer: L, kind: "Positive", env: "mock", name: "Tìm kiếm không dấu, theo mã, ký tự đặc biệt",
    pre: "12 sản phẩm mẫu.", steps: "1. Tìm \"may van vit\" (không dấu)<br>2. Tìm mã DCPL2045<br>3. Tìm \"%$#@!<>\" và chuỗi 300 ký tự",
    expected: "Không dấu và mã đều ra đúng sản phẩm; chuỗi lạ ra trạng thái không có kết quả, không lỗi.",
    run: async (t) => {
      const session = await t.open();
      const search = async (term) => {
        await session.go(`/products?q=${encodeURIComponent(term)}`, 600);
        return { cards: await session.page.locator(".product-card").count(), text: await session.text(".hn-content") };
      };
      const plain = await search("may van vit");
      const code = await search("DCPL2045");
      const weird = await search("%$#@!<>");
      const long = await search("x".repeat(300));
      expect(plain.cards >= 1 && /vặn vít/i.test(plain.text), "Tìm không dấu không ra kết quả");
      expect(code.cards >= 1 && /DCPL2045/.test(code.text), "Tìm theo mã không ra kết quả");
      expect(weird.cards === 0 && long.cards === 0 && !session.pageErrors.length, `Chuỗi lạ: ${weird.cards}/${long.cards} thẻ, lỗi ${session.pageErrors[0]}`);
      return `"may van vit" → ${plain.cards} sp; "DCPL2045" → ${code.cards} sp; chuỗi lạ → 0, không lỗi`;
    },
  },
  {
    id: "TC_BL_019", layer: L, kind: "Positive", env: "mock", name: "Lọc theo tình trạng hàng",
    pre: "Có cả hàng sẵn và hàng đặt trước.", steps: "1. Mở danh sách<br>2. Chọn Sẵn hàng, rồi Đặt trước, rồi Tất cả",
    expected: "Mỗi bộ lọc chỉ hiện đúng nhóm; tổng hai nhóm bằng Tất cả.",
    run: async (t) => {
      const session = await t.open();
      await session.go("/products");
      const count = async (index) => {
        await session.page.locator(".availability-filter__options button").nth(index).click();
        await session.page.waitForTimeout(1200);
        return session.page.evaluate(() => ({ cards: document.querySelectorAll(".product-card").length, preorder: document.querySelectorAll(".product-card .order-add-button--preorder").length }));
      };
      const all = await count(0);
      const stock = await count(1);
      const pre = await count(2);
      expect(stock.preorder === 0 && stock.cards > 0, `Sẵn hàng lẫn đặt trước: ${JSON.stringify(stock)}`);
      expect(pre.cards === pre.preorder && pre.cards > 0, `Đặt trước lẫn hàng khác: ${JSON.stringify(pre)}`);
      expect(stock.cards + pre.cards === all.cards, `${stock.cards} + ${pre.cards} ≠ ${all.cards}`);
      return `tất cả ${all.cards} = sẵn hàng ${stock.cards} + đặt trước ${pre.cards}`;
    },
  },
  {
    id: "TC_BL_020", layer: L, kind: "Negative", env: "http", name: "Máy chủ tắt cờ đặt hàng: ẩn mua hàng, còn gửi yêu cầu",
    pre: "Cấu hình thật của máy chủ DEV hiện chưa bật feature_flags.orders.", steps: "1. Mở danh sách và chi tiết với cấu hình thật<br>2. Mở /cart",
    expected: "Không có nút Thêm vào giỏ/Mua ngay; /cart báo đặt hàng trực tuyến chưa mở và dẫn sang gửi yêu cầu.",
    run: async (t) => {
      const session = await t.open({ fakeApi: { orders: false } });
      await session.go("/products");
      await session.page.waitForSelector(".product-card", { timeout: 12_000 });
      const buy = await session.page.locator(".order-add-button").count();
      expect(buy === 0, `Vẫn có ${buy} nút mua khi cờ tắt`);
      await session.go("/cart", 500);
      const text = (await session.text(".hn-content")).replace(/\u00a0/g, " ");
      expect(/chưa mở/i.test(text) && /yêu cầu/i.test(text), `Màn /cart khi cờ tắt: ${text.slice(0, 100)}`);
      return "cờ orders tắt: 0 nút mua, /cart dẫn sang gửi yêu cầu tư vấn";
    },
  },
  {
    id: "TC_BL_021", layer: L, kind: "Negative", env: "http", name: "Sản phẩm trong giỏ vừa hết hàng: chặn đặt cho tới khi xóa",
    pre: "Giỏ có 1 sản phẩm; máy chủ báo sản phẩm đó không còn bán.", steps: "1. Thêm vào giỏ<br>2. Máy chủ trả sản phẩm là missing<br>3. Mở lại giỏ",
    expected: "Dòng được đánh dấu hết hàng; nút Đặt hàng khóa kèm hướng dẫn xóa.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true });
      await flows.addFirstInStock(session);
      session.api.on((call) => call.route === "/products" && call.query.has("ids[]"), (call) => ({ json: session.api.envelope({ items: [], missing_ids: call.query.getAll("ids[]") }) }));
      await session.go("/cart", 1200);
      const text = await session.text(".hn-content");
      expect(/hết hàng|ngừng bán/i.test(text), `Không báo hết hàng: ${text.slice(0, 120)}`);
      expect(await session.page.locator(".order-sticky-bar .order-place").getAttribute("aria-disabled") === "true", "Nút Đặt hàng không bị khóa");
      return "dòng báo hết hàng/ngừng bán, nút Đặt hàng khóa";
    },
  },
  {
    id: "TC_BL_022", layer: L, kind: "Edge", env: "http", name: "Giá đổi sau khi đã cho vào giỏ: cập nhật và báo cho khách",
    pre: "Sản phẩm trong giỏ 1.290.000 ₫; máy chủ đổi giá thành 1.350.000 ₫.", steps: "1. Thêm vào giỏ<br>2. Máy chủ trả giá mới<br>3. Mở lại giỏ",
    expected: "Giỏ hiện giá mới, có dòng báo giá vừa cập nhật; tiền hàng tính theo giá mới.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true });
      await flows.addFirstInStock(session);
      session.api.on((call) => call.route === "/products" && call.query.has("ids[]"), (call, defaults) => {
        const reply = defaults(call);
        return { json: { ...reply.json, data: { ...reply.json.data, items: reply.json.data.items.map((item) => ({ ...item, price: 1_350_000 })) } } };
      });
      await session.go("/cart", 1200);
      const shown = await totals(session);
      const text = await session.text(".hn-content");
      expect(money(shown["Tiền hàng"]) === 1_350_000, `Tiền hàng ${shown["Tiền hàng"]} (mong đợi 1.350.000)`);
      expect(/vừa được cập nhật/i.test(text), "Không báo giá vừa đổi");
      return "tiền hàng 1.350.000 ₫ theo giá mới, có thông báo giá cập nhật";
    },
  },
  {
    id: "TC_BL_023", layer: L, kind: "Edge", name: "Phân quyền theo vai trò, duyệt đa cấp, ủy quyền duyệt",
    pre: "Mini App là cửa hàng công khai, không có đăng nhập hay vai trò.", steps: "—", expected: "—",
    na: "Không áp dụng cho Mini App (khách vãng lai, không vai trò). Phân quyền/duyệt đơn nằm ở WMS phía máy chủ: xem nhóm INFRA/HA và danh sách bàn giao DEV.",
  },
  {
    id: "TC_BL_026", layer: L, kind: "Edge", env: "mock", name: "Đơn chỉ có hàng chờ báo giá: không hiện 0 ₫, đặt được, mọi màn ghi \"Chờ báo giá\"",
    pre: "Giỏ chỉ có Bàn cắt gạch D211508 (chưa có giá).", steps: "1. Mở giỏ<br>2. Điền người nhận, đặt hàng<br>3. Xem màn thành công và chi tiết đơn",
    expected: "Tổng tiền ghi \"Chờ báo giá\" ở giỏ, màn thành công, chi tiết đơn và danh sách đơn (kể cả đơn giao tận nơi có phí); không đâu có \"0 ₫\"; không hiện dòng còn thiếu bao nhiêu để miễn phí giao hàng.",
    run: async (t) => {
      const session = await t.open({ width: 384, height: 785 });
      const zero = async (where) => { const text = (await session.text(".hn-content")).replace(/\u00a0/g, " "); expect(!/(^|[^\d.])0 ₫/.test(text), `${where} hiện 0 ₫: ${text.match(/.{0,40}[^\d.]0 ₫/)?.[0]}`); expect(/Chờ báo giá/.test(text), `${where} không ghi Chờ báo giá`); return text; };
      await flows.addBySlug(session, "dev-preview-d211508");
      await session.go("/cart", 900);
      const cart = await zero("Giỏ hàng");
      expect(!/Mua thêm/.test(cart), "Giỏ chờ báo giá vẫn mời mua thêm để miễn phí giao hàng");
      await flows.openCheckout(session);
      await flows.fillRecipient(session);
      await flows.saveSheet(session.page);
      const code = await flows.placeOrder(session);
      await zero("Màn thành công");
      await flows.openOrder(session, code);
      await zero("Chi tiết đơn");
      // Giao tận nơi có phí giao nên tổng khác 0: danh sách đơn vẫn phải ghi Chờ báo giá.
      await flows.addBySlug(session, "dev-preview-d211508");
      await flows.openCheckout(session);
      await flows.fillRecipient(session, { method: "DELIVERY" });
      await flows.fillDelivery(session);
      await flows.saveSheet(session.page);
      const delivered = await flows.placeOrder(session);
      await session.go("/orders", 900);
      const money = (await session.page.locator(".order-peek", { hasText: delivered }).locator(".order-peek__foot strong").innerText()).trim();
      expect(money === "Chờ báo giá", `Danh sách đơn ghi ${money}`);
      return `đơn ${code}: Chờ báo giá ở giỏ, màn thành công và chi tiết đơn`;
    },
  },
  {
    id: "TC_BL_027", layer: L, kind: "Negative", env: "http", name: "Máy chủ từ chối một dòng hàng lúc đặt: app đưa khách tới đúng dòng đó",
    pre: "Giỏ có 1 sản phẩm; máy chủ trả lỗi cho items.0.product_id khi đặt.", steps: "1. Điền đủ, bấm Đặt hàng<br>2. Máy chủ báo sản phẩm vừa hết hàng",
    expected: "Dòng hàng được đánh dấu kèm lời của máy chủ và nằm trong màn; thanh đặt hàng ghi lý do chung; giỏ không mất, không tạo đơn.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true, width: 384, height: 785 });
      const { page, api } = session;
      await flows.addFirstInStock(session);
      api.on((call) => call.method === "POST" && call.route === "/orders", () => ({ status: 422, json: api.failure("PRODUCT_NOT_AVAILABLE", "Sản phẩm không còn hàng", { "items.0.product_id": ["Sản phẩm vừa hết hàng."] }) }));
      await flows.openCheckout(session);
      await flows.fillRecipient(session);
      await flows.saveSheet(page);
      await flows.placeOrder(session, { expectSuccess: false });
      const reason = await flows.failure(page);
      await page.waitForSelector(".cart-line.has-error .cart-line__stop", { timeout: 8000 });
      await page.waitForTimeout(900);
      const line = await page.evaluate(() => { const node = document.querySelector(".cart-line.has-error .cart-line__stop"), box = node.getBoundingClientRect(), bar = document.querySelector(".order-sticky-bar").getBoundingClientRect(); return { text: node.textContent.trim(), shown: box.top >= 50 && box.bottom <= bar.top }; });
      expect(line.text === "Sản phẩm vừa hết hàng." && line.shown, `Dòng lỗi: ${JSON.stringify(line)}`);
      expect(/hết hàng hoặc ngừng bán/.test(reason), `Lý do ở thanh đặt hàng: ${reason}`);
      expect(await page.locator(".cart-line").count() === 1, "Giỏ bị mất hàng sau khi đơn hỏng");
      return `"${line.text}" hiện tại đúng dòng, trong màn; giỏ còn nguyên`;
    },
  },
  {
    id: "TC_BL_028", layer: L, kind: "Negative", env: "http", name: "Máy chủ lỗi lúc kiểm tra mã giảm giá: có nút Thử lại, không báo nhầm là mã không dùng được",
    pre: "Giỏ có 1 sản phẩm; đang chạy mã HOANAM5; máy chủ trả 500 khi hỏi giá mã.", steps: "1. Mở tấm Mã giảm giá<br>2. Máy chủ chạy lại, bấm Thử lại<br>3. Chọn mã, dùng mã<br>4. Máy chủ lại hỏng, mở lại giỏ",
    expected: "Tấm ghi \"Chưa kiểm tra được mã giảm giá\" kèm nút Thử lại, không xếp mã vào nhóm \"Chưa dùng được\"; thử lại thì mã hiện ra và dùng được; ở giỏ mã đang dùng mà hỏi không được cũng có nút Thử lại.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true, width: 384, height: 785 });
      const { page, api } = session;
      let down = true;
      api.on((call) => call.route === "/promotions", () => ({ json: api.envelope([{ id: 1, title: "Giảm 5% cho đơn từ 1 triệu", badge: "-5%", voucher_code: "HOANAM5", tone: "primary" }]) }));
      api.on((call) => call.route === "/vouchers/quote", () => down ? { status: 500, json: api.failure("INTERNAL_ERROR") }
        : { json: api.envelope({ code: "HOANAM5", title: "Giảm 5%", discount: 64_500, shipping_discount: 0, min_subtotal: 1_000_000, ends_at: null }) });
      await flows.addFirstInStock(session);
      await session.go("/cart", 900);
      await page.locator(".voucher-row").first().click();
      await page.waitForSelector(".voucher-sheet__retry", { timeout: 10_000 });
      const failed = await session.text(".voucher-sheet__list");
      expect(/Chưa kiểm tra được mã giảm giá/.test(failed) && !/Chưa dùng được/.test(failed), `Tấm mã lúc máy chủ lỗi: ${failed}`);
      down = false;
      await page.locator(".voucher-sheet__retry button").click();
      await page.waitForSelector('.voucher-sheet__list [role="radio"]', { timeout: 10_000 });
      await page.locator('.voucher-sheet__list [role="radio"]').first().click();
      await page.locator(".voucher-sheet__apply").click();
      await page.waitForSelector(".voucher-row.is-applied", { timeout: 8000 });
      await page.waitForSelector(".voucher-sheet", { state: "detached", timeout: 5000 });
      down = true;
      await session.go("/cart", 900);
      const row = page.locator(".voucher-row-wrap .order-field-error");
      await row.waitFor({ timeout: 10_000 });
      expect(/Chưa kiểm tra được mã HOANAM5/.test(await row.innerText()), `Dòng mã ở giỏ: ${await row.innerText()}`);
      down = false;
      await row.locator("button", { hasText: "Thử lại" }).click();
      await page.waitForSelector(".voucher-row.is-applied", { timeout: 8000 });
      return "tấm mã và dòng mã ở giỏ đều thử lại được, mã HOANAM5 dùng lại sau khi máy chủ chạy";
    },
  },
];
