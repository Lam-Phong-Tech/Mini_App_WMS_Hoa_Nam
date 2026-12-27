/* Đi lại, chạm nhanh, mạng yếu: những lỗi chỉ lộ ra khi dùng app như khách thật (vòng rà 39). */
"use strict";

const { expect, flows } = require("./lib.cjs");
const { textZoom } = require("./text-zoom.cjs");

const PHONE = { width: 384, height: 785 };
const plain = (text) => String(text ?? "").replace(/\s+/g, " ").trim();
const badge = (page) => page.evaluate(() => Number.parseInt(document.querySelector(".tab-bar__badge")?.textContent ?? "0", 10) || 0);
const path = (page) => page.evaluate(() => window.location.pathname);

module.exports = [
  {
    id: "TC_UI_060", layer: "UI", kind: "Negative", env: "http", name: "Riêng API trang chủ hỏng: các màn khác và hotline vẫn dùng được",
    pre: "GET /home trả 500, mọi API khác bình thường.", steps: "1. Mở /home<br>2. Mở /products<br>3. Mở /contact",
    expected: "Trang chủ báo lỗi kèm nút Thử lại, thanh menu còn nguyên; danh sách sản phẩm và số hotline vẫn hiện.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true, ...PHONE });
      const { page, api } = session;
      api.on((call) => call.route === "/home", () => ({ status: 500, json: api.failure("INTERNAL_ERROR") }));
      await session.go("/home", 1500);
      expect(await page.locator(".tab-bar__item").count() >= 3, "Trang chủ lỗi thì mất thanh menu");
      await session.go("/products", 800);
      expect(await page.locator(".product-card").count() > 0, "Danh sách sản phẩm không hiện khi chỉ API trang chủ hỏng");
      await session.go("/contact", 800);
      const text = plain(await session.text(".hn-page"));
      expect(/hotline/i.test(text) && /\d{3,4} \d{3} \d{3,4}/.test(text), `Màn Hỗ trợ không có số hotline: ${text.slice(0, 160)}`);
      return "danh sách, hotline và thanh menu dùng được khi /home trả 500";
    },
  },
  {
    id: "TC_UI_061", layer: "UI", kind: "Edge", env: "mock", name: "Cuối mọi trang không bị thanh đáy che",
    pre: "Giỏ có hàng nên giỏ thu nhỏ hiện. Chữ hệ thống 115% và 130%.", steps: "1. Mở từng màn, cuộn hết trang<br>2. So đáy dòng cuối với mép trên của thanh đáy cao nhất",
    expected: "Dòng cuối của trang nằm trọn phía trên thanh menu, giỏ thu nhỏ, thanh mua.",
    run: async (t) => {
      const covered = [];
      for (const [factor, size] of [[1.15, PHONE], [1.3, { width: 320, height: 568 }]]) {
        const session = await t.open({ ...size, reducedMotion: "reduce", initScript: `(${textZoom})(${factor})` });
        const { page } = session;
        await flows.addFirstInStock(session);
        for (const route of ["/home", "/categories", "/products", "/products/dev-preview-dczc02-26", "/cart", "/orders", "/contact", "/help", "/selection", "/search?q=khoan"]) {
          await session.go(route, 600);
          for (let turn = 0; turn < 4; turn += 1) { await session.scrollTo(999_999); await page.waitForTimeout(250); }
          const over = await page.evaluate(() => {
            const bars = [...document.querySelectorAll(".tab-bar, .order-sticky-bar, .action-bar, .detail-template__conversion")].filter((bar) => ["fixed", "sticky"].includes(getComputedStyle(bar).position)).map((bar) => bar.getBoundingClientRect()).filter((box) => box.height);
            const inBar = (node) => node.closest(".tab-bar, .order-sticky-bar, .action-bar, .detail-template__conversion, .order-visually-hidden");
            const lines = [...document.querySelectorAll(".hn-content :is(p, a, button, b, strong, small, h2, h3, li)")].filter((node) => !inBar(node) && node.textContent.trim() && node.getClientRects().length).map((node) => node.getBoundingClientRect().bottom);
            return Math.round(Math.max(...lines) - Math.min(window.innerHeight, ...bars.map((box) => box.top)));
          });
          if (over > 0) covered.push(`${size.width}px ${route}: che ${over}px`);
        }
        await session.close();
      }
      expect(!covered.length, covered.join("; "));
      return "10 màn ở 2 cỡ máy: dòng cuối nằm trên thanh đáy";
    },
  },
  {
    id: "TC_UI_062", layer: "UI", kind: "Positive", env: "mock", name: "Xem một sản phẩm rồi quay lại: danh sách đứng đúng chỗ cũ",
    pre: "Danh sách sản phẩm đã cuộn xuống.", steps: "1. Cuộn danh sách<br>2. Chạm một thẻ<br>3. Bấm quay lại<br>4. So vị trí thẻ vừa chạm",
    expected: "Thẻ vừa chạm nằm đúng chỗ cũ (lệch không quá 2px).",
    run: async (t) => {
      const session = await t.open(PHONE);
      const { page } = session;
      const seen = [];
      for (const route of ["/products", "/home"]) {
        await session.go(route, 700);
        await session.scrollTo(route === "/home" ? 1700 : 500);
        await page.waitForTimeout(900);
        const card = await page.evaluate(() => { const found = [...document.querySelectorAll(".product-grid [data-card]")].find((node) => { const box = node.getBoundingClientRect(); return box.top > 80 && box.top < 420; }); return found?.dataset.card ?? null; });
        expect(card, `${route}: không tìm được thẻ để chạm`);
        const where = () => page.evaluate((id) => Math.round([...document.querySelectorAll(`.product-grid [data-card="${id}"]`)].pop()?.getBoundingClientRect().top ?? -9999), card);
        const before = await where();
        // Chạm đúng toạ độ như ngón tay: `click()` của Playwright tự cuộn thẻ vào giữa màn trước khi bấm nên làm lệch phép đo.
        const spot = await page.evaluate((id) => { const box = [...document.querySelectorAll(`.product-grid [data-card="${id}"] .product-card__link`)].pop().getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + 60 }; }, card);
        await page.touchscreen.tap(spot.x, spot.y);
        await page.waitForSelector(".pd", { timeout: 8000 });
        await page.waitForTimeout(700);
        await page.goBack();
        await page.waitForSelector(`.product-grid [data-card="${card}"]`, { timeout: 8000 });
        await page.waitForTimeout(1200);
        const after = await where();
        expect(Math.abs(after - before) <= 2, `${route}: thẻ ở ${before}px, quay lại thành ${after}px`);
        seen.push(`${route} lệch ${Math.abs(after - before)}px`);
      }
      return seen.join(", ");
    },
  },
  {
    id: "TC_UI_063", layer: "UI", kind: "Negative", env: "mock", name: "Tải hỏng phần mã của một màn: không trắng màn, có nút Thử lại",
    pre: "Tệp mã của màn So sánh bị ngắt giữa chừng.", steps: "1. Mở /compare khi tệp mã không tải được",
    expected: "Màn hiện lời báo và nút Thử lại, không trống trơn.",
    run: async (t) => {
      const session = await t.open(PHONE);
      const { page } = session;
      await session.context.route(/pages\/compare/, (route) => route.abort());
      await page.goto(session.url("/compare"), { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => /Thử lại|Tải lại/.test(document.body.innerText), null, { timeout: 15_000 });
      return plain(await page.evaluate(() => document.body.innerText)).slice(0, 120);
    },
  },
  {
    id: "TC_UI_064", layer: "UI", kind: "Positive", env: "mock", name: "Banner trang chủ không lặp câu, tên danh mục không bị ảnh che",
    pre: "Chữ hệ thống 130%, máy 320px.", steps: "1. Đọc câu mở đầu của mọi trang banner<br>2. Lật từng danh mục, so chữ với khung ảnh trắng<br>3. Đổi nhóm hàng, so chiều cao sân khấu",
    expected: "Các câu khác nhau; chữ không nằm dưới khung ảnh; sân khấu cao bằng nhau ở ba nhóm.",
    run: async (t) => {
      const session = await t.open({ width: 320, height: 568, reducedMotion: "reduce", initScript: `(${textZoom})(1.3)` });
      const { page } = session;
      await session.go("/home", 900);
      const lines = (await page.locator(".hero-slide > :is(h1, h2)").allInnerTexts()).map(plain);
      expect(lines.length > 1 && new Set(lines).size === lines.length, `Banner lặp câu: ${lines.join(" | ")}`);
      const heights = [];
      for (const domain of ["POWER_TOOLS", "HAND_TOOLS", "ACCESSORIES"]) {
        await session.go(`/categories?domain=${domain}`, 900);
        heights.push(await page.evaluate(() => document.querySelector(".category-slide").offsetHeight));
        const hidden = await page.evaluate(() => [...document.querySelectorAll(".category-slide")].flatMap((slide) => {
          const frame = slide.querySelector(".public-image:not(.public-image--cutout)")?.getBoundingClientRect();
          const title = slide.querySelector("strong"); const range = document.createRange(); range.selectNodeContents(title);
          return frame && [...range.getClientRects()].some((box) => box.right > frame.left && box.bottom > frame.top) ? [title.textContent] : [];
        }));
        expect(!hidden.length, `Ảnh che tên danh mục: ${hidden.join(", ")}`);
      }
      expect(new Set(heights).size === 1, `Sân khấu đổi chiều cao: ${heights.join(" → ")}`);
      return `${lines.length} câu khác nhau; sân khấu ${heights[0]}px ở cả ba nhóm`;
    },
  },
  {
    id: "TC_BL_029", layer: "Logic", kind: "Edge", env: "mock", name: "Đang dùng mã miễn phí ship rồi đổi sang nhận tại cửa hàng: vẫn đặt được đơn",
    pre: "Giỏ đủ điều kiện mã FREESHIP.", steps: "1. Dùng mã FREESHIP<br>2. Chọn nhận tại cửa hàng<br>3. Đặt hàng",
    expected: "Đơn đặt thành công, không bị mã chặn lại.",
    run: async (t) => {
      const session = await t.open(PHONE);
      const { page } = session;
      await flows.addFirstInStock(session);
      await session.go("/cart", 700);
      const error = await flows.applyVoucher(page, "FREESHIP");
      expect(error === null, `Mã FREESHIP không dùng được: ${error}`);
      await page.waitForTimeout(500);
      await flows.fillRecipient(session);
      await flows.review(session);
      return `đặt được đơn ${await flows.placeOrder(session)}`;
    },
  },
  {
    id: "TC_BL_030", layer: "Logic", kind: "Edge", env: "mock", name: "Chạm đúp nút + trên thẻ chỉ thêm một chiếc và không mở trang khác",
    pre: "Giỏ trống.", steps: "1. Chạm hai lần liền nhau (80 ms) vào nút + của một thẻ",
    expected: "Giỏ có đúng 1 chiếc, vẫn ở màn danh sách.",
    run: async (t) => {
      const session = await t.open(PHONE);
      const { page } = session;
      await session.go("/products", 700);
      const box = await page.locator(".order-add-button:not(.order-add-button--preorder)").first().boundingBox();
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      await page.touchscreen.tap(x, y);
      await page.waitForTimeout(80);
      await page.touchscreen.tap(x, y);
      await page.waitForTimeout(1200);
      const [count, at] = [await badge(page), await path(page)];
      expect(count === 1, `Giỏ có ${count} chiếc sau một lần chạm đúp`);
      expect(/\/products$/.test(at), `Chạm đúp mở sang ${at}`);
      return "giỏ 1 chiếc, vẫn ở danh sách";
    },
  },
  {
    id: "TC_BL_031", layer: "Logic", kind: "Negative", env: "http", name: "Cấu hình cửa hàng tạm hỏng: giỏ hàng và thanh menu vẫn còn",
    pre: "Khách từng mở app, giỏ có 1 sản phẩm; GET /config trả 500.", steps: "1. Thêm hàng<br>2. /config hỏng<br>3. Mở lại /cart",
    expected: "Dòng hàng vẫn hiện, thanh menu vẫn có mục Giỏ hàng.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true, ...PHONE });
      const { page, api } = session;
      await flows.addFirstInStock(session);
      api.on((call) => call.route === "/config", () => ({ status: 500, json: api.failure("INTERNAL_ERROR") }));
      await page.evaluate(() => window.sessionStorage.clear());
      await session.go("/cart", 1500);
      expect(await page.locator(".cart-line").count() === 1, "Cấu hình hỏng thì giỏ mất hàng");
      expect(await page.locator(".tab-bar__item", { hasText: "Giỏ hàng" }).count() > 0, "Cấu hình hỏng thì mất mục Giỏ hàng");
      return "giỏ còn 1 dòng, thanh menu còn mục Giỏ hàng";
    },
  },
  {
    id: "TC_BL_032", layer: "Logic", kind: "Edge", env: "mock", name: "Tra cứu đơn khi gõ mã không có gạch nối, chữ thường",
    pre: "Đã có một đơn.", steps: "1. Đặt một đơn<br>2. Ở Đơn hàng của tôi, gõ mã viết liền chữ thường và số điện thoại",
    expected: "Mở đúng đơn.",
    run: async (t) => {
      const session = await t.open(PHONE);
      const { page } = session;
      const code = await flows.orderPickup(session);
      await session.go("/orders", 700);
      await page.fill("#lookup-code", code.replace(/-/g, "").toLowerCase());
      await page.fill("#lookup-phone", "0901234567");
      await page.locator(".order-lookup .order-button").click();
      await page.waitForSelector(".order-status-card", { timeout: 12_000 });
      const at = decodeURIComponent(await path(page));
      expect(at.endsWith(code), `Mở ${at} thay vì ${code}`);
      return `gõ ${code.replace(/-/g, "").toLowerCase()} mở đúng ${code}`;
    },
  },
];
