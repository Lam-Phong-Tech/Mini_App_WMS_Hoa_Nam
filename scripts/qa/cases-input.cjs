/* Nhập liệu, độ dài, số đếm và chuyển động: ca thuộc các lớp Business Logic, Security và UI/UX. */
"use strict";

const { expect, flows, sleep } = require("./lib.cjs");

/** Phóng chữ như WebView Android: nhân mọi font-size tuyệt đối, giữ nguyên kích thước khung. */
const zoomScript = ({ factor, font }) => {
  const seen = new WeakSet();
  const walk = (rules) => {
    for (const rule of rules) {
      if (rule.cssRules) walk(rule.cssRules);
      const size = rule.style?.fontSize;
      if (!size || seen.has(rule)) continue;
      seen.add(rule);
      if (/^(inherit|unset|initial|0(px)?)$/.test(size) || /^[\d.]+(em|%)$/.test(size)) continue;
      rule.style.setProperty("font-size", `calc((${size}) * ${factor})`, rule.style.getPropertyPriority("font-size"));
    }
  };
  setInterval(() => { for (const sheet of document.styleSheets) { try { walk(sheet.cssRules); } catch { /* kiểu dáng ngoài */ } } }, 100);
  if (font) document.addEventListener("DOMContentLoaded", () => {
    const style = document.createElement("style");
    style.textContent = `*{font-family:"${font}",sans-serif!important}`;
    document.head.append(style);
  });
};

/** Dò lỗi bố cục trong trang: tràn ngang, chữ ra khỏi màn, chữ tràn nút, chữ bị cắt cụt, chữ đè nhau. */
const auditLayout = () => {
  const found = [];
  const page = document.querySelector(".hn-page");
  const width = window.innerWidth;
  // Khối ngoài màn hình đang tạm không vẽ (content-visibility: auto) giữ chiều cao cũ, đo sẽ sai: buộc vẽ hết rồi mới đo.
  for (const section of page.querySelectorAll("section, .home-catalogue-section")) section.style.contentVisibility = "visible";
  if (page.scrollWidth > page.clientWidth + 1) found.push(`trang tràn ngang ${page.scrollWidth - page.clientWidth}px`);
  const label = (element) => `${element.className?.baseVal ?? element.className ?? element.tagName} "${element.textContent.trim().slice(0, 22)}"`;
  const inScroller = (element) => {
    for (let node = element.parentElement; node && node !== page; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (/auto|scroll/.test(style.overflowX) || (style.overflowX === "hidden" && node.scrollWidth > node.clientWidth + 2 && !node.matches(".hn-shell, .hn-content, main"))) return true;
    }
    return false;
  };
  const sheet = document.querySelector(".hn-sheet");
  const texts = [];
  for (const element of (sheet ?? page).querySelectorAll("*")) {
    const style = getComputedStyle(element);
    if (style.visibility === "hidden" || Number(style.opacity) === 0 || element.closest(".sr-only, [aria-hidden=true], .count-badge")) continue;
    // Câu trả lời đang gập: chữ còn trong trang nhưng khung cao 0.
    if (element.closest("details:not([open])") && !element.closest("summary")) continue;
    const own = [...element.childNodes].filter((node) => node.nodeType === 3 && node.textContent.trim());
    if (!own.length) continue;
    const range = document.createRange();
    range.setStart(own[0], 0); range.setEnd(own[own.length - 1], own[own.length - 1].length);
    const text = range.getBoundingClientRect();
    if (!text.width || element.getBoundingClientRect().width < 4) continue;
    const clips = style.overflow !== "visible";
    if (!clips && !inScroller(element) && (text.right > width + 1 || text.left < -1)) found.push(`ra ngoài màn: ${label(element)}`);
    const button = element.closest("button, a");
    if (button && !clips) {
      const box = button.getBoundingClientRect();
      if (text.right > box.right + 1 || text.left < box.left - 1 || text.bottom > box.bottom + 6 || text.top < box.top - 6) found.push(`tràn nút: ${label(element)}`);
    }
    if (clips && style.textOverflow !== "ellipsis" && style.webkitLineClamp === "none" && element.scrollWidth > element.clientWidth + 1) found.push(`bị cắt cụt: ${label(element)}`);
    if (!sheet && !clips && style.position === "static" && !element.closest(".app-bar, .tab-bar, .order-sticky-bar, .detail-template__conversion, .mini-cart, .detail-tabs, .action-bar")) texts.push([element, text]);
  }
  texts.forEach(([first, a], index) => texts.slice(index + 1, index + 12).forEach(([second, b]) => {
    if (first.contains(second) || second.contains(first) || inScroller(first)) return;
    const wide = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const high = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (wide > 4 && high > 5) found.push(`đè nhau: ${label(first)} × ${label(second)}`);
  }));
  for (const input of document.querySelectorAll(".order-quantity input")) if (input.scrollWidth > input.clientWidth + 1) found.push(`ô số lượng cắt số ${input.value}`);
  return [...new Set(found)];
};

