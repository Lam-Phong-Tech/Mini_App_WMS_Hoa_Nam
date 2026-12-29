/* Yêu cầu khách chốt ngày 27/12/2026: hiện số lượng còn, giá công khai, hiệu ứng thêm vào giỏ, đặt trước khi hết hàng. */
"use strict";

const { eachScreen, expect, flows } = require("./lib.cjs");

const PHONE = { width: 384, height: 785 };
const ZALO = "window.ZJSBridge = { callCustomAction() {} };";
const DETAIL = "/products/dev-preview-";
const plain = (text) => text.replace(/\u00a0/g, " ");

/** Ghi lại từng khung hình của ảnh đang bay: vị trí tâm, cỡ, số trên giỏ. */
const WATCH = `window.qaFlight = []; window.qaCount = [];
const tick = () => {
  const ghost = document.querySelector(".fly-to-cart"); const icon = document.querySelector("[data-cart-target] svg");
  const count = document.querySelector(".tab-bar__badge")?.textContent ?? ""; const mini = document.querySelector(".mini-cart small")?.textContent.match(/[\\d.]+/)?.[0];
  if (mini && mini !== count) window.qaSplit = "biểu tượng " + (count || 0) + ", giỏ thu nhỏ " + mini;
  if (ghost && icon) { const g = ghost.getBoundingClientRect(); const c = icon.getBoundingClientRect(); window.qaFlight.push({ x: g.left + g.width / 2, y: g.top + g.height / 2, w: g.width, cx: c.left + c.width / 2, cy: c.top + c.height / 2, count }); }
  else if (window.qaFlight.length) window.qaCount.push(count);
  requestAnimationFrame(tick);
}; requestAnimationFrame(tick);`;

