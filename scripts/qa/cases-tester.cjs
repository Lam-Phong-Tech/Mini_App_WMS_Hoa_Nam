/* Lỗi tester báo trên iPhone (vòng 40): mỗi lỗi trong tệp kiểm thử có một ca giữ nó không quay lại. */
"use strict";

const { expect, flows } = require("./lib.cjs");

const IPHONE = { width: 390, height: 760 };
const ZALO = "window.ZJSBridge = { callCustomAction() {} };";
const DETAIL = "/products/dev-preview-";
const MACHINES = ["dcpl2045", "dczc02-26", "dcsm03-100", "dcmy125", "ddf07-100", "dcpr16351", "djz03-6", "dzc05-26b", "d051612b", "d020501", "d130109", "d211508"];

/** Ngón tay thật (CDP): trình duyệt tự phân xử cuộn, vuốt, hủy chạm như trên máy. */
const finger = async (session) => {
  const cdp = await session.context.newCDPSession(session.page);
  const send = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" || type === "touchCancel" ? [] : [{ x, y }] });
  return {
    down: (x, y) => send("touchStart", x, y), up: () => send("touchEnd"), cancel: () => send("touchCancel"),
    async move(from, to, watch) {
      for (let step = 1; step <= 12; step += 1) {
        await send("touchMove", from[0] + (to[0] - from[0]) * step / 12, from[1] + (to[1] - from[1]) * step / 12);
        await session.page.waitForTimeout(16);
        if (watch) await watch();
      }
    },
  };
};
const strip = (page) => page.evaluate(() => {
  const box = (selector) => { const rect = document.querySelector(selector)?.getBoundingClientRect(); return rect ? { top: Math.round(rect.top), bottom: Math.round(rect.bottom), height: Math.round(rect.height) } : null; };
  return { strip: box(".pull-refresh"), header: box(".app-bar"), logo: box(".app-bar__logo .brand-logo"), icon: box(".app-bar__button > svg"), hero: box(".home-stage"), badge: box(".pull-refresh__badge"), busy: Boolean(document.querySelector(".pull-refresh.is-refreshing")) };
});