/** Đưa mọi dòng trong giỏ lên cùng một số lượng rồi mở lại màn hình. */
const setQuantities = (session, quantity) => session.page.evaluate((value) => {
  const cart = JSON.parse(localStorage.getItem("hn-order-cart-v1"));
  cart.lines.forEach((line) => { line.quantity = value; });
  localStorage.setItem("hn-order-cart-v1", JSON.stringify(cart));
}, quantity);

const paste = async (page, selector, text) => {
  await page.locator(selector).click();
  await page.keyboard.press("Control+A");
  await page.keyboard.insertText(text);
  return page.locator(selector).inputValue();
};

const HUGE = "W".repeat(5000);
const LONG_STREET = `12/${"NgõHẻmDàiKhôngDấuCách".repeat(30)}`;
const LONG_NOTE = "GiaoHàngKhôngCóDấuCách".repeat(80);

/** Đi qua các màn có dữ liệu khách nhập với giá trị dài hết mức, trả về lỗi bố cục của từng màn. */
const runLongData = async (t, { width, height, factor = 1, font }) => {
  const session = await t.open({ width, height, reducedMotion: "reduce" });
  await session.context.addInitScript(zoomScript, { factor, font });
  const { page } = session;
  const problems = [];
  const look = async (screen) => { await sleep(450); (await page.evaluate(auditLayout)).forEach((item) => problems.push(`${screen}: ${item}`)); };
  await flows.addFirstInStock(session, 4);
  await setQuantities(session, 9999);
  await session.go("/home", 700); await look("trang chủ");
  await session.go("/cart", 500); await look("giỏ");
  await flows.openCheckout(session);
  await flows.editRecipient(page);
  await flows.fillDelivery(session);
  await paste(page, "#order-full_name", `Nguyễn ${HUGE}`);
  await page.fill("#order-phone", "0901234567");
  await paste(page, "#order-address", LONG_STREET);
  await look("tấm nhận hàng");
  await flows.saveSheet(page);
  await flows.openTime(page);
  await paste(page, "#order-note", LONG_NOTE);
  await look("tấm thời gian");
  const gap = await page.evaluate(() => { const note = document.querySelector("#order-note"); return note.getBoundingClientRect().top - note.parentElement.querySelector("label").getBoundingClientRect().bottom; });
  // Nhãn nằm trong khung ô nhập, ngay trên chữ khách gõ.
  if (gap < 0) problems.push(`tấm thời gian: chữ ghi chú đè nhãn ${(-gap).toFixed(1)}px`);
  await flows.saveSheet(page);
  expect(await page.locator(".order-form-sheet").count() === 0, "Dữ liệu dài đúng giới hạn mà không lưu được");
  await look("giỏ đã đủ thông tin");
  await flows.placeOrder(session);
  await look("đặt thành công");
  const code = (await session.history())[0].code;
  await session.go(`/orders/${code}`, 500); await look("chi tiết đơn");
  await session.go("/orders", 500); await look("danh sách đơn");
  await session.go("/quote?source=contact", 500);
  await paste(page, "#quote-full_name", `Nguyễn ${HUGE}`);
  await paste(page, "#quote-note", LONG_NOTE);
  await look("yêu cầu tư vấn");
  // Chữ lớn dễ vỡ nhất ở bảng giá sỉ, vé giảm giá, bảng so sánh và tấm lọc.
  await session.go("/products/dev-preview-d020501", 600); await look("chi tiết, giá sỉ");
  await page.locator(".pd-tool", { hasText: "So sánh" }).click();
  await session.go("/compare", 700); await look("so sánh");
  await session.go("/contact", 700); await look("hỗ trợ");
  await session.go("/products", 500);
  await page.locator(".filter-button").first().click();
  await page.waitForTimeout(500); await look("tấm lọc");
  await flows.addFirstInStock(session);
  await session.go("/cart", 500);
  await page.locator(".voucher-row").first().click();
  await page.waitForSelector('.voucher-sheet__list[aria-busy="false"]', { timeout: 10_000 }); await look("tấm mã giảm giá");
  return problems;
};