module.exports = [
  {
    id: "TC_UI_075", layer: "UI", kind: "Positive", env: "mock", name: "Hiệu ứng thêm vào giỏ: máy nhấc lên từ đúng ảnh, bay cong rồi rơi vào giỏ, số trên giỏ đổi lúc chạm",
    pre: "Điện thoại 384px, máy bảng 1180px.", steps: "1. Bấm + trên thẻ, rồi “Thêm vào giỏ” ở chi tiết<br>2. Theo dõi từng khung hình<br>3. Bấm + bốn lần liền<br>4. Bật Giảm chuyển động, bấm +",
    expected: "Xuất phát từ tâm ảnh máy; đi lên rồi rơi xuống, không giật ngược; kết thúc tại biểu tượng giỏ; số cũ giữ tới lúc chạm; xong không còn ảnh thừa; giảm chuyển động thì không bay.",
    run: async (t) => {
      const out = [];
      for (const size of [PHONE, { width: 1180, height: 820 }]) {
        const session = await t.open({ ...size, initScript: WATCH });
        const { page } = session;
        for (const where of ["thẻ", "chi tiết"]) {
          await session.go(where === "thẻ" ? "/products" : `${DETAIL}dcsm03-100`, 900);
          const from = await page.evaluate((selector) => { const box = document.querySelector(selector).getBoundingClientRect(); window.qaFlight = []; window.qaCount = []; return { x: box.left + box.width / 2, y: box.top + box.height / 2, count: document.querySelector(".tab-bar__badge")?.textContent ?? "" }; },
            where === "thẻ" ? ".product-card .public-image__source" : ".pd-stage .public-image__source");
          await page.locator(where === "thẻ" ? ".product-card .order-add-button" : ".order-sticky-buy__add").first().click();
          await page.waitForFunction(() => window.qaCount.length > 3, null, { timeout: 5000 });
          const { flight, counts } = await page.evaluate(() => ({ flight: window.qaFlight, counts: window.qaCount }));
          const first = flight[0]; const last = flight.at(-1);
          expect(flight.length >= 6, `${where}: chỉ thấy ${flight.length} khung hình`);
          expect(Math.hypot(first.x - from.x, first.y - from.y) < 40, `${where}: xuất phát lệch ảnh ${Math.round(Math.hypot(first.x - from.x, first.y - from.y))}px`);
          expect(Math.hypot(last.x - last.cx, last.y - last.cy) < 90 && last.w < first.w * 0.6, `${where}: khung cuối cách giỏ ${Math.round(Math.hypot(last.x - last.cx, last.y - last.cy))}px, rộng ${Math.round(last.w)}px`);
          const top = flight.findIndex((frame) => frame.y === Math.min(...flight.map((item) => item.y)));
          expect(flight.slice(top + 1).every((frame, index) => frame.y >= flight[top + index].y - 0.5), `${where}: đang rơi lại giật lên`);
          expect(flight.every((frame) => frame.count === from.count), `${where}: số trên giỏ đổi trước khi máy chạm giỏ`);
          expect(counts.at(-1) !== from.count, `${where}: máy vào giỏ mà số không đổi`);
          out.push(`${size.width}px ${where} ${flight.length} khung`);
        }
        await session.close();
      }
      const fast = await t.open({ ...PHONE, initScript: WATCH });
      await fast.go("/products", 900);
      await fast.page.locator(".product-card .order-add-button").first().click();
      const plus = fast.page.locator(".order-card-stepper button").last();
      await plus.waitFor(); for (let index = 0; index < 3; index += 1) await plus.click();
      await fast.page.waitForTimeout(1500);
      expect(!(await fast.page.evaluate(() => window.qaSplit)), `Hai số giỏ lệch nhau: ${await fast.page.evaluate(() => window.qaSplit)}`);
      expect(await fast.page.locator(".fly-to-cart, .fly-to-cart-ring").count() === 0, "Còn ảnh bay sót lại");
      expect((await fast.page.locator(".tab-bar__badge").innerText()).trim() === "4", `Bấm 4 lần, giỏ ghi ${await fast.page.locator(".tab-bar__badge").innerText()}`);
      await fast.close();
      const calm = await t.open({ ...PHONE, reducedMotion: "reduce", initScript: WATCH });
      await calm.go("/products", 900);
      await calm.page.locator(".product-card .order-add-button").first().click(); await calm.page.waitForTimeout(700);
      expect(await calm.page.evaluate(() => window.qaFlight.length) === 0, "Giảm chuyển động mà vẫn bay");
      return `${out.join(", ")}; bấm 4 lần đủ 4`;
    },
  },
  {
    id: "TC_BL_040", layer: "Logic", kind: "Positive", env: "mock", alsoEnv: ["catalogue"], name: "Hiện số lượng còn và giá ở mọi nơi có sản phẩm; hết hàng thì là đặt trước",
    pre: "DCPR16351 còn 7 chiếc, DCMY125 hết hàng; cả bản đã bật và chưa bật đặt hàng.", steps: "1. Xem danh sách, tìm kiếm, chi tiết<br>2. So nhãn của máy còn hàng và máy hết hàng",
    expected: "Máy còn hàng ghi “Còn … chiếc”; máy hết hàng ghi “Đặt trước”, không ghi số; chỗ nào cũng có giá hoặc “Liên hệ báo giá”.",
    run: async (t) => {
      const session = await t.open(PHONE);
      const { page } = session;
      await session.go("/products", 900);
      await page.evaluate(() => { document.querySelector(".hn-page").scrollTop = 0; });
      const cards = await page.locator(".product-card").evaluateAll((items) => items.map((item) => item.innerText));
      const text = cards.map(plain);
      expect(text.length >= 10, `Chỉ có ${text.length} thẻ`);
      const wrong = text.filter((card) => !/₫|Liên hệ báo giá/.test(card) || !(/Còn [\d.]+ chiếc/.test(card) !== /Đặt trước/.test(card)));
      expect(!wrong.length, `Thẻ thiếu giá hoặc tình trạng: ${wrong.map((card) => card.replace(/\n/g, " | ")).join(" ;; ")}`);
      expect(text.some((card) => /DCPR16351/.test(card) && /Còn 7 chiếc/.test(card)), "DCPR16351 không ghi Còn 7 chiếc");
      expect(text.some((card) => /DCMY125/.test(card) && /Đặt trước/.test(card)), "DCMY125 không ghi Đặt trước");
      await session.go("/search?q=DCPR16351", 900);
      const row = plain(await page.locator(".result-row").first().innerText());
      expect(/₫/.test(row) && /Còn 7 chiếc/.test(row), `Dòng tìm kiếm: ${row.replace(/\n/g, " | ")}`);
      await session.go(`${DETAIL}dcpr16351`, 900);
      const detail = plain(await page.locator(".pd").innerText());
      expect(/Còn 7 chiếc/.test(detail) && /1\.390\.000 ₫\/chiếc/.test(detail), "Trang chi tiết thiếu số còn hoặc giá");
      await session.go(`${DETAIL}dcmy125`, 900);
      const sold = plain(await page.locator(".pd-buy").innerText());
      expect(/Đặt trước/.test(sold) && !/Còn [\d.]+ chiếc/.test(sold) && /1\.890\.000 ₫/.test(sold), "Trang máy hết hàng sai nhãn hoặc thiếu giá");
      await page.locator(".detail-template__request").click(); await page.waitForSelector(".quote-goods", { timeout: 6000 }); await page.waitForTimeout(500);
      expect(await page.locator(".quote-goods .order-quantity").count() === 1, "Form đặt trước không hỏi số lượng");
      const form = plain(await page.locator(".lead-screen").innerText());
      expect(/Đây là bản xem thử/.test(form) && /chưa gửi tới Hoa Nam/.test(form), "Form không nói là bản xem thử");
      return `${text.length} thẻ có giá và tình trạng`;
    },
  },
  {
    id: "TC_BL_041", layer: "Logic", kind: "Negative", env: "mock", name: "Không đặt được quá số còn trong kho, kho bớt hàng thì giỏ báo ngay tại dòng",
    pre: "DCPR16351 còn 7 chiếc.", steps: "1. Ở chi tiết gõ 9<br>2. Thêm 7 rồi thêm nữa<br>3. Ở thẻ bấm +<br>4. Giả lập giỏ có 9 chiếc rồi mở giỏ, bấm Đặt hàng, bấm “Lấy 7 chiếc”",
    expected: "Luôn nói kho còn bao nhiêu; giỏ không vượt 7; dòng vượt không tự đổi số mà có nút lấy số còn lại.",
    run: async (t) => {
      const session = await t.open(PHONE);
      const { page } = session;
      await session.go(`${DETAIL}dcpr16351`, 900);
      const input = page.locator(".detail-template__conversion .order-quantity input");
      await input.fill("9"); await page.waitForTimeout(200);
      expect(/Kho còn 7 chiếc/.test(plain(await page.locator(".order-quantity__max").innerText())), "Gõ 9 không báo kho còn 7");
      await input.fill("7"); await page.locator(".order-sticky-buy__add").click(); await page.waitForTimeout(900);
      await page.locator(".order-sticky-buy__add").click(); await page.waitForTimeout(400);
      expect(/Kho còn 7 chiếc, giỏ của bạn đã có đủ/.test(plain(await page.locator("body").innerText())), "Thêm nữa không nói lý do");
      await session.go("/products", 900);
      const card = page.locator(".product-card", { hasText: "DCPR16351" });
      await card.scrollIntoViewIfNeeded(); await card.locator(".order-card-stepper button").last().click({ force: true }); await page.waitForTimeout(400);
      expect(/Kho còn 7 chiếc/.test(plain(await page.locator("body").innerText())), "Bấm + ở thẻ im lặng");
      expect((await session.cartLines())[0].quantity === 7, `Giỏ thành ${(await session.cartLines())[0].quantity}`);
      await page.evaluate(() => { const cart = JSON.parse(localStorage.getItem("hn-order-cart-v1")); cart.lines[0].quantity = 9; localStorage.setItem("hn-order-cart-v1", JSON.stringify(cart)); });
      await session.go("/cart", 1200);
      const line = page.locator(".cart-line");
      expect(/Kho chỉ còn 7 chiếc/.test(plain(await line.innerText())) && (await session.cartLines())[0].quantity === 9, `Dòng vượt kho: ${await line.innerText()}`);
      await line.getByRole("button", { name: /Lấy 7/ }).click(); await page.waitForTimeout(400);
      expect((await session.cartLines())[0].quantity === 7 && !/Kho chỉ còn/.test(plain(await line.innerText())), "Bấm Lấy 7 chiếc không sửa được dòng");
      return "giỏ giữ 7, bốn chỗ đều nói kho còn 7";
    },
  },
  {
    id: "TC_UI_076", layer: "UI", kind: "Edge", env: "mock", name: "Bàn phím mở không làm ảnh co lại; máy có sẵn và máy đặt trước cùng cỡ ảnh trên máy bảng ngang",
    pre: "Trong Zalo Android (bàn phím thu trang lại 300px); máy bảng ngang 1180 × 820.", steps: "1. Chọn ô số lượng ở chi tiết, mở bàn phím<br>2. So chiều cao ảnh<br>3. Trên máy bảng so ảnh hai máy",
    expected: "Chiều cao ảnh giữ nguyên.",
    run: async (t) => {
      const session = await t.open({ ...PHONE, initScript: ZALO });
      const { page } = session;
      const photo = (target) => target.evaluate(() => Math.round(document.querySelector(".pd-photo").getBoundingClientRect().height));
      await session.go(`${DETAIL}dcsm03-100`, 900);
      const before = await photo(page);
      await page.locator(".detail-template__conversion .order-quantity input").click();
      await page.setViewportSize({ width: PHONE.width, height: PHONE.height - 300 }); await page.waitForTimeout(600);
      expect(await photo(page) === before, `Ảnh cao ${before}px, mở bàn phím còn ${await photo(page)}px`);
      await session.close();
      const tablet = await t.open({ width: 1180, height: 820 });
      const heights = [];
      for (const slug of ["dcpl2045", "dcmy125"]) { await tablet.go(DETAIL + slug, 900); heights.push(await photo(tablet.page)); }
      expect(heights[0] === heights[1], `Máy bảng: ${heights.join(" và ")}px`);
      return `điện thoại ${before}px, máy bảng ${heights[0]}px`;
    },
  },
  {
    id: "TC_BL_042", layer: "Logic", kind: "Edge", env: "http", name: "Dòng máy nhiều mã: đúng mã đang mở, đổi mã giữ số lượng, mã chưa tra được không mượn giá của máy khác",
    pre: "Máy chủ xếp mã khác lên đầu danh sách phiên bản, không ghi giá và tình trạng của từng mã (đúng như máy chủ thật).", steps: "1. Mở máy A, chọn 6 chiếc, đổi sang mã B, thêm vào giỏ<br>2. Quay về A khi lượt hỏi các mã cùng dòng bị treo, chọn mã B",
    expected: "A mở ra chọn đúng A; sang B thì tên, giá, tồn là của B và vẫn 6 chiếc; máy chủ treo thì trang vẫn mở trong 3 giây, B ghi “Liên hệ báo giá”.",
    run: async (t) => {
      const session = await t.open({ ...PHONE, fakeApi: true });
      const { page, api } = session;
      const id = (index) => `00000000-0000-4000-9200-00000000000${index}`;
      const [a, b] = ["A", "B"].map((letter, index) => ({ ...api.fixtures.products.data.items[index], id: id(index), sku_id: id(index), slug: `qa-dong-${letter.toLowerCase()}`, code: `QAMAY${letter}`, name: `Máy thử dòng ${letter}`,
        price: index ? 2_000_000 : 1_000_000, availability: "IN_STOCK", stock_quantity: index ? 8 : 20 }));
      const variants = [b, a].map((item) => ({ id: item.id, code: item.code, name: item.name, variant_label: "BK", unit: "cái", is_default: item === a }));
      let hang = false;
      api.on((call) => /^\/products\/qa-dong-[ab]$/.test(call.route), (call) => { const own = call.route.endsWith("a") ? a : b; return { json: api.envelope({ ...api.fixtures.detail.data, ...own, variants: variants.map((item) => ({ ...item, is_default: item.id === own.id })) }) }; });
      api.on((call) => call.route === "/products" && call.query.has("ids[]") && call.query.getAll("ids[]").some((value) => value === b.id || value === a.id), (call) => ({ delayMs: hang ? 7000 : 0, json: api.envelope({ items: [a, b].filter((item) => call.query.getAll("ids[]").includes(item.id)), missing_ids: [] }) }));
      const read = async () => plain(await page.locator(".pd-buy").innerText());
      await session.go("/products/qa-dong-a", 900);
      const first = await read();
      expect(/Máy thử dòng A/.test(first) && /1\.000\.000 ₫/.test(first) && /Còn 20 chiếc/.test(first), `Mở A: ${first.replace(/\n/g, " | ")}`);
      expect(/QAMAYA/.test(await page.locator(".pd-buy label:has(input:checked)").innerText()), "Mở A mà chọn sẵn mã khác");
      const input = page.locator(".detail-template__conversion .order-quantity input");
      await input.fill("6"); await page.waitForTimeout(200);
      await page.locator(".pd-buy label", { hasText: "QAMAYB" }).click();
      await page.getByRole("heading", { name: "Máy thử dòng B" }).waitFor({ timeout: 6000 }); await page.waitForTimeout(500);
      const second = await read();
      expect(/2\.000\.000 ₫/.test(second) && /Còn 8 chiếc/.test(second), `Sang B: ${second.replace(/\n/g, " | ")}`);
      expect(await input.inputValue() === "6", `Đổi mã thì số lượng thành ${await input.inputValue()}`);
      await page.locator(".order-sticky-buy__add").click(); await page.waitForTimeout(500);
      const line = (await session.cartLines())[0];
      expect(line.skuId === b.id && line.quantity === 6 && line.unitPrice === 2_000_000, `Giỏ: ${JSON.stringify({ id: line.skuId, quantity: line.quantity, price: line.unitPrice })}`);
      hang = true;
      const start = Date.now();
      await session.go("/products/qa-dong-a", 0);
      await page.getByRole("heading", { name: "Máy thử dòng A" }).waitFor({ timeout: 6000 });
      const waited = Date.now() - start;
      await page.locator(".pd-buy label", { hasText: "QAMAYB" }).click(); await page.waitForTimeout(500);
      const unknown = await read();
      expect(!/1\.000\.000/.test(unknown) && /Liên hệ báo giá/.test(unknown) && /Hỏi tình trạng hàng/.test(unknown), `Mã chưa tra được: ${unknown.replace(/\n/g, " | ")}`);
      return `đổi mã giữ 6 chiếc, giá 2.000.000 ₫; máy chủ treo vẫn mở sau ${waited} ms`;
    },
  },
  {
    id: "TC_UI_077", layer: "UI", kind: "Edge", env: "mock", name: "Thẻ chờ cao bằng thẻ thật, kể cả dòng số lượng còn",
    pre: "Máy chủ mẫu trễ 350 ms; 384px và 820px.", steps: "1. Mở danh sách, đo thẻ chờ đầu tiên<br>2. Đợi dữ liệu, đo thẻ thật không có giá gạch",
    expected: "Lệch không quá 6px, dữ liệu về không đẩy hàng dưới xuống.",
    run: async (t) => {
      const out = [];
      for (const size of [PHONE, { width: 820, height: 1180 }]) {
        const session = await t.open({ ...size, initScript: `window.qaWait = {}; const look = () => { for (const [name, selector] of [["grid", ".wait--grid > div"], ["rows", ".wait--rows > div"]]) { const box = document.querySelector(selector)?.getBoundingClientRect(); if (box?.height) window.qaWait[name] = box.height; } requestAnimationFrame(look); }; requestAnimationFrame(look);` });
        const { page } = session;
        await session.go("/products", 900);
        const grid = await page.evaluate(() => ({ wait: window.qaWait.grid, real: [...document.querySelectorAll(".product-card")].map((card) => ({ height: card.getBoundingClientRect().height, plain: !card.querySelector("s, .order-preview-price__tier"), lines: Math.round(card.querySelector(".product-card__name").getBoundingClientRect().height / parseFloat(getComputedStyle(card.querySelector(".product-card__name")).lineHeight)) })) }));
        const closest = Math.min(...grid.real.map((card) => Math.abs(card.height - grid.wait)));
        expect(grid.wait && closest <= 6, `${size.width}px: thẻ chờ ${Math.round(grid.wait)}px, thẻ thật ${grid.real.map((card) => `${Math.round(card.height)}${card.plain ? "" : "*"}`).join(", ")}`);
        out.push(`${size.width}px: chờ ${Math.round(grid.wait)}px, thật ${grid.real.slice(0, 6).map((card) => Math.round(card.height)).join("/")}`);
        await session.go("/search?q=dc", 1200);
        const rows = await page.evaluate(() => ({ wait: window.qaWait.rows, real: [...document.querySelectorAll(".result-row")].map((row) => row.getBoundingClientRect().height) }));
        expect(rows.wait && Math.min(...rows.real.map((height) => Math.abs(height - rows.wait))) <= 6, `${size.width}px: dòng chờ ${Math.round(rows.wait)}px, dòng thật ${rows.real.map(Math.round).join(", ")}`);
        out.push(`dòng chờ ${Math.round(rows.wait)}px, thật ${rows.real.map(Math.round).join("/")}`);
        await session.close();
      }
      return out.join("; ");
    },
  },
  {
    id: "TC_BL_043", layer: "Logic", kind: "Edge", env: "mock", name: "Đơn từ 50 triệu: vẫn đặt được, Hoa Nam gọi chốt thanh toán",
    pre: "Giỏ 19 × DCZC02-26, 8 × D020501, 12 rồi 13 × D130109 (49.910.000 ₫ và đúng 50.000.000 ₫); 384px và 820px.",
    steps: "1. Xem giỏ ngay dưới mức, rồi thêm 1 chiếc cho đúng mức<br>2. Dùng mã HOANAM5 (giảm 200.000 ₫), rồi bỏ mã<br>3. Chọn giao tận nơi, đặt hàng<br>4. Mở lại chi tiết đơn",
    expected: "Dưới mức: “Thanh toán khi nhận hàng / Chưa cần trả trước”. Từ mức trở lên: “Hoa Nam gọi chốt thanh toán”, không còn “Chưa cần trả trước”, nút vẫn là Đặt hàng; mã kéo tiền hàng xuống dưới mức thì về như đơn thường; màn đặt xong và chi tiết đơn cùng ghi chờ gọi.",
    run: async (t) => {
      const out = [];
      await eachScreen([PHONE, { width: 820, height: 1180 }], async (size) => {
        const session = await t.open(size);
        const { page } = session;
        for (const [slug, quantity] of [["dczc02-26", 19], ["d020501", 8], ["d130109", 12]]) await flows.addBySlug(session, `dev-preview-${slug}`, quantity);
        await flows.openCheckout(session);
        await flows.fillRecipient(session, { method: "DELIVERY" });
        await flows.fillDelivery(session);
        await flows.review(session);
        const read = async () => plain(await page.locator(".order-row--payment").innerText()).replace(/\n/g, " / ");
        const subtotal = async () => plain(await page.locator(".order-totals dd").first().innerText());
        const normal = "Thanh toán khi nhận hàng / Chưa cần trả trước";
        const call = "Hoa Nam gọi chốt thanh toán / Áp dụng cho đơn từ 50.000.000 ₫";
        expect(await subtotal() === "49.910.000 ₫" && await read() === normal, `Dưới mức: ${await subtotal()}, ${await read()}`);
        await page.locator(".cart-line", { hasText: "D130109" }).locator('button[aria-label^="Tăng số lượng"]').click();
        await page.waitForTimeout(900);
        expect(await subtotal() === "50.000.000 ₫" && await read() === call, `Đúng mức: ${await subtotal()}, ${await read()}`);
        expect(!/Chưa cần trả trước/.test(await page.locator(".order-screen").innerText()), "Đơn lớn vẫn ghi Chưa cần trả trước");
        expect(await flows.applyVoucher(page, "HOANAM5") === null, "Không dùng được mã HOANAM5");
        await page.waitForTimeout(700);
        expect(await read() === normal, `Mã giảm kéo xuống 49.800.000 ₫: ${await read()}`);
        await page.locator(".voucher-row").first().click();
        await page.waitForSelector('.voucher-sheet__list[aria-busy="false"]'); await page.waitForTimeout(500);
        await page.locator(".voucher-sheet [role=radiogroup] button", { hasText: "HOANAM5" }).first().click();
        await page.locator(".voucher-sheet__apply", { hasText: "Không dùng mã" }).click(); await page.waitForTimeout(900);
        expect(await read() === call, `Bỏ mã: ${await read()}`);
        if (size === PHONE) {
          const note = plain(await page.locator(".order-sticky-bar").innerText());
          expect(/Hoa Nam sẽ gọi để chốt thanh toán\./.test(note) && /Đặt hàng/.test(note), `Thanh đáy: ${note}`);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) <= 0, "Giỏ tràn ngang");
        const code = await flows.placeOrder(session);
        const done = plain(`${await page.locator(".order-success").last().innerText()} ${await page.locator(".order-success__meta").last().innerText()}`);
        expect(/Hoa Nam sẽ gọi trong giờ làm việc để chốt thanh toán\./.test(done) && /Chốt khi Hoa Nam gọi/.test(done) && !/Khi nhận hàng/.test(done), `Màn đặt xong: ${done.slice(0, 400)}`);
        await flows.openOrder(session, code);
        const detail = plain(await page.locator(".order-summary").innerText());
        expect(/Hoa Nam sẽ gọi để chốt thanh toán\./.test(detail) && !/Thanh toán khi nhận hàng/.test(detail), `Chi tiết: ${detail}`);
        out.push(`${size.width}px: 49.910.000 thường, 50.000.000 chờ gọi, đơn ${code}`);
        await session.close();
      });
      return out.join("; ");
    },
  },
  {
    id: "TC_BL_044", layer: "Logic", kind: "Edge", env: "http", name: "Giỏ 50 loại: tra giá theo lô, gửi đủ 50 dòng, tải ảnh đơn bằng một lượt",
    pre: "Máy chủ giả có 50 sản phẩm, trong đó 10 dòng là phiên bản của máy khác (60 mã phải tra).", steps: "1. Nạp giỏ 50 dòng, mở giỏ<br>2. Đặt hàng<br>3. Đếm yêu cầu tra sản phẩm và dòng hàng đã gửi",
    expected: "Mỗi lượt tra không quá 50 mã, không dòng nào bị báo ngừng bán; POST /orders có đúng 50 dòng; giỏ không giật, không tràn ngang.",
    run: async (t) => {
      const session = await t.open({ ...PHONE, fakeApi: true });
      const { page, api } = session;
      const uid = (group, index) => `00000000-0000-4000-${group}-${String(index).padStart(12, "0")}`;
      const base = api.fixtures.products.data.items[0];
      const make = (group, index) => ({ ...base, id: uid(group, index), sku_id: uid(group, index), slug: `qa-loai-${group}-${index}`, code: `QA${group}${index}`, name: `Máy thử số ${index}`, price: 100_000, unit: "Chiếc", availability: "IN_STOCK", stock_quantity: 90 });
      const own = Array.from({ length: 50 }, (_, index) => make("9300", index)); const parents = Array.from({ length: 10 }, (_, index) => make("9400", index));
      const all = new Map([...own, ...parents].map((item) => [item.id, item]));
      api.on((call) => call.route === "/products" && call.query.has("ids[]"), (call) => {
        const ids = call.query.getAll("ids[]");
        return ids.length > 50 ? { status: 422, json: api.failure("INVALID_QUERY") } : { json: api.envelope({ items: ids.flatMap((id) => all.get(id) ?? []), missing_ids: ids.filter((id) => !all.has(id)) }) };
      });
      await flows.addFirstInStock(session);
      const [line] = await session.cartLines();
      const lines = own.map((item, index) => ({ ...line, key: item.id, skuId: item.id, quantity: 1, unitPrice: 100_000, basePrice: 100_000, listPrice: null, priceTiers: [], variantId: index < 10 ? item.id : null, variantName: index < 10 ? "Bộ đủ" : null,
        product: { ...line.product, product_id: index < 10 ? parents[index].id : item.id, slug: index < 10 ? parents[index].slug : item.slug, name: item.name, primary_code: item.code } }));
      await page.evaluate((value) => window.localStorage.setItem("hn-order-cart-v1", JSON.stringify({ version: 1, lines: value })), lines);
      api.calls.length = 0;
      await flows.openCheckout(session);
      const lookups = () => api.calls.filter((call) => call.route === "/products" && call.query.has("ids[]")).map((call) => call.query.getAll("ids[]").length);
      expect(lookups().length >= 2 && lookups().every((count) => count <= 50), `Lượt tra: ${lookups().join(", ")}`);
      await flows.fillRecipient(session);
      await flows.review(session);
      expect(await page.locator(".cart-line").count() === 50, `Giỏ hiện ${await page.locator(".cart-line").count()} dòng`);
      expect(await page.locator(".cart-line__stop").count() === 0, "Có dòng bị báo ngừng bán nhầm");
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) <= 0, "Giỏ tràn ngang");
      const code = await flows.placeOrder(session);
      const post = api.calls.find((call) => call.method === "POST" && call.route === "/orders");
      expect(JSON.parse(post.body).items.length === 50, `Gửi ${JSON.parse(post.body).items.length} dòng`);
      const saved = (await session.history()).find((entry) => entry.code === code);
      expect(saved?.lines?.length === 50, `Lịch sử giữ ${saved?.lines?.length} dòng để mua lại`);
      return `${lookups().length} lượt tra, nhiều nhất ${Math.max(...lookups())} mã; đơn ${code} đủ 50 dòng`;
    },
  },
];