module.exports = [
  {
    id: "TC_UI_065", layer: "UI", kind: "Positive", env: "mock", name: "Đầu trang cân trên dưới, thẳng hàng viên nút Zalo",
    pre: "iPhone 390px, máy bảng 820px.", steps: "1. Mở trang chủ, danh mục, chi tiết, giỏ<br>2. Đo khoảng trên và dưới logo",
    expected: "Tâm logo ở 20px (tâm viên nút Zalo); biểu tượng bên trái và logo cách mép trên, mép dưới bằng nhau, từ 8px trở lên.",
    run: async (t) => {
      const seen = [];
      for (const size of [IPHONE, { width: 820, height: 1180 }]) {
        const session = await t.open(size);
        for (const route of ["/home", "/categories", `${DETAIL}dcsm03-100`, "/cart"]) {
          await session.go(route, 400);
          const { header, logo, icon } = await strip(session.page);
          const above = logo.top - header.top; const below = header.bottom - logo.bottom;
          expect(Math.abs((logo.top + logo.bottom) / 2 - 20) <= 1, `${size.width}px ${route}: tâm logo ở ${(logo.top + logo.bottom) / 2}px`);
          expect(Math.abs(above - below) <= 1 && above >= 8, `${size.width}px ${route}: logo cách trên ${above}px, dưới ${below}px`);
          const iconAbove = icon.top - header.top; const iconBelow = header.bottom - icon.bottom;
          expect(Math.abs(iconAbove - iconBelow) <= 1 && iconAbove >= 8, `${size.width}px ${route}: biểu tượng cách trên ${iconAbove}px, dưới ${iconBelow}px`);
          seen.push(`${above}/${below}`);
        }
        await session.close();
      }
      return `trên/dưới logo: ${[...new Set(seen)].join(", ")}px`;
    },
  },
  {
    id: "TC_UI_066", layer: "UI", kind: "Edge", env: "mock", name: "Kéo để tải lại: chỉ khi kéo dọc, không đè logo và banner",
    pre: "Trang chủ ở đỉnh trang, ngón tay thật.", steps: "1. Vuốt ngang banner lệch xuống 70px<br>2. Kéo dọc 200px rồi thả<br>3. Kéo dọc rồi hệ thống hủy cú chạm",
    expected: "Vuốt ngang không hiện huy hiệu; kéo dọc mở dải riêng phía trên đầu trang, đẩy đầu trang và banner xuống; thả hay hủy thì dải thu về 0.",
    run: async (t) => {
      const session = await t.open({ ...IPHONE, mobile: true });
      const { page } = session;
      await session.go("/home", 1200);
      const hand = await finger(session);
      let widest = 0;
      await hand.down(330, 260); await hand.move([330, 260], [70, 330], async () => { widest = Math.max(widest, (await strip(page)).strip.height); }); await hand.up();
      expect(widest === 0, `Vuốt ngang banner mở dải tải lại ${widest}px`);
      await page.waitForTimeout(900);
      let peak = 0;
      await hand.down(195, 200); await hand.move([195, 200], [200, 400], async () => {
        const at = await strip(page); peak = Math.max(peak, at.strip.height);
        expect(at.header.top >= at.strip.bottom - 1 && at.hero.top >= at.header.bottom - 1, `Dải đè lên phần khác: ${JSON.stringify(at)}`);
      }); await hand.up();
      expect(peak >= 50, `Kéo dọc chỉ mở ${peak}px`);
      await page.waitForTimeout(280);
      const during = await strip(page);
      expect(during.busy && during.strip.height >= 50 && during.badge.bottom <= during.header.top, `Đang tải lại: ${JSON.stringify(during)}`);
      await page.waitForFunction(() => !document.querySelector(".pull-refresh.is-refreshing"), null, { timeout: 8000 });
      await page.waitForTimeout(400);
      expect((await strip(page)).strip.height === 0, "Tải xong dải không thu lại");
      await hand.down(195, 200); await hand.move([195, 200], [195, 320]); await hand.cancel(); await page.waitForTimeout(400);
      const after = await strip(page);
      expect(after.strip.height === 0 && !after.busy, `Hủy chạm mà dải còn ${after.strip.height}px`);
      return `vuốt ngang 0px, kéo dọc ${peak}px, thu về 0`;
    },
  },
  {
    id: "TC_UI_067", layer: "UI", kind: "Positive", env: "mock", name: "Mọi banner trang chủ có đủ hai thông số, kể cả banner đầu lúc vừa hiện",
    pre: "Máy chủ trả lời chậm 350 ms.", steps: "1. Mở app, bắt khung hình đầu tiên có banner<br>2. Xem lần lượt mọi banner",
    expected: "Banner đầu có hai thông số ngay khi hiện; mọi banner có hai thông số, cùng vị trí.",
    run: async (t) => {
      const session = await t.open({ ...IPHONE, initScript: `new MutationObserver(() => { const slide = document.querySelector(".hero-slide"); if (slide && window.qaFirst === undefined) window.qaFirst = slide.querySelectorAll(".hero-slide__specs dd").length; }).observe(document, { childList: true, subtree: true });` });
      const { page } = session;
      await session.go("/home", 3500);
      const first = await page.evaluate(() => window.qaFirst);
      expect(first === 2, `Khung hình đầu của banner có ${first} thông số`);
      const count = await page.locator(".home-stage .carousel__dots > button").count();
      for (let index = 0; index < count; index += 1) { await page.locator(".home-stage .carousel__dots > button").nth(index).click(); await page.waitForTimeout(1500); }
      const slides = await page.evaluate(() => [...document.querySelectorAll(".hero-slide")].map((slide) => ({ specs: slide.querySelectorAll(".hero-slide__specs dd").length, top: Math.round(slide.querySelector(".hero-slide__specs").getBoundingClientRect().top - slide.querySelector(".hero-slide__copy").getBoundingClientRect().top) })));
      expect(count > 1 && slides.every((slide) => slide.specs === 2), `Số thông số từng banner: ${slides.map((slide) => slide.specs).join(", ")}`);
      expect(new Set(slides.map((slide) => slide.top)).size === 1, "Thông số nằm lệch nhau giữa các banner");
      return `${count} banner, mỗi banner 2 thông số`;
    },
  },
  {
    id: "TC_UI_068", layer: "UI", kind: "Edge", env: "mock", name: "Ảnh ở trang chi tiết đứng yên từ khung chờ tới khi tải xong, mọi máy cùng cỡ",
    pre: "Bấm thẻ ở trang chủ; điện thoại và máy bảng.", steps: "1. Bấm một thẻ, đo ảnh ở khung chờ và ảnh thật<br>2. Mở lần lượt 12 máy, đo cạnh dài của máy trong khung",
    expected: "Khung ảnh không đổi vị trí và kích thước; cạnh dài các máy bằng nhau, không vượt 90% bề ngang.",
    run: async (t) => {
      const out = [];
      for (const size of [IPHONE, { width: 820, height: 1180 }]) {
        const session = await t.open({ ...size, reducedMotion: "reduce" });
        const { page } = session;
        await session.go("/products", 600);
        const before = page.evaluate(() => new Promise((resolve) => {
          const seen = []; const until = Date.now() + 2600;
          const tick = () => {
            const image = document.querySelector(".pd-photo .public-image__source");
            if (image?.naturalWidth) { const box = image.getBoundingClientRect(); const pad = getComputedStyle(image).paddingTop; const key = [box.left, box.top, box.width, box.height].map(Math.round).join(",") + ` lề ${pad}`; const where = document.querySelector(".wait--detail") ? "chờ" : "thật"; if (seen.at(-1)?.key !== key || seen.at(-1)?.where !== where) seen.push({ where, key }); }
            if (Date.now() < until) requestAnimationFrame(tick); else resolve(seen);
          };
          tick();
        }));
        await page.locator('[data-card] .public-image').first().click();
        const seen = await before;
        expect(seen.some((item) => item.where === "chờ") && seen.some((item) => item.where === "thật"), `Không bắt được cả hai pha: ${JSON.stringify(seen)}`);
        expect(new Set(seen.map((item) => item.key)).size === 1, `Ảnh đổi khung: ${JSON.stringify(seen)}`);
        const edges = [];
        for (const slug of MACHINES) {
          await session.go(DETAIL + slug, 150);
          await page.waitForFunction(() => document.querySelector(".pd-photo .public-image__source")?.naturalWidth, null, { timeout: 8000 });
          edges.push(await page.evaluate(() => {
            const image = document.querySelector(".pd-photo .public-image__source"); const box = image.getBoundingClientRect(); const pad = parseFloat(getComputedStyle(image).paddingTop) * 2;
            const scale = Math.min((box.width - pad) / image.naturalWidth, (box.height - pad) / image.naturalHeight);
            return { edge: Math.round(Math.max(image.naturalWidth, image.naturalHeight) * scale), share: image.naturalWidth * scale / document.querySelector(".pd-stage").offsetWidth };
          }));
        }
        expect(Math.max(...edges.map((item) => item.edge)) - Math.min(...edges.map((item) => item.edge)) <= 2, `Cạnh dài lệch nhau: ${MACHINES.map((slug, index) => `${slug} ${edges[index].edge}`).join(", ")}`);
        expect(edges.every((item) => item.share <= 0.9), "Có máy rộng quá 90% khung");
        out.push(`${size.width}px: 12 máy cạnh dài ${edges[0].edge}px`);
        await session.close();
      }
      return out.join("; ");
    },
  },
  {
    id: "TC_UI_069", layer: "UI", kind: "Positive", env: "mock", name: "Sản phẩm đã xem: đúng tên mục, thẻ nào cũng có giá, ảnh đủ nét",
    pre: "Đã xem bàn cắt gạch (chờ báo giá), bộ cờ lê, máy mài. Màn 3x như iPhone.", steps: "1. Xem ba sản phẩm<br>2. Về trang chủ, đọc hàng Sản phẩm đã xem<br>3. So cỡ ảnh gốc với cỡ hiển thị",
    expected: "Tiêu đề trùng với màn Sản phẩm đã xem; sản phẩm chưa có giá ghi “Liên hệ báo giá”; ảnh gốc không nhỏ hơn cỡ hiển thị trên màn 3x.",
    run: async (t) => {
      const session = await t.open({ ...IPHONE, deviceScaleFactor: 3 });
      const { page } = session;
      for (const slug of ["d211508", "d051612b", "dcsm03-100"]) await session.go(DETAIL + slug, 500);
      await session.go("/home", 1500);
      const block = page.locator(".home-resume__recent");
      await block.scrollIntoViewIfNeeded(); await page.waitForTimeout(700);
      expect((await block.locator("h2").innerText()).trim() === "Sản phẩm đã xem", `Tiêu đề: ${await block.locator("h2").innerText()}`);
      const prices = await block.locator("li").evaluateAll((items) => items.map((item) => item.querySelector("b")?.textContent.trim() ?? ""));
      expect(prices.length === 3 && prices.every(Boolean) && prices.includes("Liên hệ báo giá"), `Giá trên thẻ: ${prices.join(" | ")}`);
      const soft = await page.evaluate(async () => {
        const images = [...document.querySelectorAll(".home-job img, .home-resume__recent img")];
        images.forEach((image) => { image.loading = "eager"; });
        await Promise.all(images.map((image) => image.decode().catch(() => undefined)));
        return images.flatMap((image) => {
          const pad = parseFloat(getComputedStyle(image).paddingTop) * 2; const box = image.getBoundingClientRect();
          const shown = Math.min((box.width - pad) / image.naturalWidth, (box.height - pad) / image.naturalHeight) * devicePixelRatio;
          return shown > 1.02 ? [`${image.src.split("/").pop()} phóng ${shown.toFixed(2)} lần`] : [];
        });
      });
      expect(!soft.length, `Ảnh bị phóng quá cỡ gốc: ${soft.join(", ")}`);
      return `giá: ${prices.join(" | ")}`;
    },
  },
  {
    id: "TC_BL_033", layer: "Logic", kind: "Edge", env: "mock", name: "Gõ số lượng quá mức ở trang chi tiết: giữ số đang có, trang không trôi",
    pre: "Trong Zalo, bàn phím đang mở (vùng nhìn thấp đi 300px).", steps: "1. Gõ 5555 rồi thêm một số 5<br>2. Bấm xóa lùi<br>3. So vị trí cuộn sau mỗi phím",
    expected: "Ô giữ 5555 kèm câu “Tối đa 9.999 mỗi sản phẩm”; xóa lùi còn 555; trang đứng yên.",
    run: async (t) => {
      const session = await t.open({ ...IPHONE, initScript: ZALO, stockUnknown: true });
      const { page } = session;
      await session.go(`${DETAIL}dcsm03-100`, 900);
      await session.scrollTo(120); await page.waitForTimeout(300);
      const input = page.locator(".detail-template__conversion .order-quantity input").first();
      await input.click();
      await page.setViewportSize({ width: IPHONE.width, height: IPHONE.height - 300 });
      await page.waitForTimeout(600);
      const at = () => page.evaluate(() => Math.round(document.querySelector(".hn-page").scrollTop));
      await input.evaluate((node) => node.select());
      const places = [await at()]; const values = [];
      for (const key of ["5", "5", "5", "5", "5", "Backspace"]) { await page.keyboard.press(key); await page.waitForTimeout(320); places.push(await at()); values.push(await input.inputValue()); if (values.length === 5) expect(/Tối đa 9\.999/.test(await page.locator(".order-quantity__max").first().innerText()), "Không báo mức tối đa"); }
      expect(values.join(",") === "5,55,555,5555,5555,555", `Số trong ô sau từng phím: ${values.join(", ")}`);
      expect(new Set(places).size === 1, `Trang trôi khi gõ: ${places.join(" → ")}`);
      return `${values.join(" → ")}; trang đứng ở ${places[0]}px`;
    },
  },
  {
    id: "TC_UI_070", layer: "UI", kind: "Negative", env: "mock", name: "Xem chính sách dữ liệu khi đặt hàng: đọc được ngay trong app",
    pre: "Giỏ có hàng.", steps: "1. Ở giỏ, bấm “Xem chính sách dữ liệu”<br>2. Đọc, bấm “Đã hiểu”",
    expected: "Tấm giải thích mở trong app, không mở trang ngoài; đóng lại thì vẫn ở giỏ, ô đồng ý không tự tích.",
    run: async (t) => {
      const session = await t.open(IPHONE);
      const { page, context } = session;
      const outside = [];
      context.on("page", (opened) => outside.push(opened.url()));
      page.on("request", (request) => { if (request.isNavigationRequest() && !request.url().startsWith(session.origin)) outside.push(request.url()); });
      await flows.addFirstInStock(session);
      await session.go("/cart", 900);
      await page.locator(".order-policy").click();
      await page.waitForSelector(".hn-sheet .sheet-text", { timeout: 4000 }); await page.waitForTimeout(500);
      const text = await page.locator(".hn-sheet .sheet-text").innerText();
      expect(/số điện thoại/.test(text) && /Lưu trên điện thoại này/.test(text), `Nội dung: ${text.slice(0, 120)}`);
      await page.locator(".hn-sheet__foot .order-button").click(); await page.waitForTimeout(600);
      expect(!outside.length, `Mở ra ngoài: ${outside.join(", ")}`);
      expect(await page.locator(".hn-sheet").count() === 0, "Tấm không đóng");
      expect(!(await page.locator(".order-acknowledge input").isChecked()), "Ô đồng ý bị tích theo");
      return "tấm trong app, không địa chỉ ngoài";
    },
  },
];