module.exports = [
  {
    id: "TC_BL_024", layer: "Logic", kind: "Edge", env: "mock", name: "Mọi ô nhập đều có giới hạn độ dài, dán 5.000 ký tự không vượt được",
    pre: "Chuỗi 5.000 ký tự liền không dấu cách.", steps: "1. Dán vào từng ô: họ tên, SĐT, địa chỉ, ghi chú, mã giảm giá, mã đơn, SĐT tra cứu, tìm kiếm, tìm tỉnh, chọn sản phẩm, yêu cầu tư vấn<br>2. Đọc độ dài còn lại",
    expected: "Họ tên 60, SĐT 20, số nhà 200, ghi chú 500, mã giảm giá 20, mã đơn 32, tìm kiếm 80; gần đầy thì hiện bộ đếm ký tự.",
    run: async (t) => {
      const session = await t.open();
      const { page } = session;
      const got = [];
      const check = async (label, selector, limit, text = HUGE) => {
        const value = await paste(page, selector, text);
        expect(value.length === limit, `${label}: còn ${value.length} ký tự, giới hạn ${limit}`);
        got.push(`${label} ${limit}`);
      };
      await flows.addFirstInStock(session);
      await flows.openCheckout(session);
      await flows.editRecipient(page);
      await flows.fillDelivery(session);
      await check("họ tên", "#order-full_name", 60);
      expect(/60\/60/.test(await page.locator(".field-count").first().innerText()), "Không hiện bộ đếm khi đầy ô");
      await check("SĐT", "#order-phone", 20, "9".repeat(5000));
      await check("số nhà", "#order-address", 200);
      await page.click("button#order-province_code");
      await page.waitForTimeout(400);
      await check("tìm tỉnh", ".location-sheet .sheet-search input", 80);
      await page.keyboard.press("Escape");
      await session.go("/cart", 500);
      await flows.openTime(page);
      await check("ghi chú", "#order-note", 500);
      await session.go("/cart", 500);
      if (!(await page.locator(".voucher-row").count())) throw new Error("Không thấy dòng Mã giảm giá");
      await page.locator(".voucher-row").first().click();
      await check("mã giảm giá", 'input[aria-label="Nhập mã giảm giá"]', 20);
      await session.go("/orders", 500);
      await check("mã đơn", "#lookup-code", 32);
      await check("SĐT tra cứu", "#lookup-phone", 20, "9".repeat(5000));
      await session.go("/search", 500);
      await check("tìm kiếm", 'input[aria-label="Tìm sản phẩm"]', 80);
      await session.go("/selection", 700);
      await check("chọn sản phẩm", ".stage-search--input input", 80);
      await session.go("/quote?source=contact", 700);
      await check("tên tư vấn", "#quote-full_name", 60);
      await check("SĐT tư vấn", "#quote-phone", 20, "9".repeat(5000));
      await check("ghi chú tư vấn", "#quote-note", 500);
      const loose = await page.evaluate(() => [...document.querySelectorAll('input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]), textarea')].filter((field) => field.maxLength < 0).length);
      expect(loose === 0, `${loose} ô chưa có giới hạn`);
      return `${got.length} ô: ${got.join(", ")}`;
    },
  },
  {
    id: "TC_BL_025", layer: "Logic", kind: "Negative", env: "mock", name: "Ô chuyên dụng chỉ nhận đúng loại ký tự (họ tên, SĐT, số lượng, mã giảm giá, mã đơn)",
    pre: "Chuỗi lẫn chữ, ký hiệu, chữ số toàn chiều rộng.", steps: "1. Dán \"Trần-Lê @Ánh* 2 🔧\" vào họ tên ở form đặt hàng và form tư vấn; dán \"0901abc<b>234 567\" và số toàn chiều rộng vào SĐT<br>2. Gõ -5, 1e3, 0, 99999 vào số lượng<br>3. Dán \"hoanam5';--<x>\" vào mã giảm giá, \"pv-000123<x>\" vào mã đơn",
    expected: "Ký tự lạ bị loại ngay khi gõ; họ tên chỉ còn chữ, số, dấu cách; số lượng luôn là số nguyên từ 1 đến 9.999.",
    run: async (t) => {
      const session = await t.open();
      const { page } = session;
      await flows.addFirstInStock(session);
      await session.go("/cart", 500);
      const quantity = page.locator(".cart-lines .order-quantity input").first();
      const seen = [];
      for (const [typed, want] of [["-5", 5], ["1e3", 13], ["0", 13], ["99999", 9999], ["", 9999]]) {
        await quantity.click();
        await page.keyboard.press("Control+A");
        if (typed) await page.keyboard.insertText(typed); else await page.keyboard.press("Delete");
        await quantity.evaluate((input) => input.blur());
        await page.waitForTimeout(200);
        const line = (await session.cartLines())[0].quantity;
        expect(line === want && await quantity.inputValue() === String(want), `Gõ "${typed}": giỏ ${line}, ô ${await quantity.inputValue()}, cần ${want}`);
        seen.push(`"${typed}"→${line}`);
      }
      await flows.openCheckout(session);
      await flows.editRecipient(page);
      const name = await paste(page, "#order-full_name", "Trần-Lê @Ánh* 2 🔧");
      expect(name.trim() === "Trần Lê Ánh 2", `Họ tên còn "${name}"`);
      const phone = await paste(page, "#order-phone", "0901abc<b>234 567");
      expect(phone === "0901234 567", `SĐT còn "${phone}"`);
      const wide = await paste(page, "#order-phone", "０９０１２３４５６７");
      expect(wide === "0901234567", `Chữ số toàn chiều rộng thành "${wide}"`);
      await session.go("/cart", 500);
      await page.locator(".voucher-row").first().click();
      const voucher = await paste(page, 'input[aria-label="Nhập mã giảm giá"]', "hoanam5';<x>");
      expect(voucher === "HOANAM5X", `Mã giảm giá còn "${voucher}"`);
      await session.go("/orders", 500);
      const code = await paste(page, "#lookup-code", "pv-000123<\"'>");
      expect(code === "PV-000123", `Mã đơn còn "${code}"`);
      await session.go("/quote?source=contact", 600);
      const contact = await paste(page, "#quote-full_name", "Trần-Lê @Ánh* 2 🔧");
      expect(contact.trim() === "Trần Lê Ánh 2", `Họ tên tư vấn còn "${contact}"`);
      return `họ tên "${name.trim()}"; số lượng ${seen.join(", ")}; SĐT, mã giảm giá, mã đơn đã lọc`;
    },
  },
  {
    id: "TC_SEC_017", layer: "Security", kind: "Negative", env: "mock", name: "Ký tự ẩn, đảo chiều, dấu chồng (Zalgo) bị loại trước khi gửi",
    pre: "Họ tên có ký tự rộng 0 và U+202E; ghi chú có 40 dấu chồng và U+0000.", steps: "1. Điền form, đặt hàng<br>2. Đọc dữ liệu máy chủ nhận",
    expected: "Máy chủ nhận chữ sạch: không ký tự điều khiển, không ký tự ẩn, tối đa hai dấu trên một chữ.",
    run: async (t) => {
      const session = await t.open();
      const { page } = session;
      await flows.addFirstInStock(session);
      await flows.openCheckout(session);
      await flows.fillRecipient(session, { name: "An\u200B \u202EBình\u2066   Lê", method: "DELIVERY" });
      await flows.fillDelivery(session, "12\u200D Lê\uFEFF Lợi");
      await flows.fillNote(session, `Giao x${"\u0336".repeat(40)} sau 5h\n\n\n\n\u0007cổng sau`);
      await flows.review(session);
      await flows.placeOrder(session);
      const order = (await session.mockServer()).orders.at(-1);
      expect(order.full_name === "An Bình Lê", `Tên lưu ${JSON.stringify(order.full_name)}`);
      expect(order.address.startsWith("12 Lê Lợi,"), `Địa chỉ lưu ${JSON.stringify(order.address)}`);
      expect(!/[\u0000-\u0009\u000B-\u001F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/.test(order.note) && !/\p{M}{3}/u.test(order.note) && !/\n{3}/.test(order.note), `Ghi chú lưu ${JSON.stringify(order.note)}`);
      return `tên "${order.full_name}", địa chỉ và ghi chú sạch`;
    },
  },
  {
    id: "TC_SEC_018", layer: "Security", kind: "Negative", env: "http", name: "Đường dẫn bị sửa tay: không văng app, không gọi API lạ",
    pre: "Tham số trùng tên thuộc tính gốc của JavaScript, mã đơn và slug có ký tự lùi thư mục, từ khóa 5.000 ký tự.", steps: "1. Mở /products?spec.constructor=x&spec.__proto__=y, /search?q=<5.000 ký tự><br>2. Mở /orders/..%2F..%2Fadmin, /orders/&lt;script&gt;<br>3. Mở /products/%2E%2E<br>4. Theo dõi lời gọi API",
    expected: "Không lỗi JavaScript; mã đơn sai dạng thì báo ngay, không gọi API; từ khóa gửi đi tối đa 80 ký tự; không lời gọi nào ra ngoài danh sách API công khai.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true });
      for (const route of ["/products?spec.constructor=x&spec.__proto__=y&spec.toString=z", `/search?q=${"k".repeat(5000)}`, `/products?category=${"c".repeat(3000)}`]) await session.go(route, 500);
      const longest = Math.max(...session.api.calls.map((call) => Math.max(0, ...[...call.query.values()].map((value) => value.length))));
      expect(longest <= 100, `Tham số gửi đi dài ${longest} ký tự`);
      const before = session.api.calls.length;
      for (const route of ["/orders/..%2F..%2Fadmin", "/orders/%3Cscript%3E", `/orders/${"A".repeat(400)}`]) {
        await session.go(route, 400);
        const lookups = session.api.calls.slice(before).filter((call) => /orders/.test(call.route)).length;
        expect(lookups === 0, `${route}: vẫn gọi API đơn hàng`);
        expect(/không hợp lệ|không tìm thấy/i.test(await session.text(".hn-content")), `${route}: không có thông báo`);
      }
      await session.page.goto(session.url("/products/a%5C..%5C..%5Cadmin")); await session.settle();
      const strange = session.api.calls.filter((call) => /\.\.|admin|\\/.test(call.route)).map((call) => call.route);
      expect(!strange.length, `Gọi API lạ: ${strange.join(", ")}`);
      expect(!session.pageErrors.length, `Lỗi JavaScript: ${session.pageErrors[0]}`);
      return `7 đường dẫn xấu: 0 lỗi JavaScript, 0 lời gọi API đơn hàng, tham số dài nhất ${longest}`;
    },
  },
  {
    id: "TC_SEC_019", layer: "Security", kind: "Negative", env: "mock", name: "Bộ nhớ máy bị sửa tay: dữ liệu bẩn được làm sạch hoặc bỏ qua",
    pre: "Sửa localStorage: người nhận có thẻ script, giỏ có số lượng 1.000.000.000 và −5, từ khóa gần đây dài 9.000 ký tự.", steps: "1. Ghi dữ liệu bẩn vào bộ nhớ máy<br>2. Mở trang chủ, giỏ, tấm nhận hàng, tìm kiếm",
    expected: "App mở bình thường; không số lượng nào ngoài 1–9.999; không chuỗi nào vượt giới hạn; mã không chạy.",
    run: async (t) => {
      const session = await t.open();
      const { page } = session;
      await flows.addFirstInStock(session, 2);
      await page.evaluate(() => {
        const cart = JSON.parse(localStorage.getItem("hn-order-cart-v1"));
        cart.lines[0].quantity = 1e9; cart.lines[1].quantity = -5;
        localStorage.setItem("hn-order-cart-v1", JSON.stringify(cart));
        localStorage.setItem("hn-checkout-recipient-v1", JSON.stringify({ version: 1, recipient: { full_name: "An <script>window.__xss=1</script>\u202E", phone: "0901234567", fulfillment_method: "DELIVERY", pickup_point_id: "", address: "12 Lê Lợi", province_code: "", province_name: "", ward_name: "" } }));
        localStorage.setItem("hn-search-recent-v1", JSON.stringify(["x".repeat(9000), "khoan"]));
      });
      for (const route of ["/home", "/cart", "/search"]) {
        await session.go(route, 500);
        const bad = (await session.cartLines()).filter((line) => !(Number.isInteger(line.quantity) && line.quantity >= 1 && line.quantity <= 9999));
        expect(!bad.length, `${route}: giỏ còn số lượng ${bad.map((line) => line.quantity)}`);
        expect((await page.evaluate(() => document.querySelector(".hn-page").scrollWidth - document.querySelector(".hn-page").clientWidth)) <= 1, `${route}: trang tràn ngang`);
      }
      await session.go("/cart", 500);
      let name = "(bỏ qua bản lưu)";
      if ((await session.cartLines()).length) {
        await flows.openRecipient(page);
        name = await page.evaluate(() => document.querySelector("#order-full_name")?.value ?? document.querySelector(".recipient-card")?.textContent ?? "");
        expect(!/[<>\u202E]/.test(name), `Tên còn ký tự bẩn: ${name}`);
      }
      expect(!(await page.evaluate(() => window.__xss)) && !session.pageErrors.length, `Mã chạy hoặc lỗi: ${session.pageErrors[0] ?? "xss"}`);
      return `3 màn mở bình thường; tên khôi phục: ${name.slice(0, 40)}`;
    },
  },
  {
    id: "TC_UI_039", layer: "UI", kind: "Edge", env: "mock", name: "Số đếm 1 / 99 / 99+: không xô biểu tượng, không đè chữ",
    pre: "Giỏ lần lượt có 1, 9, 99, 100 và 9.999 chiếc; cỡ chữ máy 100% và 150%.", steps: "1. Đặt số lượng trong giỏ<br>2. Đọc huy hiệu ở thanh tab<br>3. So vị trí biểu tượng và nhãn giữa các mức",
    expected: "1, 9, 99 hiện đúng số; từ 100 hiện 99+; số đúng nằm trong nhãn đọc màn hình; biểu tượng và nhãn không xê dịch; huy hiệu không chạm biểu tượng tab bên cạnh.",
    run: async (t) => {
      const got = [];
      for (const factor of [1, 1.5]) {
        const session = await t.open({ width: 360, height: 716, reducedMotion: "reduce" });
        await session.context.addInitScript(zoomScript, { factor });
        await flows.addFirstInStock(session);
        let base = null;
        for (const [quantity, text] of [[1, "1"], [9, "9"], [99, "99"], [100, "99+"], [9999, "99+"]]) {
          await setQuantities(session, quantity);
          await session.go("/home", 400);
          const now = await session.page.evaluate(() => {
            const badge = document.querySelector(".tab-bar .tab-bar__badge"); const item = badge.closest(".tab-bar__item");
            const box = (element) => { const rect = element.getBoundingClientRect(); return { x: Math.round(rect.x), y: Math.round(rect.y), r: rect.right, b: rect.bottom }; };
            const label = [...item.querySelectorAll("span")].find((span) => span.textContent.trim() === "Giỏ hàng") ?? item.querySelector("span");
            return { text: badge.textContent, aria: badge.getAttribute("aria-label"), clip: badge.scrollWidth > badge.clientWidth + 1 || badge.scrollHeight > badge.clientHeight + 1, badge: box(badge), icon: box(item.querySelector("svg")), label: box(label), next: box(item.nextElementSibling.querySelector("svg")) };
          });
          expect(now.text === text && now.aria.startsWith(quantity.toLocaleString("vi-VN")), `Giỏ ${quantity}: hiện "${now.text}", nhãn "${now.aria}"`);
          expect(!now.clip, `Huy hiệu "${text}" bị cắt chữ ở cỡ ${factor * 100}%`);
          expect(now.badge.r <= 360 && now.badge.r <= now.next.x - 4, `Huy hiệu "${text}" chạm biểu tượng tab bên cạnh`);
          base ??= now;
          expect(now.icon.x === base.icon.x && now.icon.y === base.icon.y && now.label.x === base.label.x && now.label.y === base.label.y, `Biểu tượng hoặc nhãn bị xô khi hiện "${text}"`);
        }
        got.push(`${factor * 100}%: 1, 9, 99, 99+, 99+`);
      }
      return `${got.join("; ")}; biểu tượng và nhãn đứng yên`;
    },
  },
  ...[
    ["TC_UI_040", "điện thoại Galaxy S25 Ultra trong Zalo (384 × 785, cỡ chữ 115%)", { width: 384, height: 785, factor: 1.15 }],
    ["TC_UI_041", "điện thoại nhỏ, chữ lớn (320 × 568, cỡ chữ 150%)", { width: 320, height: 568, factor: 1.5 }],
    ["TC_UI_042", "cỡ chữ lớn nhất của Android (384 × 785, 200%)", { width: 384, height: 785, factor: 2 }],
    ["TC_UI_043", "máy tính bảng (820 × 1180, cỡ chữ 130%)", { width: 820, height: 1180, factor: 1.3 }],
    ["TC_UI_044", "phông chữ máy rộng hơn bình thường (DejaVu Sans, 384 × 785, 115%)", { width: 384, height: 785, factor: 1.15, font: "DejaVu Sans" }],
  ].map(([id, where, options]) => ({
    id, layer: "UI", kind: "Edge", env: "mock", timeoutMs: 150_000, name: `Dữ liệu dài hết mức không vỡ giao diện: ${where}`,
    pre: "Họ tên 60, số nhà 200, ghi chú 500 ký tự liền không dấu cách; 4 dòng hàng × 9.999 chiếc (tổng hàng chục tỷ).", steps: "1. Trang chủ, giỏ<br>2. Hai tấm nhập liệu<br>3. Đặt hàng, màn thành công, chi tiết đơn, danh sách đơn<br>4. Yêu cầu tư vấn, chi tiết có giá sỉ, so sánh, hỗ trợ, tấm lọc, tấm mã giảm giá<br>5. Dò lỗi bố cục từng màn",
    expected: "Không trang nào tràn ngang; không chữ nào ra khỏi màn, tràn nút, bị cắt cụt hay đè nhau.",
    run: async (t) => {
      const problems = await runLongData(t, options);
      expect(!problems.length, `${problems.length} lỗi: ${problems.slice(0, 4).join(" · ")}`);
      return "14 màn: 0 lỗi bố cục";
    },
  })),
  {
    id: "TC_UI_045", layer: "UI", kind: "Positive", env: "dist", serial: true, name: "Thao tác mượt: đổi tab, mở chi tiết, quay lại, thêm giỏ, mở tấm",
    pre: "Bản build thật, CPU chậm 4 lần.", steps: "1. Đi qua 4 tab<br>2. Mở chi tiết, quay lại<br>3. Thêm vào giỏ, mở giỏ, mở và đóng tấm nhận hàng<br>4. Đo khung hình trong 0,9 giây sau mỗi thao tác",
    expected: "Khung hình trung vị ≤ 20ms ở mọi thao tác; không tác vụ nào quá 250ms; bố cục không nhảy (CLS < 0,1).",
    run: async (t) => {
      const session = await t.open({ width: 384, height: 785 });
      const { page } = session;
      const client = await session.context.newCDPSession(page);
      await session.go("/products", 1500);
      await page.evaluate(() => {
        const stats = window.__stats = { frames: [], long: [], cls: 0 };
        new PerformanceObserver((list) => list.getEntries().forEach((entry) => stats.long.push(Math.round(entry.duration)))).observe({ entryTypes: ["longtask"] });
        new PerformanceObserver((list) => list.getEntries().forEach((entry) => { if (!entry.hadRecentInput) stats.cls += entry.value; })).observe({ type: "layout-shift" });
        let last = performance.now();
        const tick = (now) => { stats.frames.push(now - last); last = now; requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
      });
      await client.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      const got = [];
      const step = async (label, act) => {
        await page.waitForTimeout(400);
        await page.evaluate(() => Object.assign(window.__stats, { frames: [], long: [], cls: 0 }));
        await act();
        await page.waitForTimeout(900);
        const { median, longest, cls } = await page.evaluate(() => { const frames = window.__stats.frames.slice(1).sort((a, b) => a - b); return { median: frames[Math.floor(frames.length / 2)], longest: Math.max(0, ...window.__stats.long), cls: window.__stats.cls }; });
        expect(median <= 20, `${label}: khung trung vị ${median.toFixed(0)}ms`);
        expect(longest <= 250, `${label}: tác vụ dài ${longest}ms`);
        expect(cls < 0.1, `${label}: bố cục nhảy ${cls.toFixed(3)}`);
        got.push(`${label} ${longest || "<50"}ms`);
      };
      const tab = (index) => page.locator(".tab-bar__item").nth(index).click();
      await step("thêm giỏ", () => page.locator(".order-add-button:not(.order-add-button--preorder)").first().click());
      await step("mở chi tiết", () => page.locator(".product-card__name").first().click());
      await step("quay lại", () => page.locator(".app-bar button").first().click());
      await step("tab Trang chủ", () => tab(0));
      await step("tab Hỗ trợ", () => tab(3));
      await step("tab Danh mục", () => tab(1));
      await step("mở giỏ", () => tab(2));
      await step("mở tấm", () => page.locator(".order-row--recipient").click());
      await step("đóng tấm", () => page.locator('.hn-sheet [aria-label="Đóng"]').last().click());
      await client.send("Emulation.setCPUThrottlingRate", { rate: 1 });
      return `tác vụ dài nhất từng thao tác (CPU chậm 4×): ${got.join(", ")}`;
    },
  },
  {
    id: "TC_UI_046", layer: "UI", kind: "Positive", env: "mock", name: "Banner trang chủ: vuốt ngang đổi máy, vuốt dọc vẫn cuộn trang, chạm nút vẫn mở máy",
    pre: "Trang chủ có nhiều máy trên banner.", steps: "1. Vuốt trái 120px<br>2. Vuốt nhẹ 20px<br>3. Vuốt phải 120px<br>4. Chạm nút mũi tên",
    expected: "Vuốt đủ xa thì đổi đúng một trang; vuốt nhẹ thì trở lại chỗ cũ; vuốt không bị tính là bấm nút.",
    run: async (t) => {
      const session = await t.open({ width: 384, height: 785, mobile: false });
      const { page } = session;
      await session.go("/home", 900);
      const active = () => page.evaluate(() => [...document.querySelectorAll(".home-stage .carousel__dots button")].findIndex((dot) => dot.classList.contains("is-active")));
      const swipe = async (dx, stepMs = 25) => {
        const box = await page.locator(".home-stage .carousel__view").boundingBox();
        const x = box.x + box.width / 2; const y = box.y + box.height * 0.45;
        await page.mouse.move(x, y); await page.mouse.down();
        for (let index = 1; index <= 8; index += 1) { await page.mouse.move(x + (dx * index) / 8, y); await page.waitForTimeout(stepMs); }
        await page.mouse.up(); await page.waitForTimeout(700);
      };
      const first = await active();
      await swipe(-120);
      const second = await active();
      expect(second === first + 1, `Vuốt trái: trang ${first} → ${second}`);
      await swipe(-20, 60);
      expect(await active() === second, "Vuốt nhẹ mà vẫn đổi trang");
      await swipe(120);
      expect(await active() === first, "Vuốt phải không về trang trước");
      expect(/\/home$/.test(new URL(page.url()).pathname), "Cú vuốt bị tính là bấm nút");
      const rest = await page.evaluate(() => Math.min(...[...document.querySelectorAll(".home-stage .swiper-slide")].map((slide) => Math.abs(slide.getBoundingClientRect().left))));
      expect(rest <= 1, `Banner còn lệch ${rest}px`);
      const touch = await page.evaluate(() => getComputedStyle(document.querySelector(".home-stage .carousel__view")).touchAction);
      expect(touch === "pan-y", `touch-action là ${touch}`);
      await page.locator(".home-stage .swiper-slide-active .hero-slide__cta").click();
      await page.waitForFunction(() => /\/products\//.test(location.pathname), null, { timeout: 8000 });
      return "vuốt trái/phải đổi đúng một trang, vuốt nhẹ giữ nguyên, nút vẫn mở trang chi tiết";
    },
  },
];
