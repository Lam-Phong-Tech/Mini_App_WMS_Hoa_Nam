/* Rà soát vòng 40: lỗi tìm được khi đọc lại toàn bộ luồng, kể cả máy bảng xoay ngang dọc và iPhone. */
"use strict";

const { expect, flows } = require("./lib.cjs");

const PHONE = { width: 390, height: 760 };
const ZALO = "window.ZJSBridge = { callCustomAction() {} };";
const DETAIL = "/products/dev-preview-";
const orderPosts = (session) => session.api.calls.filter((call) => call.method === "POST" && call.route === "/orders");
const place = (page, name) => page.locator(".order-sticky-bar .order-place", { hasText: name }).click();

module.exports = [
  {
    id: "TC_UI_071", layer: "UI", kind: "Edge", env: "mock", name: "Máy bảng: giỏ 768px một hàng, xoay máy không lặp thẻ, 1366px thẳng lề",
    pre: "iPad Mini dọc 768, máy bảng 820 xoay sang 1180, iPad Pro ngang 1366, máy gập 720×540.", steps: "1. Giỏ ở 768px: so hàng của tiền và bộ − số +<br>2. Trang chủ ở 820px rồi xoay ngang<br>3. Chi tiết ở 1366px: so lề thanh mua và nội dung<br>4. Trang chủ 720×540: vị trí nút của banner",
    expected: "Tiền và bộ số lượng cùng hàng; không thẻ nào hiện hai lần cùng màn; lề lệch không quá 1px; nút banner nằm trên thanh menu.",
    run: async (t) => {
      const mini = await t.open({ width: 768, height: 1024 });
      await flows.addBySlug(mini, "dev-preview-dcsm03-100", 12);
      await mini.go("/cart", 900);
      const row = await mini.page.evaluate(() => {
        const mid = (selector) => { const box = document.querySelector(selector).getBoundingClientRect(); return Math.round(box.top + box.height / 2); };
        return { sum: mid(".cart-line__sum"), quantity: mid(".cart-line .order-quantity") };
      });
      expect(Math.abs(row.sum - row.quantity) <= 12, `768px: tiền ở ${row.sum}px, bộ số lượng ở ${row.quantity}px`);
      await mini.close();

      const turn = await t.open({ width: 820, height: 1180, reducedMotion: "reduce" });
      const { page } = turn;
      await turn.go("/home", 1500);
      await page.setViewportSize({ width: 1180, height: 820 }); await page.waitForTimeout(1200);
      const twice = await page.evaluate(() => [...document.querySelectorAll(".swiper")].flatMap((rail) => {
        if (rail.closest(".home-stage, .home-hero")) return [];
        const box = rail.getBoundingClientRect();
        const seen = [...rail.querySelectorAll(".swiper-slide")].filter((slide) => { const at = slide.getBoundingClientRect(); return at.left >= box.left - 1 && at.right <= box.right + 1; }).map((slide) => slide.textContent.trim()).filter(Boolean);
        return seen.length !== new Set(seen).size ? [`${rail.className}: ${seen.length} thẻ, ${new Set(seen).size} khác nhau`] : [];
      }));
      expect(!twice.length, `Thẻ lặp: ${twice.join("; ")}`);
      await turn.close();

      const pro = await t.open({ width: 1366, height: 1024 });
      await pro.go(`${DETAIL}dcsm03-100`, 1200);
      const edge = await pro.page.evaluate(() => {
        const left = (selector) => { const node = document.querySelector(selector); return Math.round(node.getBoundingClientRect().left + parseFloat(getComputedStyle(node).paddingLeft)); };
        return { header: left(".detail-template__conversion"), content: left(".pd"), over: document.querySelector(".hn-page").scrollWidth - innerWidth };
      });
      expect(Math.abs(edge.header - edge.content) <= 1 && edge.over <= 0, `1366px: lề thanh mua ${edge.header}, nội dung ${edge.content}, tràn ${edge.over}`);
      await pro.close();

      const low = await t.open({ width: 720, height: 540 });
      await low.go("/home", 1500);
      const hero = await low.page.evaluate(() => ({ bottom: Math.round(document.querySelector(".home-stage").getBoundingClientRect().bottom), bar: Math.round(document.querySelector(".tab-bar__items").getBoundingClientRect().top) }));
      expect(hero.bottom <= hero.bar, `720×540: banner tới ${hero.bottom}px, thanh menu từ ${hero.bar}px`);
      return `768: lệch ${Math.abs(row.sum - row.quantity)}px; 1366: lề ${edge.content}px; 720×540: banner tới ${hero.bottom}px`;
    },
  },
  {
    id: "TC_UI_072", layer: "UI", kind: "Edge", env: "mock", name: "iPhone mở bàn phím trong tấm trượt: đầu tấm và nút đáy vẫn nằm trong vùng nhìn",
    pre: "iPhone không co trang khi mở bàn phím mà đẩy khung nhìn xuống (giả lập visualViewport: cao 420px, lệch 180px).", steps: "1. Mở tấm Thông tin nhận hàng<br>2. Bàn phím mở, khung nhìn lệch 180px<br>3. Bàn phím đóng",
    expected: "Nút đóng nằm dưới mép trên và nút Lưu nằm trên mép dưới của vùng nhìn; đóng bàn phím thì tấm về như cũ. Máy bảng cũng vậy.",
    run: async (t) => {
      const seen = [];
      for (const size of [PHONE, { width: 820, height: 1180 }]) {
        const session = await t.open({ ...size, initScript: `(() => { const view = new EventTarget(); let shape = null;
          const real = window.visualViewport;
          for (const key of ["height", "offsetTop", "width", "scale", "offsetLeft"]) Object.defineProperty(view, key, { get: () => shape?.[key] ?? (key === "height" ? innerHeight : real[key]) });
          Object.defineProperty(window, "visualViewport", { value: view, configurable: true });
          window.__keyboard = (next) => { shape = next; view.dispatchEvent(new Event("resize")); view.dispatchEvent(new Event("scroll")); }; })();` });
        const { page } = session;
        await flows.addFirstInStock(session);
        await flows.openCheckout(session);
        await page.locator("#order-phone").focus();
        const read = () => page.evaluate(() => { const box = (selector) => document.querySelector(selector).getBoundingClientRect(); return { top: Math.round(box(".hn-sheet__close").top), foot: Math.round(box(".hn-sheet__foot .order-button").bottom) }; });
        const rest = await read();
        const view = { height: size.height - 340, offsetTop: 180 };
        await page.evaluate((next) => window.__keyboard(next), view); await page.waitForTimeout(500);
        const open = await read();
        expect(open.top >= view.offsetTop && open.foot <= view.offsetTop + view.height, `${size.width}px: tấm từ ${open.top} tới ${open.foot}, vùng nhìn ${view.offsetTop}–${view.offsetTop + view.height}`);
        await page.evaluate(() => window.__keyboard(null)); await page.waitForTimeout(500);
        const back = await read();
        expect(Math.abs(back.top - rest.top) <= 1 && Math.abs(back.foot - rest.foot) <= 1, `${size.width}px: đóng bàn phím mà tấm chưa về chỗ`);
        seen.push(`${size.width}px: ${open.top}–${open.foot} trong ${view.offsetTop}–${view.offsetTop + view.height}`);
        await session.close();
      }
      return seen.join("; ");
    },
  },
  {
    id: "TC_UI_073", layer: "UI", kind: "Edge", env: "mock", name: "Ảnh lớn: chụm thu nhỏ rồi nhấc lệch tay, xoay máy lúc đang phóng to, ảnh không kẹt lệch",
    pre: "Màn ảnh lớn của máy mài, hai ngón tay thật.", steps: "1. Chụm hai ngón, nhấc một ngón, kéo ngón còn lại 60px rồi nhấc<br>2. Phóng 200%, kéo sát mép, xoay ngang máy bảng",
    expected: "Sau khi chụm, ảnh về giữa; sau khi xoay, ảnh phóng to không hở mép.",
    run: async (t) => {
      const session = await t.open({ width: 820, height: 1180, mobile: true });
      const { page } = session;
      await session.go(`${DETAIL}dcsm03-100`, 1200);
      await page.locator(".pd-photo").first().click();
      await page.waitForSelector(".viewer__frame img", { timeout: 6000 }); await page.waitForTimeout(600);
      const cdp = await session.context.newCDPSession(page);
      const send = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
      const left = { x: 260, y: 560, id: 1 }; const right = { x: 560, y: 560, id: 2 };
      const shift = () => page.evaluate(() => { const matrix = new DOMMatrix(getComputedStyle(document.querySelector(".viewer__frame img")).transform); return { x: Math.round(matrix.e), y: Math.round(matrix.f), scale: Number(matrix.a.toFixed(2)) }; });
      await send("touchStart", [left]); await send("touchStart", [left, right]);
      for (let step = 1; step <= 6; step += 1) await send("touchMove", [{ ...left, x: 260 + step * 15 }, { ...right, x: 560 - step * 15 }]);
      // CDP: bớt một điểm trong touchMove nghĩa là nhấc đúng ngón đó.
      for (let step = 1; step <= 6; step += 1) await send("touchMove", [{ ...left, x: 350, y: 560 + step * 10 }]);
      await send("touchEnd", []); await page.waitForTimeout(500);
      const pinched = await shift();
      expect(pinched.x === 0 && pinched.y === 0 && pinched.scale === 1, `Sau khi chụm ảnh lệch ${JSON.stringify(pinched)}`);
      await page.getByRole("button", { name: "Phóng to" }).click(); await page.getByRole("button", { name: "Phóng to" }).click(); await page.waitForTimeout(400);
      await send("touchStart", [left]);
      for (let step = 1; step <= 10; step += 1) await send("touchMove", [{ ...left, x: 260 + step * 50 }]);
      await send("touchEnd", []); await page.waitForTimeout(400);
      const pulled = await shift();
      expect(pulled.x > 50, `Kéo ảnh đang phóng không di chuyển: ${JSON.stringify(pulled)}`);
      await page.setViewportSize({ width: 1180, height: 820 }); await page.waitForTimeout(600);
      const gap = await page.evaluate(() => {
        const frame = document.querySelector(".viewer__frame"); const image = frame.querySelector("img");
        const matrix = new DOMMatrix(getComputedStyle(image).transform);
        const fit = Math.min(frame.clientWidth / image.naturalWidth, frame.clientHeight / image.naturalHeight);
        return Math.round(Math.abs(matrix.e) - Math.max(0, (image.naturalWidth * fit * matrix.a - frame.clientWidth) / 2));
      });
      expect(gap <= 1, `Xoay máy xong ảnh hở mép ${gap}px`);
      return `chụm xong về giữa; xoay từ lệch ${pulled.x}px, hở ${Math.max(0, gap)}px`;
    },
  },
  {
    id: "TC_UI_074", layer: "UI", kind: "Edge", env: "http", name: "Danh mục: xoay máy bảng thì lưới vẫn đầy hai hàng, không gọi lại máy chủ",
    pre: "Danh mục có 12 sản phẩm.", steps: "1. Mở Danh mục ở 820×1180<br>2. Xoay sang 1180×820 rồi thu về 390",
    expected: "6 thẻ trên 3 cột, 8 thẻ trên 4 cột, 4 thẻ trên 2 cột; không có lượt gọi danh sách sản phẩm nào thêm.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true, width: 820, height: 1180, reducedMotion: "reduce" });
      const { page, api } = session;
      api.on((call) => call.method === "GET" && call.route === "/products", async (call, defaults) => {
        const reply = await defaults(call); const items = reply.json.data.items;
        return { json: { ...reply.json, data: { ...reply.json.data, items: Array.from({ length: 12 }, (_, index) => ({ ...items[index % items.length], id: `qa-${index}`, product_id: `qa-${index}`, slug: `qa-${index}` })) } } };
      });
      await session.go("/categories", 1500);
      const grid = () => page.evaluate(() => { const cards = [...document.querySelectorAll(".category-picks .product-grid > *")]; const tops = cards.map((card) => Math.round(card.getBoundingClientRect().top)); return `${cards.length}/${tops.filter((top) => Math.abs(top - tops[0]) < 3).length}`; });
      const calls = () => api.calls.filter((call) => call.method === "GET" && call.route === "/products").length;
      const seen = [await grid()]; const before = calls();
      for (const [width, height] of [[1180, 820], [390, 760]]) { await page.setViewportSize({ width, height }); await page.waitForTimeout(700); seen.push(await grid()); }
      expect(seen.join(" ") === "6/3 8/4 4/2", `Thẻ/cột: ${seen.join(", ")}`);
      expect(calls() === before, `Xoay máy gọi thêm ${calls() - before} lượt`);
      return `thẻ/cột khi 820, 1180, 390: ${seen.join(", ")}`;
    },
  },
  {
    id: "TC_BL_034", layer: "Logic", kind: "Negative", env: "http", name: "Tắt app khi đơn chưa rõ kết quả: mở lại đặt đúng đơn đó thì không thành hai đơn",
    pre: "Máy chủ đã tạo đơn nhưng câu trả lời bị rớt.", steps: "1. Đặt hàng, rớt mạng lúc nhận trả lời<br>2. Tải lại app, điền lại y như cũ, đặt lại<br>3. Đọc bộ nhớ máy",
    expected: "Cùng Idempotency-Key và cùng nội dung; máy chủ chỉ có 1 đơn; bộ nhớ không giữ số điện thoại, đặt xong thì xóa dấu vết.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true, ...PHONE });
      const { page, api } = session;
      let lost = true;
      api.on((call) => call.method === "POST" && call.route === "/orders" && lost, async (call, defaults) => { await defaults(call); return { abort: true }; });
      await flows.addFirstInStock(session);
      const fill = async () => { await flows.openCheckout(session); await flows.fillRecipient(session); await flows.review(session); };
      await fill();
      await flows.placeOrder(session, { expectSuccess: false });
      await flows.failure(page);
      const stored = await session.storage("hn-order-open-v1");
      expect(stored && !stored.includes("0901234567") && !/Nguy/.test(stored), `Bộ nhớ đơn treo: ${stored}`);
      lost = false;
      await fill();
      const code = await flows.placeOrder(session);
      const posts = orderPosts(session);
      const keys = new Set(posts.map((call) => call.headers["idempotency-key"]));
      expect(posts.length >= 2 && keys.size === 1 && new Set(posts.map((call) => call.body)).size === 1, `${posts.length} lần gửi, ${keys.size} khóa`);
      expect(api.state.created === 1, `Máy chủ có ${api.state.created} đơn`);
      expect(!(await session.storage("hn-order-open-v1")), "Đặt xong mà dấu đơn treo còn");
      return `${posts.length} lần gửi, 1 khóa, 1 đơn ${code}`;
    },
  },
  {
    id: "TC_BL_035", layer: "Logic", kind: "Edge", env: "http", name: "Đơn đặt bằng số khác số đã lưu: hỏi số, không báo lỗi, không tốn thêm lượt tra sai",
    pre: "Máy lưu số A, lịch sử có hai đơn đang xử lý: PV-000111 đặt bằng số B, PV-000222 đặt bằng số A.", steps: "1. Mở danh sách đơn<br>2. Mở PV-000111<br>3. Đếm số lần gọi tra cứu",
    expected: "Đơn PV-000222 vẫn được cập nhật; PV-000111 hiện ô nhập số trống, không câu báo lỗi; số sai chỉ thử một lần.",
    run: async (t) => {
      const entry = (code, day) => ({ code, created_at: `2026-12-${day}T03:00:00Z`, total: 100000, has_unpriced_items: false, item_count: 1, first_item: "Máy", fulfillment_method: "PICKUP", last_status: "NEW" });
      const session = await t.open({ fakeApi: true, ...PHONE });
      const { page, api } = session;
      const tried = [];
      api.on((call) => /lookup/.test(call.route) && /PV-000/.test(call.body ?? ""), (call) => {
        const { code, phone } = JSON.parse(call.body); tried.push(`${code} ${phone}`);
        return code === "PV-000222" && phone === "0901234567" ? { status: 200, json: api.envelope({
          order_id: "qa-order", payment_method: "AT_STORE", recipient_name: "Nguyễn Văn An", recipient_phone: "0901234567", history: [], code, status: "CONFIRMED", created_at: "2026-12-20T03:00:00Z", updated_at: "2026-12-21T03:00:00Z", fulfillment_method: "PICKUP", requested_date: "2026-12-30", time_slot: null,
          subtotal: 100000, shipping_fee: 0, total: 100000, has_unpriced_items: false, items: [{ product_id: "qa-1", name: "Máy", code: "M1", quantity: 1, unit_price: 100000, line_total: 100000 }], can_cancel: false }) }
          : { status: 404, json: api.failure("ORDER_NOT_FOUND") };
      });
      await session.go("/home", 700);
      await page.evaluate(([entries, saved]) => { localStorage.setItem("hn-order-history-v1", JSON.stringify({ version: 1, entries })); localStorage.setItem("hn-checkout-recipient-v1", saved); },
        [[entry("PV-000111", 22), entry("PV-000222", 20)], JSON.stringify({ version: 1, recipient: { full_name: "Nguyễn Văn An", phone: "0901234567", fulfillment_method: "PICKUP", pickup_point_id: "", address: "", province_code: "", province_name: "", ward_name: "" } })]);
      await session.go("/orders", 1500);
      expect((await session.history()).find((item) => item.code === "PV-000222")?.last_status === "CONFIRMED", `Đơn đúng số không được cập nhật; đã tra: ${tried.join(", ") || "không lần nào"}`);
      await page.locator(".order-peek__open", { hasText: "PV-000111" }).click();
      await page.waitForSelector("#lookup-phone", { timeout: 6000 }); await page.waitForTimeout(400);
      expect(await page.inputValue("#lookup-phone") === "", "Ô số điện thoại điền sẵn số không đúng");
      expect(!(await page.locator(".order-field-error").count()), "Báo lỗi khách chưa gây ra");
      expect(tried.filter((item) => item.startsWith("PV-000111")).length === 1, `Tra sai ${tried.join(", ")}`);
      return `tra cứu: ${tried.join(", ")}`;
    },
  },
  {
    id: "TC_BL_036", layer: "Logic", kind: "Edge", env: "mock", name: "Thêm vào giỏ vượt 9.999: nói rõ còn thêm được bao nhiêu, không cắt lặng lẽ",
    pre: "Giỏ đang có 5.555 chiếc.", steps: "1. Ở trang chi tiết chọn 5.555, thêm vào giỏ<br>2. Bấm thêm lần nữa",
    expected: "Giỏ vẫn 5.555; thông báo ghi thêm được tối đa 4.444 chiếc nữa; nút không ghi “Đã thêm”.",
    run: async (t) => {
      const session = await t.open({ ...PHONE, stockUnknown: true });
      const { page } = session;
      await flows.addBySlug(session, "dev-preview-dcsm03-100", 5555);
      await page.waitForTimeout(2200);
      await page.locator(".order-sticky-buy__add").click(); await page.waitForTimeout(500);
      const said = (await page.locator("body").innerText()).replace(/\u00a0/g, " ");
      expect(/Giỏ đang có 5\.555 chiếc, chỉ thêm được tối đa 4\.444 chiếc nữa/.test(said), "Không nói còn thêm được bao nhiêu");
      expect(!/Đã thêm/.test(await page.locator(".order-sticky-buy__add").innerText()), "Nút vẫn ghi Đã thêm");
      expect((await session.cartLines())[0].quantity === 5555, `Giỏ thành ${(await session.cartLines())[0].quantity}`);
      return "giỏ giữ 5.555, báo còn thêm được 4.444";
    },
  },
  {
    id: "TC_BL_037", layer: "Logic", kind: "Edge", env: "mock", name: "Để giỏ mở qua đêm: ngày nhận cũ tự đổi và app nói ra, đặt hàng được ngay",
    pre: "Giỏ đã điền đủ, ngày nhận là ngày mai.", steps: "1. Chỉnh đồng hồ sang hai ngày sau<br>2. Mở lại app<br>3. Đặt hàng",
    expected: "Ngày nhận đổi sang ngày hợp lệ kèm thông báo; đơn đặt được ở lần bấm đầu.",
    run: async (t) => {
      const session = await t.open(PHONE);
      const { page } = session;
      await flows.addFirstInStock(session);
      await flows.openCheckout(session);
      await flows.fillRecipient(session);
      await flows.review(session);
      const day = () => page.locator(".order-row--time b").first().innerText();
      const before = await day();
      await page.clock.setSystemTime(new Date(Date.now() + 2 * 86_400_000));
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await page.waitForFunction((old) => document.querySelector(".order-row--time b")?.innerText !== old, before, { timeout: 6000 });
      const said = (await page.locator("body").innerText()).replace(/\u00a0/g, " ");
      expect(/Ngày nhận cũ đã qua, đổi sang/.test(said), "Đổi ngày mà không nói");
      const after = await day();
      const code = await flows.placeOrder(session);
      return `${before} → ${after}, đơn ${code}`.replace(/\u00a0/g, " ");
    },
  },
  {
    id: "TC_BL_038", layer: "Logic", kind: "Negative", env: "mock", name: "Bản thử trong Zalo không điền tên, số mẫu; không mời quan tâm OA khi chưa khai báo",
    pre: "App chạy dữ liệu mẫu trong Zalo, rồi trên trình duyệt.", steps: "1. Trong Zalo: mở tấm người nhận, đặt xong đọc màn thành công<br>2. Trên trình duyệt: mở tấm, bấm Điền nhanh",
    expected: "Trong Zalo hai ô không có “Nguyễn Văn An / 0901234567” và không có thẻ quan tâm; trên trình duyệt chỉ điền khi bấm và ghi rõ là thông tin mẫu.",
    run: async (t) => {
      const native = await t.open({ ...PHONE, initScript: ZALO });
      await flows.addFirstInStock(native);
      await flows.openCheckout(native); await native.page.waitForTimeout(1200);
      const typed = await native.page.evaluate(() => [document.querySelector("#order-full_name")?.value, document.querySelector("#order-phone")?.value]);
      expect(typed[1] === "" && !/Nguyễn Văn An/.test(typed[0]), `Trong Zalo tự điền ${typed.join(" / ")}`);
      await flows.fillRecipient(native, { name: "Trần Bình" }); await flows.review(native); await flows.placeOrder(native);
      expect(!(await native.page.locator(".zalo-engage").count()), "Còn mời quan tâm OA chưa khai báo");
      await native.close();
      const web = await t.open(PHONE);
      await flows.addFirstInStock(web);
      await flows.openCheckout(web); await web.page.waitForTimeout(900);
      expect(await web.page.inputValue("#order-phone") === "", "Trình duyệt tự điền số mẫu khi chưa bấm");
      await web.page.locator(".order-zalo-fill button").click();
      await web.page.waitForSelector(".order-zalo-fill__done", { timeout: 6000 });
      const note = await web.page.locator(".order-zalo-fill__done").innerText();
      expect(/thông tin mẫu/.test(note), `Ghi: ${note}`);
      return `Zalo: ô trống; trình duyệt: “${note.trim()}”`;
    },
  },
  {
    id: "TC_BL_039", layer: "Logic", kind: "Negative", env: "http", name: "Gửi yêu cầu bị rớt mạng, thoát ra rồi vào gửi lại: vẫn là một yêu cầu",
    pre: "Form tư vấn từ trang chi tiết.", steps: "1. Điền form, gửi, rớt mạng<br>2. Bấm Back rồi vào lại form<br>3. Gửi lại",
    expected: "Hai lần gửi dùng cùng một Idempotency-Key.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true, ...PHONE });
      const { page, api } = session;
      const keys = [];
      api.on((call) => call.method === "POST" && /quote/.test(call.route), (call) => { keys.push(call.headers["idempotency-key"]); return { abort: true }; });
      await session.go(`/products/${api.fixtures.slug}`, 900);
      const enter = async () => { await page.locator("button.stage-link", { hasText: "Tư vấn thông số" }).click(); await page.waitForSelector("#quote-phone", { timeout: 8000 }); await page.waitForTimeout(800); };
      const send = async () => { const count = keys.length; await page.locator('.lead-form button[type="submit"]').click(); for (let wait = 0; wait < 40 && keys.length === count; wait += 1) await page.waitForTimeout(200); await page.waitForTimeout(500); };
      await enter();
      await page.fill("#quote-full_name", "Trần Bình"); await page.fill("#quote-phone", "0912345678"); await page.fill("#quote-note", "Cần tư vấn máy khoan");
      await send();
      expect(keys.length >= 1, "Lần đầu chưa gửi được yêu cầu");
      const first = keys.length;
      await page.goBack(); await page.waitForTimeout(700);
      await enter(); await send();
      expect(keys.length > first, "Lần hai chưa gửi");
      expect(new Set(keys).size === 1, `Các khóa: ${keys.join(", ")}`);
      return `${keys.length} lần gửi, 1 khóa`;
    },
  },
];
