/* Lớp 3: Data & Database; lớp 4: Cache & State. */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { expect, flows, money, backend } = require("./lib.cjs");

const D = "Data";
const C = "Cache/State";
const KEYS = ["hn-order-cart-v1", "hn-order-history-v1", "hn-checkout-recipient-v1", "hn-search-recent-v1", "hn-dev-mock-commerce-v1", "hn-oa-followed-v1"];
const toConfirm = async (session, recipient) => {
  await flows.openCheckout(session);
  await flows.fillRecipient(session, recipient);
  await flows.review(session);
};

module.exports = [
  {
    id: "TC_DB_001", layer: D, kind: "Edge", env: "mock", name: "Tiền là số nguyên đồng, công thức tổng khớp từng dòng",
    pre: "2 dòng: DCPL2045 × 1 (1.290.000) + DJZ03-6 × 2 (590.000); mã HOANAM5.", steps: "1. Đặt đơn nhận tại cửa hàng có mã giảm giá<br>2. Đọc bản ghi đơn phía máy chủ mẫu",
    expected: "Tiền hàng 2.470.000 = tổng thành tiền các dòng; giảm 123.000 (5% = 123.500 làm tròn xuống nghìn); tổng 2.347.000; mọi số là số nguyên.",
    run: async (t) => {
      const session = await t.open();
      await flows.addBySlug(session, "dev-preview-dcpl2045", 1);
      await flows.addBySlug(session, "dev-preview-djz03-6", 2);
      await toConfirm(session);
      expect(await flows.applyVoucher(session.page, "HOANAM5") === null, "Mã HOANAM5 không áp dụng được");
      await flows.placeOrder(session);
      const order = (await session.mockServer()).orders.at(-1);
      const lineSum = order.items.reduce((sum, item) => sum + item.line_total, 0);
      const { subtotal, discount, shipping_fee: fee, total } = order.accepted;
      expect([subtotal, discount, fee, total, ...order.items.flatMap((item) => [item.unit_price, item.line_total])].every(Number.isInteger), "Có số tiền không phải số nguyên");
      expect(subtotal === 2_470_000 && lineSum === subtotal, `Tiền hàng ${subtotal}, tổng dòng ${lineSum}`);
      expect(discount === 123_000 && total === subtotal - discount + fee && total === 2_347_000, `Giảm ${discount}, tổng ${total}`);
      expect(order.items.every((item) => item.line_total === item.unit_price * item.quantity), "Thành tiền dòng ≠ đơn giá × số lượng");
      return `tiền hàng ${subtotal} = Σ dòng; giảm ${discount}; phí ${fee}; tổng ${total}`;
    },
  },
  {
    id: "TC_DB_002", layer: D, kind: "Positive", env: "mock", name: "Giỏ hàng còn nguyên sau khi tải lại và mở lại app",
    pre: "Giỏ có 2 dòng, một dòng số lượng 3.", steps: "1. Thêm 2 sản phẩm<br>2. Tải lại trang<br>3. Đóng tab, mở tab mới",
    expected: "Cả hai lần giỏ vẫn đủ 2 dòng với đúng số lượng và giá.",
    run: async (t) => {
      const session = await t.open();
      await flows.addBySlug(session, "dev-preview-dcpl2045", 1);
      await flows.addBySlug(session, "dev-preview-djz03-6", 3);
      const before = (await session.cartLines()).map((line) => `${line.product.slug}×${line.quantity}`).join(",");
      await session.page.reload();
      await session.go("/cart", 400);
      const shown = await session.page.locator(".cart-lines > li, .cart-line").count();
      const page2 = await session.context.newPage();
      await page2.goto(session.url("/cart"));
      await page2.waitForSelector(".cart-lines", { timeout: 12_000 });
      const after = (await session.cartLines()).map((line) => `${line.product.slug}×${line.quantity}`).join(",");
      expect(shown >= 2 && before === after && /djz03-6×3/.test(after), `Trước: ${before} | sau: ${after} | số dòng hiện ${shown}`);
      return after;
    },
  },
  {
    id: "TC_DB_003", layer: D, kind: "Negative", env: "mock", name: "Dữ liệu lưu trên máy bị hỏng/sai phiên bản không làm sập app",
    pre: "6 kiểu dữ liệu hỏng ghi sẵn vào mọi khóa lưu trữ: JSON cụt, null, sai kiểu, phiên bản 99, số lượng âm, chuỗi 200 kB.", steps: "1. Ghi dữ liệu hỏng trước khi app chạy<br>2. Mở trang chủ, giỏ, đơn hàng, thanh toán",
    expected: "App vẫn dựng đủ 4 màn, không lỗi JavaScript; dữ liệu hỏng bị bỏ qua (giỏ coi như trống).",
    run: async (t) => {
      const payloads = ["{\"version\":1,\"lines\":[", "null", "[1,2,{\"a\":null}]", "{\"version\":99,\"lines\":[{\"key\":\"x\"}],\"entries\":[{}],\"recipient\":7}",
        "{\"version\":1,\"lines\":[{\"key\":\"k\",\"quantity\":-5,\"product\":null}],\"entries\":[{\"code\":5}],\"orders\":\"x\",\"orderKeys\":null}", "x".repeat(200_000)];
      for (const [index, payload] of payloads.entries()) {
        const session = await t.open({ initScript: `(() => { try { if (!sessionStorage.getItem("qa-seeded")) { ${JSON.stringify(KEYS)}.forEach((key) => localStorage.setItem(key, ${JSON.stringify(payload)})); sessionStorage.setItem("qa-seeded", "1"); } } catch {} })()` });
        for (const route of ["/home", "/cart", "/orders", "/checkout"]) {
          await session.go(route, 300);
          expect(await session.page.locator(".hn-shell:not(.hn-sheet-root)").count() === 1, `Kiểu ${index + 1}: ${route} không dựng được`);
        }
        expect(!session.pageErrors.length, `Kiểu ${index + 1}: lỗi JavaScript ${session.pageErrors[0]}`);
        expect((await session.cartLines()).every((line) => Number.isInteger(line.quantity) && line.quantity >= 1), `Kiểu ${index + 1}: giỏ giữ dòng không hợp lệ`);
        await session.close();
      }
      return `${payloads.length} kiểu dữ liệu hỏng × 4 màn: không lỗi, dữ liệu hỏng bị loại`;
    },
  },
  {
    id: "TC_DB_004", layer: D, kind: "Negative", env: "mock", name: "Bộ nhớ máy đầy/bị chặn: giỏ vẫn dùng được trong phiên",
    pre: "localStorage.setItem ném QuotaExceededError (WebView hết dung lượng hoặc chế độ riêng tư).", steps: "1. Mở danh sách<br>2. Thêm vào giỏ<br>3. Mở giỏ bằng nút trong app",
    expected: "Không lỗi JavaScript; sản phẩm có trong giỏ suốt phiên; app không treo.",
    run: async (t) => {
      const session = await t.open({ initScript: () => { Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); }; } });
      await flows.addFirstInStock(session);
      await session.page.locator("[data-cart-target]").first().click();
      await session.page.waitForSelector(".cart-lines", { timeout: 10_000 });
      expect(await session.storage("hn-order-cart-v1") === null, "Phép thử không hiệu lực: vẫn ghi được");
      expect(!session.pageErrors.length, `Lỗi JavaScript: ${session.pageErrors[0]}`);
      return "không ghi được bộ nhớ nhưng giỏ vẫn có 1 dòng trong phiên, không lỗi";
    },
  },
  {
    id: "TC_DB_005", layer: D, kind: "Edge", env: "mock", name: "Lịch sử đơn trên máy giới hạn 30, đơn mới nhất ở đầu",
    pre: "Đã có 35 đơn cũ trong lịch sử trên máy.", steps: "1. Nạp 35 đơn cũ<br>2. Đặt thêm một đơn",
    expected: "Lưu đúng 30 đơn, đơn vừa đặt đứng đầu, không trùng mã.",
    run: async (t) => {
      const session = await t.open();
      const first = await flows.orderPickup(session);
      const [entry] = await session.history();
      const old = Array.from({ length: 35 }, (_, index) => ({ ...entry, code: `PV-8${String(index).padStart(5, "0")}`, created_at: new Date(Date.UTC(2026, 0, 1 + index)).toISOString() }));
      await session.page.evaluate((entries) => window.localStorage.setItem("hn-order-history-v1", JSON.stringify({ version: 1, entries })), old);
      const second = await flows.orderPickup(session);
      const history = await session.history();
      expect(history.length === 30, `Lịch sử có ${history.length} đơn`);
      expect(history[0].code === second && second !== first, `Đơn đầu là ${history[0].code}, vừa đặt ${second}`);
      expect(new Set(history.map((item) => item.code)).size === 30, "Có mã đơn trùng");
      return `35 đơn cũ + 1 đơn mới → lưu 30, đầu danh sách ${second}`;
    },
  },
  {
    id: "TC_DB_006", layer: D, kind: "Edge", env: "mock", name: "Hai tab cùng mở: giỏ đồng bộ, không ghi đè lẫn nhau (Race Condition)",
    pre: "Tab A ở danh sách, tab B ở giỏ hàng, cùng một máy.", steps: "1. Tab A thêm sản phẩm<br>2. Xem tab B (không tải lại)<br>3. Tab B xóa dòng<br>4. Xem lại tab A",
    expected: "Tab B thấy sản phẩm ngay; sau khi B xóa, tab A cũng hết sản phẩm trong giỏ (thẻ trở lại nút Thêm vào giỏ).",
    run: async (t) => {
      const session = await t.open();
      await session.go("/products");
      const pageB = await session.context.newPage();
      await pageB.goto(session.url("/cart"));
      await pageB.waitForSelector(".hn-empty", { timeout: 12_000 });
      await session.page.locator(".order-add-button:not(.order-add-button--preorder)").first().click();
      await session.page.waitForSelector(".order-card-stepper", { timeout: 8000 });
      const synced = await pageB.waitForSelector(".cart-lines", { timeout: 4000 }).then(() => true, () => false);
      expect(synced, "Tab B không thấy sản phẩm vừa thêm ở tab A");
      await pageB.locator(".cart-line__remove").first().click();
      const cleared = await session.page.waitForFunction(() => !document.querySelector(".order-card-stepper"), null, { timeout: 4000 }).then(() => true, () => false);
      expect(cleared, "Tab A vẫn giữ sản phẩm đã bị xóa ở tab B");
      await session.page.waitForTimeout(400);
      expect((await session.cartLines()).length === 0, "Tab A ghi đè lại giỏ cũ lên bộ nhớ");
      return "A thêm → B thấy ngay; B xóa → A cập nhật; bộ nhớ không bị ghi đè";
    },
  },
  {
    id: "TC_DB_007", layer: D, kind: "Negative", env: "http", name: "Đặt hàng thất bại không để lại dữ liệu dở dang (Rollback phía app)",
    pre: "Máy chủ trả 500 cho POST /orders ở lần đầu.", steps: "1. Đặt hàng (máy chủ lỗi 500)<br>2. Kiểm tra giỏ, lịch sử<br>3. Máy chủ hoạt động lại, bấm Thử lại",
    expected: "Lần lỗi: báo lỗi thân thiện, giỏ còn nguyên, lịch sử chưa có đơn. Thử lại: thành công, đúng 1 đơn, cùng Idempotency-Key.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true });
      let broken = true;
      session.api.on((call) => call.method === "POST" && call.route === "/orders" && broken, () => ({ status: 500, json: session.api.failure("INTERNAL_ERROR", "boom at OrderService.java:42") }));
      await flows.addFirstInStock(session);
      await toConfirm(session);
      await flows.placeOrder(session, { expectSuccess: false });
      const message = await flows.failure(session.page);
      expect(!/OrderService|java|stack|INTERNAL_ERROR/i.test(message), `Lộ chi tiết máy chủ: ${message}`);
      expect((await session.cartLines()).length === 1 && (await session.history()).length === 0, "Giỏ bị dọn hoặc lịch sử đã ghi dù đơn lỗi");
      broken = false;
      await flows.retryOrder(session.page);
      await flows.orderCode(session.page, 25_000);
      const posts = session.api.calls.filter((call) => call.method === "POST" && call.route === "/orders");
      expect(posts.length === 2 && posts[0].headers["idempotency-key"] === posts[1].headers["idempotency-key"], `${posts.length} lần gửi, khóa ${posts.map((call) => call.headers["idempotency-key"]).join(" / ")}`);
      expect(session.api.state.created === 1 && (await session.history()).length === 1, `Máy chủ tạo ${session.api.state.created} đơn`);
      return `lỗi 500 → "${message.split("\n")[0]}"; thử lại cùng khóa → 1 đơn`;
    },
  },
  {
    id: "TC_DB_008", layer: D, kind: "Edge", env: "mock", name: "Múi giờ: ngày nhận hàng và giờ đặt tính theo giờ Việt Nam",
    pre: "Đồng hồ 22/12/2026 18:30 UTC = 01:30 ngày 23/12 giờ VN; máy khách đặt múi giờ Los Angeles.", steps: "1. Mở bước Nhận hàng<br>2. Đọc ngày nhận sớm nhất<br>3. Đặt đơn, đọc giờ đặt trong chi tiết đơn",
    expected: "Ngày sớm nhất là 24/12 (ngày mai theo giờ VN), không phải 23/12; giờ đặt hiển thị 23/12/2026, 01:30 dù máy ở múi giờ khác.",
    run: async (t) => {
      // Dời đồng hồ của trang (không đóng băng): Date trả 22/12/2026 18:30 UTC và vẫn chạy tiếp.
      const session = await t.open({
        timezone: "America/Los_Angeles",
        initScript: `(() => { const RealDate = Date; const offset = RealDate.UTC(2026, 11, 22, 18, 30) - RealDate.now();
          class ShiftedDate extends RealDate { constructor(...args) { if (args.length) super(...args); else super(RealDate.now() + offset); } static now() { return RealDate.now() + offset; } }
          window.Date = ShiftedDate; })()`,
      });
      await flows.addFirstInStock(session);
      await flows.openCheckout(session);
      await flows.fillRecipient(session, { method: "DELIVERY" });
      await flows.fillDelivery(session);
      await flows.openTime(session.page);
      const firstDate = await session.page.locator('input[name="requested_date"]').first().getAttribute("value");
      expect(firstDate === "2026-12-24", `Ngày nhận sớm nhất là ${firstDate} (mong đợi 2026-12-24)`);
      await flows.review(session);
      await flows.placeOrder(session);
      const code = (await session.history())[0].code;
      await flows.openOrder(session, code);
      const text = await session.text(".hn-content");
      expect(/01:3\d/.test(text) && /23\/12\/2026/.test(text), `Chi tiết đơn không hiện 23/12/2026, 01:30: ${text.match(/\d{2}:\d{2}[^\n]{0,20}/)?.[0]}`);
      return `ngày sớm nhất ${firstDate}; giờ đặt hiện 23/12/2026, 01:30 trên máy múi giờ Los Angeles`;
    },
  },
  {
    id: "TC_DB_009", layer: D, kind: "Positive", env: "mock", name: "Số liệu trên app khớp bản ghi máy chủ",
    pre: "Một đơn giao tận nơi 3 chiếc DJZ03-6.", steps: "1. Đặt đơn<br>2. So lịch sử trên máy, màn chi tiết đơn và bản ghi máy chủ",
    expected: "Mã đơn, tổng tiền, số dòng, số lượng giống nhau ở cả ba nơi.",
    run: async (t) => {
      const session = await t.open();
      await flows.addBySlug(session, "dev-preview-djz03-6", 3);
      await flows.openCheckout(session);
      await flows.fillRecipient(session, { method: "DELIVERY" });
      await flows.fillDelivery(session);
      await flows.review(session);
      await flows.placeOrder(session);
      const [entry] = await session.history();
      const order = (await session.mockServer()).orders.at(-1);
      await flows.openOrder(session, entry.code);
      const text = await session.text(".hn-content");
      expect(entry.code === order.accepted.code && entry.total === order.accepted.total && entry.item_count === order.items.length, `Lịch sử ${JSON.stringify([entry.code, entry.total])} ≠ máy chủ ${JSON.stringify([order.accepted.code, order.accepted.total])}`);
      expect(text.replace(/[^\d]/g, "").includes(String(order.accepted.total)) && text.includes(entry.code), "Chi tiết đơn hiện tổng khác máy chủ");
      expect(order.items[0].quantity === 3, `Máy chủ ghi số lượng ${order.items[0].quantity}`);
      return `${entry.code}: tổng ${entry.total} giống nhau ở lịch sử, chi tiết và máy chủ`;
    },
  },
  {
    id: "TC_DB_010", layer: D, kind: "Edge", name: "CSDL máy chủ: Transaction/Rollback, khóa duy nhất, chỉ mục, sao lưu",
    pre: "Cần quyền vào CSDL và log của máy chủ DEV.", steps: "1. Tạo đơn rồi làm lỗi giữa chừng bước trừ tồn → kiểm tra Rollback<br>2. Gửi 2 yêu cầu cùng Idempotency-Key song song → kiểm tra unique constraint<br>3. EXPLAIN các truy vấn danh sách/tra cứu<br>4. Diễn tập khôi phục bản sao lưu",
    expected: "Không có đơn mồ côi, không trừ tồn hai lần; truy vấn dùng chỉ mục; khôi phục được dữ liệu.",
    blocked: "Không có quyền truy cập CSDL/log máy chủ từ môi trường kiểm thử này, và API tạo đơn trên DEV chưa được phép ghi thử. Bàn giao DEV backend chạy.",
  },

  {
    id: "TC_CS_001", layer: C, kind: "Positive", env: "http", serial: true, name: "Dữ liệu khởi động được nhớ 30 giây, quá hạn thì lấy mới (Cache Invalidation)",
    pre: "Đã mở trang chủ một lần; /home phía máy chủ chậm 2,5 giây.", steps: "1. Tải lại trang trong vòng 30 giây<br>2. Sửa mốc lưu thành 31 giây trước rồi tải lại",
    expected: "Lần 1: nội dung hiện ngay từ bộ nhớ đệm (dưới 1,5 giây). Lần 2: bộ đệm hết hạn nên chờ dữ liệu mới từ máy chủ.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true });
      await session.go("/home");
      await session.page.waitForSelector(".product-card", { timeout: 15_000 });
      session.api.on((call) => call.route === "/home", (call, defaults) => ({ ...defaults(call), delayMs: 2500 }));
      const timeToContent = async () => {
        const begun = Date.now();
        await session.page.reload({ waitUntil: "commit" });
        await session.page.waitForSelector(".hero-slide, .product-card", { timeout: 15_000 });
        return Date.now() - begun;
      };
      const warm = await timeToContent();
      await session.page.evaluate(() => { const raw = JSON.parse(sessionStorage.getItem("hn-public-bootstrap-v1")); raw.savedAt -= 31_000; sessionStorage.setItem("hn-public-bootstrap-v1", JSON.stringify(raw)); });
      const stale = await timeToContent();
      expect(warm < 1500, `Trong 30 giây vẫn chờ máy chủ: ${warm}ms`);
      expect(stale >= 2400, `Bộ đệm hết hạn nhưng vẫn dùng dữ liệu cũ: ${stale}ms`);
      return `còn hạn: ${warm}ms (từ bộ đệm); hết hạn: ${stale}ms (lấy mới)`;
    },
  },
  {
    id: "TC_CS_002", layer: C, kind: "Positive", env: "mock", name: "Danh mục tỉnh/phường nhớ 7 ngày, hết hạn thì tải lại",
    pre: "Dịch vụ địa chỉ trả danh sách tỉnh.", steps: "1. Mở ô chọn tỉnh<br>2. Tải lại trang, mở lại<br>3. Sửa mốc lưu thành 8 ngày trước, tải lại, mở lại",
    expected: "Lần 2 không gọi mạng; lần 3 gọi lại đúng một lần.",
    run: async (t) => {
      const session = await t.open();
      let calls = 0;
      session.page.on("request", (request) => { if (/address-kit-proxy\/.*provinces/.test(request.url())) calls += 1; });
      const openPicker = async () => {
        await flows.openCheckout(session);
        await flows.pick(session.page, 'input[name="fulfillment_method"][value="DELIVERY"]');
        await session.page.locator("button#order-province_code").click();
        await session.page.waitForSelector(".location-sheet__list button", { timeout: 10_000 });
      };
      await flows.addFirstInStock(session);
      await openPicker();
      const first = calls;
      await openPicker();
      const second = calls - first;
      await session.page.evaluate(() => { for (const key of Object.keys(localStorage)) if (key.startsWith("hn.addresskit.v1.")) { const value = JSON.parse(localStorage.getItem(key)); value.at -= 8 * 24 * 3600 * 1000; localStorage.setItem(key, JSON.stringify(value)); } });
      await openPicker();
      const third = calls - first - second;
      expect(first >= 1 && second === 0 && third === 1, `Số lần gọi: lần đầu ${first}, còn hạn ${second}, hết hạn ${third}`);
      return `lần đầu ${first} lần gọi; còn hạn 0; sau 8 ngày ${third}`;
    },
  },
  {
    id: "TC_CS_003", layer: C, kind: "Positive", env: "mock", name: "Thông tin người nhận chỉ lưu khi khách đồng ý",
    pre: "Ô \"Lưu thông tin cho lần đặt sau\" mặc định không tích.", steps: "1. Đặt đơn không tích ô lưu, mở lại thanh toán<br>2. Đặt đơn có tích ô lưu, tải lại, mở lại thanh toán",
    expected: "Không tích: bộ nhớ máy không có họ tên/SĐT, lần sau không tự điền lại số đã nhập. Có tích: form điền sẵn đúng thông tin đã lưu.",
    run: async (t) => {
      const session = await t.open();
      await flows.addFirstInStock(session);
      await flows.openCheckout(session);
      await flows.fillRecipient(session, { name: "Lê Văn Không Lưu", phone: "0912345678" });
      await flows.review(session);
      await flows.placeOrder(session);
      expect(await session.storage("hn-checkout-recipient-v1") === null, "Đã lưu người nhận dù khách không đồng ý");
      expect(!/0912345678|Không Lưu/.test(JSON.stringify(await session.history())), "Lịch sử trên máy chứa họ tên/SĐT");
      await flows.addFirstInStock(session);
      await flows.openCheckout(session);
      await flows.editRecipient(session.page);
      expect(await session.page.inputValue("#order-phone") !== "0912345678", "Form điền lại SĐT đã nhập dù khách không lưu");
      await flows.fillRecipient(session, { name: "Trần Thị Kiểm Thử", phone: "0987654321" });
      await session.page.locator(".order-remember input").check();
      await flows.review(session);
      await flows.placeOrder(session);
      await flows.addFirstInStock(session);
      await flows.openCheckout(session);
      await flows.editRecipient(session.page);
      const phone = await session.page.inputValue("#order-phone");
      expect(phone === "0987654321" && await session.page.inputValue("#order-full_name") === "Trần Thị Kiểm Thử", `Form không điền sẵn sau khi đồng ý lưu (SĐT "${phone}")`);
      return "không đồng ý: không lưu, form trống; đồng ý: form điền sẵn sau khi tải lại";
    },
  },
  {
    id: "TC_CS_004", layer: C, kind: "Edge", env: "mock", name: "Tìm gần đây: tối đa 8, không trùng, mới nhất trước",
    pre: "10 từ khóa có kết quả, từ thứ 11 trùng từ thứ 3 nhưng khác hoa/thường.", steps: "1. Lần lượt tìm 10 mã sản phẩm<br>2. Tìm lại mã thứ 3 viết thường",
    expected: "Lưu đúng 8 từ, từ vừa tìm đứng đầu, không có hai dòng trùng nhau.",
    run: async (t) => {
      const session = await t.open();
      const terms = ["DCPL2045", "DCZC02-26", "DCSM03-100", "DCMY125", "DDF07-100", "DCPR16351", "DJZ03-6", "DZC05-26B", "D051612B", "D020501", "dcsm03-100"];
      await session.go("/search", 300);
      const input = session.page.locator('input[type="search"]:visible').first();
      for (const term of terms) {
        await input.fill(term);
        await session.page.waitForFunction((value) => new RegExp(`Đã hiển thị \\d+ / [1-9]`).test(document.body.innerText) && document.body.innerText.toUpperCase().includes(value.toUpperCase()), term, { timeout: 8000 });
        // Khách dừng ở một từ khóa thì mới ghi (REMEMBER_AFTER_MS trong search.tsx): gõ dở "kho" không lọt vào danh sách.
        await session.page.waitForFunction((value) => (JSON.parse(localStorage.getItem("hn-search-recent-v1") ?? "[]")[0] ?? "").toLowerCase() === value.toLowerCase(), term, { timeout: 5000 });
      }
      const stored = await session.json("hn-search-recent-v1");
      const list = Array.isArray(stored) ? stored : stored?.terms ?? stored?.items ?? [];
      const lower = list.map((item) => String(item).toLowerCase());
      expect(list.length === 8, `Lưu ${list.length} từ: ${list.join(", ")}`);
      expect(lower[0] === "dcsm03-100" && new Set(lower).size === lower.length, `Thứ tự/trùng lặp sai: ${list.join(", ")}`);
      return list.join(", ");
    },
  },
  {
    id: "TC_CS_005", layer: C, kind: "Positive", env: "mock", name: "Thông tin nhận hàng giữ nguyên khi rời giỏ rồi vào lại",
    pre: "Đã nhập họ tên, SĐT, ghi chú trong màn Giỏ hàng.", steps: "1. Nhập thông tin<br>2. Bấm Quay lại (rời giỏ)<br>3. Mở lại giỏ",
    expected: "Họ tên, SĐT, ghi chú còn nguyên.",
    run: async (t) => {
      const session = await t.open();
      await flows.addFirstInStock(session);
      await flows.openCheckout(session);
      await flows.fillRecipient(session);
      await flows.fillNote(session, "Gọi trước 15 phút");
      await session.page.locator('button[aria-label="Quay lại"]').first().click();
      await session.page.waitForSelector(".mini-cart", { timeout: 10_000 });
      await session.page.locator(".mini-cart").click();
      await flows.editRecipient(session.page);
      const values = [await session.page.inputValue("#order-full_name"), await session.page.inputValue("#order-phone")];
      await flows.openTime(session.page);
      values.push(await session.page.inputValue("#order-note"));
      expect(values[0].length > 2 && values[1] === "0901234567" && values[2] === "Gọi trước 15 phút", `Form sau khi quay lại: ${JSON.stringify(values)}`);
      return `giữ nguyên: ${values.join(" | ")}`;
    },
  },
  {
    id: "TC_CS_006", layer: C, kind: "Positive", env: "dist", name: "Tệp tĩnh có mã băm theo nội dung (không dính bản cũ sau khi phát hành)",
    pre: "Bản build production.", steps: "1. Liệt kê tệp JS/CSS trong assets<br>2. Đối chiếu với index.html",
    expected: "Mọi tệp JS/CSS mang mã băm trong tên; index.html trỏ đúng tệp có băm; không có source map.",
    run: async (t) => {
      const assets = fs.readdirSync(path.join(t.servers.dist.outDir, "assets"));
      const code = assets.filter((file) => /\.(js|css)$/.test(file));
      const unhashed = code.filter((file) => !/[-.][A-Za-z0-9_-]{8,}\.(module\.)?(js|css)$/.test(file));
      const html = fs.readFileSync(path.join(t.servers.dist.outDir, "index.html"), "utf8");
      const referenced = [...html.matchAll(/assets\/([^"']+\.(?:js|css))/g)].map((match) => match[1]);
      expect(code.length > 5 && !unhashed.length, `Tệp không có mã băm: ${unhashed.join(", ")}`);
      expect(referenced.length >= 2 && referenced.every((file) => assets.includes(file)), `index.html trỏ tệp không tồn tại: ${referenced.filter((file) => !assets.includes(file)).join(", ")}`);
      expect(!assets.some((file) => file.endsWith(".map")), "Có source map trong bản phát hành");
      return `${code.length} tệp JS/CSS đều có mã băm; index.html trỏ ${referenced.length} tệp hợp lệ; không có .map`;
    },
  },
  {
    id: "TC_CS_007", layer: C, kind: "Positive", name: "Máy chủ thật không cho trung gian lưu đệm dữ liệu API",
    pre: "Máy chủ DEV thật, chỉ đọc.", steps: "1. GET /products và /config<br>2. Đọc Cache-Control",
    expected: "Có no-store hoặc private: giá/tồn không bị CDN hay proxy trả bản cũ.",
    run: async () => {
      const seen = [];
      for (const route of ["/products?limit=1", "/config"]) {
        const response = await backend(route);
        const cache = response.headers["cache-control"] ?? "";
        expect(response.status === 200 && /no-store|private/.test(cache), `${route}: Cache-Control "${cache}"`);
        seen.push(`${route.split("?")[0]}: ${cache}`);
      }
      return seen.join("; ");
    },
  },
  {
    id: "TC_CS_008", layer: C, kind: "Edge", name: "Cache máy chủ: Redis TTL, Cache Invalidation khi đổi giá, Cache Stampede, hàng đợi",
    pre: "Cần quyền vào Redis/hàng đợi và trang quản trị giá của WMS.", steps: "1. Đổi giá ở WMS, đo thời gian app thấy giá mới<br>2. Xóa khóa nóng khi đang có tải → theo dõi số truy vấn CSDL<br>3. Dừng worker → kiểm tra thông điệp vào Dead Letter Queue rồi chạy lại",
    expected: "Giá mới xuất hiện trong thời hạn TTL đã thống nhất; không dội truy vấn khi mất khóa; không mất thông điệp.",
    blocked: "Không có quyền vào Redis/hàng đợi/WMS của máy chủ DEV từ môi trường này. Bàn giao DEV backend chạy.",
  },
];
