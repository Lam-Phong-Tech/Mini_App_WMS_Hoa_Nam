/* Lớp 1: UI/UX & Frontend. */
"use strict";

const { eachScreen, expect, flows, measure, Blocked } = require("./lib.cjs");
const { textZoom } = require("./text-zoom.cjs");

const L = "UI";
const DETAIL = "/products/dev-preview-dczc02-26";
const SCREENS = ["/home", "/categories", "/products", DETAIL, "/cart", "/checkout", "/orders", "/search", "/help", "/contact", "/saved", "/quote?source=contact"];

const overflowSweep = async (t, sizes) => {
  const found = [];
  for (const [width, height] of sizes) {
    const session = await t.open({ width, height });
    await flows.addFirstInStock(session);
    for (const route of SCREENS) {
      await session.go(route);
      const overflow = await measure.overflowX(session.page);
      if (overflow > 1) found.push(`${width}px ${route}: tràn ngang ${overflow}px`);
    }
    expect(!session.pageErrors.length, `Lỗi JS ở ${width}px: ${session.pageErrors[0]}`);
    await session.close();
  }
  expect(!found.length, found.join("; "));
  return `${sizes.map(([width, height]) => `${width}×${height}`).join(", ")} × ${SCREENS.length} màn: không tràn ngang, không lỗi JS`;
};

/** Đặt đồng hồ của trang tới giờ cho trước (UTC) trong tháng 12/2026; thời gian vẫn trôi. */
const CLOCK = (day, hour) => `(() => { const RealDate = Date; const offset = RealDate.UTC(2026, 11, ${day}, ${hour}, 0) - RealDate.now();
  class ShiftedDate extends RealDate { constructor(...args) { if (args.length) super(...args); else super(RealDate.now() + offset); } static now() { return RealDate.now() + offset; } }
  window.Date = ShiftedDate; })()`;

module.exports = [
  {
    id: "TC_UI_001", layer: L, kind: "Positive", env: "mock", name: "Hiển thị đúng trên điện thoại nhỏ tới lớn",
    pre: "Giỏ có 1 sản phẩm. Khung 320, 360, 390, 430px.", steps: "1. Mở lần lượt 12 màn chính ở từng bề rộng<br>2. Đo độ tràn ngang của trang và vùng cuộn",
    expected: "Không màn nào cuộn ngang, không lỗi JS.",
    run: (t) => overflowSweep(t, [[320, 568], [360, 740], [390, 844], [430, 932]]),
  },
  {
    id: "TC_UI_002", layer: L, kind: "Positive", env: "mock", name: "Hiển thị đúng trên máy tính bảng và khi xoay ngang",
    pre: "Khung 768×1024, 1024×768 và điện thoại xoay ngang 844×390.", steps: "1. Mở 12 màn chính<br>2. Đo độ tràn ngang",
    expected: "Không tràn ngang, không lỗi JS.",
    run: (t) => overflowSweep(t, [[768, 1024], [1024, 768], [844, 390]]),
  },
  {
    id: "TC_UI_003", layer: L, kind: "Edge", env: "mock", name: "Nút chính không bị cắt chữ ở màn 320px",
    pre: "Khung 320×568, giỏ có 1 sản phẩm.", steps: "1. Mở danh sách, chi tiết, giỏ, thanh toán<br>2. Đo từng nút chính: nằm trọn trong màn và chữ không bị cắt",
    expected: "Mọi nút chính nằm trọn bề ngang màn hình, chữ hiện đủ.",
    run: async (t) => {
      const session = await t.open({ width: 320, height: 568 });
      await flows.addFirstInStock(session);
      const problems = [];
      for (const [route, selector] of [["/products", ".order-add-button, .order-card-stepper"], [DETAIL, ".order-detail-purchase button, .detail-template__conversion button"], ["/cart", ".order-sticky-bar .order-button"], ["/checkout", ".order-sticky-bar .order-button"]]) {
        await session.go(route);
        const bad = await session.page.evaluate((query) => [...document.querySelectorAll(query)].filter((element) => element.getBoundingClientRect().width > 0).flatMap((element) => {
          const box = element.getBoundingClientRect();
          const clipped = element.scrollWidth > element.clientWidth + 1;
          return box.left < -0.5 || box.right > window.innerWidth + 0.5 || clipped ? [`${(element.textContent || element.className).trim().slice(0, 24)} (${Math.round(box.left)}–${Math.round(box.right)}${clipped ? ", chữ bị cắt" : ""})`] : [];
        }), selector);
        if (bad.length) problems.push(`${route}: ${bad.join(", ")}`);
      }
      expect(!problems.length, problems.join("; "));
      return "4 màn, mọi nút chính nằm trọn trong 320px";
    },
  },
  {
    id: "TC_UI_004", layer: L, kind: "Edge", env: "mock", name: "Vùng an toàn: tai thỏ và thanh Home không che nội dung",
    pre: "Giả lập vùng an toàn trên 47px, dưới 34px (iPhone có Dynamic Island).", steps: "1. Đặt biến vùng an toàn<br>2. Mở trang chủ, chi tiết, giỏ<br>3. Đo nút đầu trang, thanh tab dưới, thanh mua dính",
    expected: "Nút đầu trang nằm dưới vùng tai thỏ; thanh tab và nút mua nằm trên thanh Home.",
    run: async (t) => {
      const session = await t.open({ initScript: () => {
        const apply = () => {
          const style = document.createElement("style");
          style.textContent = ":root, body, .hn-shell, .hn-theme, .hn-page { --hn-safe-top: 47px !important; --hn-safe-bottom: 34px !important; }";
          document.head.appendChild(style);
        };
        if (document.head) apply(); else document.addEventListener("DOMContentLoaded", apply);
      } });
      await flows.addFirstInStock(session);
      await session.go("/home");
      const home = await session.page.evaluate(() => {
        const menu = document.querySelector(".app-bar__button .ui-icon, .app-bar__button svg").getBoundingClientRect();
        const tabs = [...document.querySelectorAll(".tab-bar__item")].map((item) => item.getBoundingClientRect().bottom);
        return { menuTop: Math.round(menu.top), tabBottom: Math.round(Math.max(...tabs)), height: window.innerHeight };
      });
      expect(home.menuTop >= 47, `Nút đầu trang ở y=${home.menuTop}, lấn vùng tai thỏ 47px`);
      expect(home.tabBottom <= home.height - 34 + 1, `Thanh tab chạm thanh Home: đáy ${home.tabBottom}/${home.height}`);
      await session.go("/cart");
      const cart = await session.page.evaluate(() => {
        const button = document.querySelector(".order-sticky-bar .order-button");
        return button ? Math.round(button.getBoundingClientRect().bottom) : null;
      });
      expect(cart !== null && cart <= home.height - 34 + 1, `Nút chính ở giỏ chạm thanh Home: đáy ${cart}/${home.height}`);
      return `nút đầu trang y=${home.menuTop}, đáy thanh tab ${home.tabBottom}/${home.height}, đáy nút giỏ ${cart}`;
    },
  },
  {
    id: "TC_UI_005", layer: L, kind: "Edge", env: "mock", name: "Logo không đè nút hệ thống của Zalo (viên ⋯ ✕)",
    pre: "Giả lập máy chủ Zalo (data-host=zalo) ở 320, 360, 390px, tai thỏ 0, 47, 59px.", steps: "1. Bật chế độ Zalo<br>2. Đo mép phải logo so với vùng viên nút Zalo (~100px bên phải)",
    expected: "Logo kết thúc trước vùng nút Zalo, không bị cắt.",
    run: async (t) => {
      const notes = [];
      for (const width of [320, 360, 390]) {
        const session = await t.open({ width, height: 700 });
        await session.go("/home");
        await session.page.evaluate(() => { document.documentElement.dataset.host = "zalo"; });
        await session.page.waitForTimeout(300);
        const box = await session.page.evaluate(() => {
          const logo = document.querySelector(".hn-wordmark__lockup").getBoundingClientRect();
          return { left: Math.round(logo.left), right: Math.round(logo.right), width: window.innerWidth };
        });
        expect(box.left >= 44, `${width}px: logo đè nút menu (trái ${box.left})`);
        expect(box.right <= box.width - 96, `${width}px: logo lấn vùng nút Zalo (phải ${box.right}/${box.width})`);
        notes.push(`${width}px: ${box.left}–${box.right}`);
        for (const [route, notch] of [["/home", 47], [DETAIL, 0], [DETAIL, 59]]) {
          await session.go(route);
          const top = await session.page.evaluate((inset) => {
            document.documentElement.dataset.host = "zalo";
            for (const node of document.querySelectorAll(":root, body, .hn-page, .hn-shell")) node.style.setProperty("--hn-safe-top", `${inset}px`);
            const rect = (selector) => document.querySelector(selector).getBoundingClientRect();
            const logo = rect(".hn-wordmark__lockup"), button = rect(".app-bar__button svg");
            return { logo: Math.round(logo.top), right: Math.round(logo.right), button: Math.round(button.top), middle: Math.abs((logo.top + logo.bottom) / 2 - (button.top + button.bottom) / 2) };
          }, notch);
          expect(top.logo >= notch && top.button >= notch, `${width}px ${route}: đầu trang lấn tai thỏ ${notch}px (${JSON.stringify(top)})`);
          expect(top.right <= width - 96 && top.middle <= 4, `${width}px ${route}: logo không cùng hàng với nút hoặc lấn viên nút Zalo (${JSON.stringify(top)})`);
        }
        await session.close();
      }
      return notes.join("; ");
    },
  },
  {
    id: "TC_UI_006", layer: L, kind: "Edge", env: "mock", name: "Bàn phím ảo không che ô đang nhập và nút gửi",
    pre: "Màn 390×844, bàn phím mở làm vùng nhìn còn 390×420.", steps: "1. Mở giỏ, mở tấm Thời gian nhận<br>2. Thu vùng nhìn còn 420px (bàn phím mở)<br>3. Chạm ô Ghi chú<br>4. Nhìn nút Xong của tấm",
    expected: "Ô đang nhập nằm trong vùng nhìn, không bị thanh dính/thanh tab che; nút gửi cuộn tới được và bấm được.",
    run: async (t) => {
      const session = await t.open();
      await flows.addFirstInStock(session);
      await session.go("/cart");
      await flows.openTime(session.page);
      await session.page.setViewportSize({ width: 390, height: 420 });
      await session.page.locator("#order-note").tap();
      await session.page.waitForTimeout(500);
      await session.page.locator("#order-note").scrollIntoViewIfNeeded();
      const field = await measure.isTopmost(session.page, "#order-note");
      expect(field?.visible && field.topmost, `Ô ghi chú bị che hoặc ngoài vùng nhìn: ${JSON.stringify(field)}`);
      const SUBMIT = ".order-form-sheet .hn-sheet__foot .order-button";
      await session.page.locator(SUBMIT).scrollIntoViewIfNeeded();
      const submit = await measure.isTopmost(session.page, SUBMIT);
      expect(submit?.visible && submit.topmost, `Nút gửi bị che khi bàn phím mở: ${JSON.stringify(submit)}`);
      return `ô ghi chú y=${field.top}–${field.bottom}/420, nút gửi y=${submit.top}–${submit.bottom}/420, đều bấm được`;
    },
  },
  {
    id: "TC_UI_007", layer: L, kind: "Positive", env: "mock", name: "Có khung chờ (skeleton) khi tải lâu hơn 300ms",
    pre: "Máy chủ mẫu trễ 350ms.", steps: "1. Mở danh sách, chi tiết, trang chủ<br>2. Theo dõi khung chờ từ lúc trang bắt đầu chạy<br>3. Chờ dữ liệu về",
    expected: "Khung chờ hiện trong lúc tải, biến mất khi có dữ liệu; không có màn trắng.",
    run: async (t) => {
      // Ghi lại từ trước khi trang chạy: khung chờ có xuất hiện không và trong bao lâu.
      const session = await t.open({
        initScript: () => {
          window.__skeleton = {};
          const watch = () => {
            for (const selector of [".wait--grid", ".wait--detail", ".wait--rows"]) {
              const entry = (window.__skeleton[selector] ??= { first: null, last: null });
              if (document.querySelector(selector)) { entry.first ??= performance.now(); entry.last = performance.now(); }
            }
            requestAnimationFrame(watch);
          };
          requestAnimationFrame(watch);
        },
      });
      const seen = [];
      for (const [route, skeleton, content] of [["/products", ".wait--grid", ".product-card"], [DETAIL, ".wait--detail", ".order-detail-purchase"], ["/home", ".wait--grid", ".product-card"]]) {
        await session.page.goto(session.url(route), { waitUntil: "commit" });
        await session.page.waitForSelector(content, { timeout: 15_000 });
        const entry = await session.page.evaluate((selector) => window.__skeleton[selector], skeleton);
        expect(entry?.first !== null, `${route}: không thấy khung chờ ${skeleton}`);
        const shownFor = Math.round(entry.last - entry.first);
        expect(shownFor >= 150, `${route}: khung chờ chỉ lóe ${shownFor}ms`);
        const left = await session.page.locator(skeleton).count();
        expect(left === 0, `${route}: khung chờ còn lại sau khi có dữ liệu`);
        seen.push(`${route} ${shownFor}ms`);
      }
      return `khung chờ hiện rồi được thay bằng dữ liệu ở ${seen.join(", ")}`;
    },
  },
  {
    id: "TC_UI_008", layer: L, kind: "Negative", env: "mock", name: "Bấm đúp nút Đặt hàng chỉ tạo một đơn",
    pre: "Đã tới bước Xác nhận, đã tích đồng ý.", steps: "1. Bấm Đặt hàng hai lần liên tiếp trong cùng một nhịp<br>2. Chờ màn thành công<br>3. Đếm đơn trong máy chủ mẫu và trong lịch sử",
    expected: "Đúng 1 đơn được tạo; nút khóa trong lúc gửi.",
    run: async (t) => {
      const session = await t.open();
      await flows.addFirstInStock(session);
      await flows.openCheckout(session);
      await flows.fillRecipient(session);
      await flows.review(session);
      await flows.steady(session.page, ".order-acknowledge input");
      await session.page.locator(".order-acknowledge input").check();
      await session.page.evaluate(() => {
        const button = [...document.querySelectorAll("button.order-button")].find((item) => /^Đặt hàng/.test(item.textContent.trim()));
        button.click(); button.click(); button.click();
      });
      await session.page.waitForSelector(".order-success", { timeout: 15_000 });
      const created = Object.keys((await session.mockServer()).orderKeys).length;
      const history = await session.history();
      expect(created === 1, `Máy chủ mẫu ghi ${created} khóa đơn (mong đợi 1)`);
      expect(history.length === 1, `Lịch sử có ${history.length} đơn (mong đợi 1)`);
      return "3 lần bấm liên tiếp → 1 khóa chống trùng, 1 đơn trong lịch sử";
    },
  },
  {
    id: "TC_UI_009", layer: L, kind: "Negative", env: "mock", name: "Bấm đúp Thêm vào giỏ không sinh dòng trùng",
    pre: "Giỏ trống, mở danh sách.", steps: "1. Bấm Thêm vào giỏ hai lần liên tiếp trên cùng một thẻ<br>2. So số trên huy hiệu với dữ liệu lưu",
    expected: "Chỉ một dòng cho sản phẩm; số lượng bằng số lần chạm được nhận (1–2); huy hiệu khớp dữ liệu.",
    run: async (t) => {
      const session = await t.open();
      await session.go("/products");
      const button = session.page.locator(".order-add-button:not(.order-add-button--preorder)").first();
      await button.waitFor();
      await button.dblclick({ delay: 20 }).catch(() => undefined);
      // Số trên giỏ đổi khi ảnh máy rơi tới nơi: chờ ảnh cuối cùng đáp xuống.
      await session.page.waitForTimeout(700);
      await session.page.waitForFunction(() => document.querySelector(".tab-bar__badge") && !document.querySelector(".fly-to-cart"), null, { timeout: 4000 }).catch(() => undefined);
      const lines = await session.cartLines();
      const quantity = lines.reduce((sum, line) => sum + line.quantity, 0);
      const badge = Number((await session.page.locator("[data-cart-target]").first().innerText().catch(() => "")).replace(/\D/g, "") || 0);
      expect(lines.length === 1, `Giỏ có ${lines.length} dòng (mong đợi 1)`);
      expect(quantity >= 1 && quantity <= 2, `Số lượng ${quantity} ngoài khoảng 1–2`);
      expect(badge === quantity, `Huy hiệu ${badge} khác dữ liệu ${quantity}`);
      return `1 dòng, số lượng ${quantity}, huy hiệu ${badge}`;
    },
  },
  {
    id: "TC_UI_010", layer: L, kind: "Negative", env: "mock", name: "Bấm đúp Gửi đăng ký đặt trước chỉ tạo một yêu cầu",
    pre: "Sản phẩm tạm hết, mở form đặt trước.", steps: "1. Điền họ tên, số điện thoại, đồng ý<br>2. Gửi form hai lần liên tiếp<br>3. Đếm yêu cầu trong máy chủ mẫu",
    expected: "Đúng 1 yêu cầu được ghi; hiện mã yêu cầu.",
    run: async (t) => {
      const session = await t.open();
      await session.go("/products");
      const preorder = session.page.locator(".order-add-button--preorder").first();
      await preorder.scrollIntoViewIfNeeded();
      await preorder.click();
      await session.page.waitForSelector('.lead-form button[type="submit"]', { timeout: 10_000 });
      await session.page.locator(".lead-form input").first().fill("Trần Thị Bình");
      await session.page.locator('.lead-form input[type="tel"]').fill("0912345678");
      for (const box of await session.page.locator('.lead-form input[type="checkbox"]').all()) await box.check({ force: true });
      await session.page.evaluate(() => { const form = document.querySelector(".lead-form"); form.requestSubmit(); form.requestSubmit(); });
      await session.page.waitForSelector(".lead-success", { timeout: 15_000 });
      const created = Object.keys((await session.mockServer()).quoteKeys).length;
      expect(created === 1, `Máy chủ mẫu ghi ${created} yêu cầu (mong đợi 1)`);
      return `2 lần gửi → 1 yêu cầu, mã ${(await session.page.locator(".lead-success .copy-code b").innerText()).trim()}`;
    },
  },
  {
    id: "TC_UI_011", layer: L, kind: "Positive", env: "mock", name: "Quay lại giữ đúng vị trí cuộn, không thoát nhầm",
    pre: "Danh sách sản phẩm đã cuộn xuống.", steps: "1. Từ Trang chủ sang Danh mục → Tất cả sản phẩm<br>2. Cuộn xuống, mở một sản phẩm<br>3. Bấm quay lại của máy hai lần",
    expected: "Về lại danh sách đúng vị trí đã cuộn; lần quay lại tiếp theo về màn trước, không ra trang trắng.",
    run: async (t) => {
      const session = await t.open();
      await session.go("/home");
      await session.page.locator(".tab-bar__item").nth(1).click();
      await session.settle();
      await session.go("/products");
      await session.page.waitForSelector(".product-card");
      const card = session.page.locator(".product-card__link").nth(6);
      await card.scrollIntoViewIfNeeded();
      await session.page.waitForTimeout(500);
      // Vị trí cần giữ là vị trí đúng lúc khách chạm vào thẻ. Khi máy bận, thẻ còn đang trượt lên (hiệu ứng hiện dần)
      // nên Playwright tự cuộn lại trước khi bấm; ghi vị trí ngay ở cú chạm thay vì đọc trước rồi mới bấm.
      await session.page.evaluate(() => document.addEventListener("pointerdown", () => { window.__qaLeftAt = document.querySelector(".hn-page").scrollTop; }, { capture: true, once: true }));
      await card.click();
      await session.page.waitForSelector(".order-detail-purchase", { timeout: 10_000 });
      const before = await session.page.evaluate(() => window.__qaLeftAt);
      expect(before > 200, `Danh sách chưa cuộn (${before}px)`);
      await session.page.goBack();
      await session.page.waitForSelector(".product-card", { timeout: 10_000 });
      await session.page.waitForTimeout(900);
      const after = await session.page.evaluate(() => document.querySelector(".hn-page").scrollTop);
      expect(Math.abs(after - before) <= 80, `Vị trí cuộn ${before} → ${after}`);
      await session.page.goBack();
      await session.page.waitForTimeout(900);
      const alive = await session.page.locator(".hn-shell:not(.hn-sheet-root)").count();
      expect(alive === 1 && !session.pageErrors.length, "Quay lại lần hai làm app trắng hoặc lỗi");
      return `cuộn ${before}px → quay lại còn ${after}px; quay lại tiếp vẫn trong app`;
    },
  },
  {
    id: "TC_UI_012", layer: L, kind: "Edge", env: "mock", name: "Máy bật Dark Mode vẫn đọc được",
    pre: "Hệ điều hành ở chế độ tối.", steps: "1. Mở trang chủ, thanh toán<br>2. Đo màu nền trang, màu chữ, nền ô nhập",
    expected: "App giữ giao diện sáng nhất quán: nền sáng, chữ tối, ô nhập nền trắng (không bị trình duyệt đảo màu).",
    run: async (t) => {
      const session = await t.open({ colorScheme: "dark" });
      await flows.addFirstInStock(session);
      await flows.openCheckout(session);
      await flows.editRecipient(session.page);
      const colors = await session.page.evaluate(() => {
        const luminance = (color) => { const [r, g, b] = color.match(/\d+(\.\d+)?/g).map(Number); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
        // Ô nhập trong suốt trên khung nền trắng: đọc nền đục gần nhất mà mắt thấy.
        const behind = (selector) => { for (let node = document.querySelector(selector); node; node = node.parentElement) { const color = getComputedStyle(node).backgroundColor; if (!/, 0\)$/.test(color)) return color; } return "rgb(0, 0, 0)"; };
        const input = { backgroundColor: behind("#order-full_name"), color: getComputedStyle(document.querySelector("#order-full_name")).color };
        return { page: luminance(behind(".form-block")), text: luminance(getComputedStyle(document.querySelector(".form-block h3")).color), input: luminance(input.backgroundColor), inputText: luminance(input.color) };
      });
      expect(colors.page > 0.85 && colors.input > 0.9, `Nền bị tối: ${JSON.stringify(colors)}`);
      expect(colors.text < 0.3 && colors.inputText < 0.3, `Chữ bị nhạt: ${JSON.stringify(colors)}`);
      return `độ sáng nền ${colors.page.toFixed(2)}, ô nhập ${colors.input.toFixed(2)}, chữ ${colors.text.toFixed(2)}`;
    },
  },
  {
    id: "TC_UI_013", layer: L, kind: "Edge", env: "mock", name: "Tôn trọng cài đặt Giảm chuyển động",
    pre: "Máy bật Giảm chuyển động.", steps: "1. Mở trang chủ, chờ 7 giây<br>2. Kiểm tra banner và nội dung",
    expected: "Banner không tự chạy; nội dung hiện đủ ngay, không lỗi.",
    run: async (t) => {
      const session = await t.open({ reducedMotion: "reduce" });
      await session.go("/home");
      const dot = () => session.page.evaluate(() => [...document.querySelectorAll(".home-stage .carousel__dots button")].findIndex((item) => item.classList.contains("is-active")));
      const first = await dot();
      await session.page.waitForTimeout(7000);
      const last = await dot();
      const opacity = await session.page.evaluate(() => getComputedStyle(document.querySelector(".hn-content")).opacity);
      expect(first === last, `Banner vẫn tự chuyển (${first} → ${last})`);
      expect(opacity === "1" && !session.pageErrors.length, "Nội dung chưa hiện đủ hoặc có lỗi");
      return `banner đứng ở trang ${first + 1} sau 7 giây`;
    },
  },
  {
    id: "TC_UI_014", layer: L, kind: "Edge", env: "http", name: "Tên sản phẩm dài (dữ liệu thật) không vỡ thẻ",
    pre: "Dữ liệu thật từ máy chủ DEV, tên tới 60+ ký tự. Khung 320px.", steps: "1. Mở danh sách sản phẩm với dữ liệu thật<br>2. Đo chiều cao tên và bề ngang thẻ",
    expected: "Tên hiện tối đa 3 dòng; nội dung không tràn khỏi thẻ.",
    run: async (t) => {
      const session = await t.open({ width: 320, height: 568, fakeApi: true });
      await session.go("/products");
      await session.page.waitForSelector(".product-card", { timeout: 12_000 });
      const report = await session.page.evaluate(() => [...document.querySelectorAll(".product-card")].map((card) => {
        const name = card.querySelector("h2, h3, .product-card__name");
        const style = name ? getComputedStyle(name) : null;
        return { lines: name ? Math.round(name.getBoundingClientRect().height / parseFloat(style.lineHeight)) : 0, overflow: card.scrollWidth - card.clientWidth, length: name?.textContent.length ?? 0 };
      }));
      expect(report.length >= 10, `Chỉ có ${report.length} thẻ`);
      const bad = report.filter((item) => item.lines > 3 || item.overflow > 1);
      expect(!bad.length, `${bad.length} thẻ vỡ: ${JSON.stringify(bad[0])}`);
      return `${report.length} thẻ dữ liệu thật, tên dài nhất ${Math.max(...report.map((item) => item.length))} ký tự, tối đa 3 dòng`;
    },
  },
  {
    id: "TC_UI_015", layer: L, kind: "Negative", env: "http", name: "Ảnh sản phẩm lỗi tải hiện khung thay thế",
    pre: "Máy chủ ảnh bị chặn (mất mạng tới CDN ảnh).", steps: "1. Mở danh sách và chi tiết với dữ liệu thật<br>2. Kiểm tra từng ảnh",
    expected: "Không có biểu tượng ảnh vỡ; mỗi ảnh lỗi được thay bằng khung \"chưa có hình\"; app không lỗi.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true });
      await session.go("/products");
      await session.page.waitForSelector(".product-card", { timeout: 12_000 });
      await session.page.waitForTimeout(2500);
      const state = await session.page.evaluate(() => {
        const images = [...document.querySelectorAll(".product-card img")].filter((image) => image.getBoundingClientRect().top < window.innerHeight);
        return { broken: images.filter((image) => image.complete && image.naturalWidth === 0 && getComputedStyle(image).visibility !== "hidden" && getComputedStyle(image).opacity !== "0").length, fallbacks: document.querySelectorAll(".public-image--fallback").length };
      });
      expect(state.broken === 0, `${state.broken} ảnh vỡ còn hiện`);
      expect(state.fallbacks > 0, "Không thấy khung thay thế nào");
      expect(!session.pageErrors.length, `Lỗi JS: ${session.pageErrors[0]}`);
      return `${state.fallbacks} khung thay thế, 0 ảnh vỡ`;
    },
  },
  {
    id: "TC_UI_016", layer: L, kind: "Positive", env: "mock", name: "Trợ năng: không lỗi nghiêm trọng (axe-core, WCAG 2.1 AA)",
    pre: "Cần gói axe-core. 10 màn chính.", steps: "1. Chạy axe-core trên từng màn<br>2. Lọc lỗi mức serious/critical",
    expected: "0 lỗi serious/critical (tương phản, nhãn, vai trò, tên nút).",
    run: async (t) => {
      let axePath;
      try { axePath = require.resolve("axe-core/axe.min.js"); } catch { throw new Blocked("Chưa cài axe-core (npm i -D axe-core hoặc đặt NODE_PATH)."); }
      const session = await t.open();
      await flows.addFirstInStock(session);
      const found = [];
      for (const route of ["/home", "/products", DETAIL, "/cart", "/checkout", "/orders", "/search", "/help", "/contact", "/quote?source=contact"]) {
        await session.go(route, 1200);
        await session.page.addScriptTag({ path: axePath });
        const violations = await session.page.evaluate(async () => (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] })).violations.filter((item) => ["serious", "critical"].includes(item.impact)).map((item) => `${item.id}×${item.nodes.length} (${item.nodes[0].target.join(" ").slice(0, 70)})`));
        if (violations.length) found.push(`${route}: ${violations.join(", ")}`);
      }
      expect(!found.length, found.join("; "));
      return "10 màn, 0 lỗi serious/critical";
    },
  },
  {
    id: "TC_UI_017", layer: L, kind: "Positive", env: "mock", name: "Vùng chạm đủ lớn (tối thiểu 24×24, nút chính ≥ 44)",
    pre: "Khung 390px, 6 màn chính.", steps: "1. Với mỗi nút/đường dẫn/ô nhập đang thấy, thử chạm 4 điểm cách tâm 11px<br>2. Đo chiều cao nút chính",
    expected: "Mọi điểm thử đều trúng đúng phần tử (WCAG 2.2 mục 2.5.8); nút hành động chính cao ≥ 44px.",
    run: async (t) => {
      const session = await t.open();
      await flows.addFirstInStock(session);
      const small = [];
      for (const route of ["/home", "/products", DETAIL, "/cart", "/checkout", "/orders"]) {
        await session.go(route, 800);
        const bad = await session.page.evaluate(() => {
          const floor = Math.min(...[...document.querySelectorAll(".tab-bar, .order-sticky-bar, .detail-template__conversion")].map((bar) => bar.getBoundingClientRect().top), window.innerHeight);
          const interactive = [...document.querySelectorAll('button, a[href], select, input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), textarea, [role="button"], [role="tab"]')];
          return interactive.flatMap((element) => {
            const box = element.getBoundingClientRect();
            if (box.width === 0 || box.top < 110 || box.bottom > floor || element.disabled) return [];
            if (element.closest("p") && element.tagName === "A") return [];
            const cx = box.left + box.width / 2;
            const cy = box.top + box.height / 2;
            const centre = document.elementFromPoint(cx, cy);
            if (!centre || !(centre === element || element.contains(centre))) return [];
            const miss = [[-11, 0], [11, 0], [0, -11], [0, 11]].filter(([dx, dy]) => {
              const hit = document.elementFromPoint(cx + dx, cy + dy);
              return !(hit && (hit === element || element.contains(hit) || hit.closest("label")?.contains(element)));
            }).length;
            return miss ? [`${(element.getAttribute("aria-label") || element.textContent || element.className).trim().slice(0, 22)} ${Math.round(box.width)}×${Math.round(box.height)}`] : [];
          });
        });
        if (bad.length) small.push(`${route}: ${[...new Set(bad)].slice(0, 4).join(", ")}`);
      }
      expect(!small.length, small.join("; "));
      await session.go("/cart");
      const primary = await session.page.evaluate(() => Math.round(document.querySelector(".order-sticky-bar .order-button").getBoundingClientRect().height));
      expect(primary >= 44, `Nút chính cao ${primary}px`);
      return `6 màn: mọi vùng chạm ≥ 24×24; nút chính cao ${primary}px`;
    },
  },
  {
    id: "TC_UI_018", layer: L, kind: "Positive", env: "mock", name: "Menu là hộp thoại đúng chuẩn: giữ focus, Esc để đóng",
    pre: "Màn Danh mục.", steps: "1. Mở menu<br>2. Kiểm tra focus nằm trong menu<br>3. Nhấn Esc",
    expected: "Menu có role=dialog, focus nằm trong menu, Esc đóng menu và trả focus về nút mở.",
    run: async (t) => {
      const session = await t.open();
      await session.go("/categories");
      await session.page.locator('button[aria-label="Mở menu"]').click();
      await session.page.waitForSelector('.menu-sheet [role="dialog"]', { timeout: 5000 });
      await session.page.waitForTimeout(500);
      const inside = await session.page.evaluate(() => Boolean(document.activeElement?.closest(".menu-sheet")));
      expect(inside, "Focus không nằm trong menu sau khi mở");
      await session.page.keyboard.press("Escape");
      await session.page.waitForTimeout(600);
      expect(await session.page.locator(".menu-sheet").count() === 0, "Esc không đóng menu");
      const back = await session.page.evaluate(() => Boolean(document.activeElement?.closest(".app-bar__button")));
      expect(back, "Focus không trở về nút menu");
      return "role=dialog, focus trong menu, Esc đóng và trả focus";
    },
  },
  {
    id: "TC_UI_019", layer: L, kind: "Negative", env: "mock", name: "Đường dẫn không tồn tại hiện trang 404 có lối về",
    pre: "Đường dẫn /khong-co-trang-nay và /products/khong-ton-tai.", steps: "1. Mở đường dẫn sai<br>2. Bấm nút về trang chủ",
    expected: "Hiện thông báo không tìm thấy kèm nút quay về; không màn trắng, không lỗi JS.",
    run: async (t) => {
      const session = await t.open();
      await session.go("/khong-co-trang-nay");
      expect(await session.page.locator(".hn-empty").count() > 0, "Không có màn 404");
      await session.go("/products/khong-ton-tai-xyz", 800);
      const text = await session.page.locator(".hn-content").innerText();
      expect(/không tìm thấy|không còn|chưa có|không khả dụng|ngừng bán/i.test(text), `Chi tiết sai slug không báo rõ: ${text.slice(0, 80)}`);
      expect(!session.pageErrors.length, `Lỗi JS: ${session.pageErrors[0]}`);
      return "404 trang và 404 sản phẩm đều có thông báo + lối về";
    },
  },
  {
    id: "TC_UI_020", layer: L, kind: "Positive", env: "mock", name: "Trạng thái trống có hướng dẫn bước tiếp theo",
    pre: "Người dùng mới, chưa có dữ liệu.", steps: "1. Mở giỏ, đơn hàng, đã lưu, đã xem, yêu cầu đã gửi, tìm từ khóa vô nghĩa",
    expected: "Mỗi màn có biểu tượng, câu giải thích và ít nhất một nút hành động.",
    run: async (t) => {
      const session = await t.open();
      const missing = [];
      for (const route of ["/cart", "/orders", "/saved", "/recent", "/requests", "/products?q=zzzzqqq"]) {
        await session.go(route, 600);
        const ok = await session.page.evaluate(() => [...document.querySelectorAll(".hn-empty__icon")].some((icon) => icon.parentElement.querySelector("button, a") && icon.parentElement.textContent.trim().length > 10));
        if (!ok) missing.push(route);
      }
      expect(!missing.length, `Thiếu trạng thái trống chuẩn ở: ${missing.join(", ")}`);
      return "6 màn trống đều có biểu tượng + nút hành động";
    },
  },
  {
    id: "TC_UI_021", layer: L, kind: "Positive", env: "mock", name: "Lưới sản phẩm đổi số cột theo màn hình",
    pre: "Khung 390, 768, 1024px.", steps: "1. Mở danh sách ở từng bề rộng<br>2. Đếm số cột của hàng đầu",
    expected: "Điện thoại 2 cột, tablet dọc 3 cột, tablet ngang 4 cột.",
    run: async (t) => {
      const got = [];
      for (const [width, height, columns] of [[390, 844, 2], [768, 1024, 3], [1024, 768, 4]]) {
        const session = await t.open({ width, height });
        await session.go("/products");
        await session.page.waitForSelector(".product-card");
        // offsetTop là vị trí bố cục, không bị lệch bởi hiệu ứng hiện dần (transform) lúc thẻ vừa xuất hiện.
        const count = await session.page.evaluate(() => { const cards = [...document.querySelectorAll(".product-card")]; return cards.filter((card) => card.offsetTop === cards[0].offsetTop).length; });
        expect(count === columns, `${width}px: ${count} cột (mong đợi ${columns})`);
        got.push(`${width}px=${count}`);
        await session.close();
      }
      return got.join(", ");
    },
  },
  {
    id: "TC_UI_022", layer: L, kind: "Positive", env: "dist", serial: true, name: "Chuyển động mượt (đo trên bản build)",
    pre: "Bản build thật, máy thử giảm tốc CPU 4 lần (tương đương điện thoại tầm trung).", steps: "1. Mở trang chủ<br>2. Trong 4 giây vừa cuộn vừa để banner tự chuyển<br>3. Đo khoảng cách giữa các khung hình và tác vụ dài",
    expected: "Khung hình trung vị ≤ 20ms (≈ 60fps trong phòng thử), không có tác vụ nào chặn luồng chính quá 200ms.",
    run: async (t) => {
      const session = await t.open();
      const client = await session.context.newCDPSession(session.page);
      await session.go("/home", 1500);
      await client.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      const result = await session.page.evaluate(() => new Promise((resolve) => {
        const frames = []; const long = [];
        new PerformanceObserver((list) => list.getEntries().forEach((entry) => long.push(Math.round(entry.duration)))).observe({ entryTypes: ["longtask"] });
        const scroller = document.querySelector(".hn-page");
        let last = performance.now(); const start = last;
        const tick = (now) => {
          frames.push(now - last); last = now;
          scroller.scrollTop = Math.abs(Math.sin((now - start) / 700)) * 900;
          if (now - start < 4000) requestAnimationFrame(tick);
          else { frames.sort((a, b) => a - b); resolve({ median: frames[Math.floor(frames.length / 2)], p95: frames[Math.floor(frames.length * 0.95)], frames: frames.length, longest: Math.max(0, ...long) }); }
        };
        requestAnimationFrame(tick);
      }));
      await client.send("Emulation.setCPUThrottlingRate", { rate: 1 });
      expect(result.median <= 20, `Khung hình trung vị ${result.median.toFixed(1)}ms`);
      expect(result.longest <= 200, `Có tác vụ dài ${result.longest}ms`);
      return `${result.frames} khung trong 4s, trung vị ${result.median.toFixed(1)}ms, p95 ${result.p95.toFixed(1)}ms, tác vụ dài nhất ${result.longest}ms (CPU chậm 4×)`;
    },
  },
  {
    id: "TC_UI_023", layer: L, kind: "Edge", name: "Trên Zalo thật: vùng an toàn, bàn phím iOS, vuốt mép để quay lại",
    pre: "iPhone có Dynamic Island + Android, mở Mini App trong Zalo.", steps: "1. Mở app trong Zalo<br>2. Nhập form thanh toán với bàn phím thật<br>3. Vuốt mép trái để quay lại ở từng màn",
    expected: "Không bị che bởi tai thỏ/thanh Home/bàn phím; vuốt quay lại về màn trước, không thoát app.",
    blocked: "Cần máy thật có Zalo. Phòng thử chỉ giả lập được (TC_UI_004, 005, 006, 011 đã đạt).",
  },
  {
    id: "TC_UI_024", layer: L, kind: "Positive", env: "mock", name: "Tấm Lọc và sắp xếp: nút Áp dụng không bị thanh tab che",
    pre: "Khung Galaxy S25 Ultra trong Zalo (412 × 827) và điện thoại nhỏ (360 × 716).", steps: "1. Mở danh sách sản phẩm<br>2. Bấm \"Bộ lọc & sắp xếp\"<br>3. Chọn sắp xếp theo tên<br>4. Bấm \"Áp dụng\"",
    expected: "Hai nút \"Xóa bộ lọc\" và \"Áp dụng\" nằm trên cùng, bấm được; tấm lọc đóng và danh sách nhận tiêu chí sắp xếp.",
    run: async (t) => {
      const got = [];
      for (const [width, height] of [[412, 827], [360, 716]]) {
        const session = await t.open({ width, height });
        await session.go("/products");
        await session.page.locator(".filter-button").first().click();
        await flows.steady(session.page, ".filter-sheet__apply");
        const covered = await session.page.evaluate(() => [".filter-sheet__clear", ".filter-sheet__apply"].filter((selector) => {
          const button = document.querySelector(selector); const box = button.getBoundingClientRect();
          const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          return !(top === button || button.contains(top)) || box.bottom > window.innerHeight;
        }));
        expect(!covered.length, `${width}px: bị che hoặc tràn màn: ${covered.join(", ")}`);
        await flows.pick(session.page, 'input[name="filter-sort"][value="name_asc"]');
        await session.page.locator(".filter-sheet__apply").click({ timeout: 5000 });
        await session.page.waitForFunction(() => !document.querySelector(".filter-sheet__apply") && new URLSearchParams(location.search).get("sort") === "name_asc", null, { timeout: 5000 });
        const nav = await session.page.evaluate(() => getComputedStyle(document.querySelector(".tab-bar")).visibility);
        expect(nav === "visible", `${width}px: đóng tấm lọc rồi mà thanh tab vẫn ẩn`);
        got.push(`${width}px đạt`);
        await session.close();
      }
      return `${got.join(", ")}: bấm Áp dụng được, danh sách sắp theo tên`;
    },
  },
  {
    id: "TC_UI_025", layer: L, kind: "Positive", env: "mock", name: "Thông báo không che thanh tab, thanh mua và thanh \"Đặt hàng\"",
    pre: "Khung 412 × 827, giỏ trống.", steps: "1. Ở danh sách, bấm \"Thêm vào giỏ\" trên thẻ<br>2. Ở trang chi tiết, cuộn xuống rồi bấm \"Thêm vào giỏ\" trên thanh mua dính<br>3. Ở giỏ hàng, xóa một dòng<br>4. Bấm \"Hoàn tác\" khi thông báo còn hiện",
    expected: "Thêm từ thẻ không bật thông báo (thẻ đổi thành bộ − số +); nút ở trang chi tiết tự đổi thành \"Đã thêm\", không bật thông báo; thông báo \"Hoàn tác\" ở giỏ nằm trọn phía trên thanh \"Đặt hàng\" và bấm được.",
    run: async (t) => {
      const session = await t.open({ width: 412, height: 827 });
      const { page } = session;
      const edges = (selector) => page.evaluate((selector) => { const rect = document.querySelector(selector).getBoundingClientRect(); return [Math.round(rect.top), Math.round(rect.bottom)]; }, selector);
      await flows.addFirstInStock(session, 1);
      await page.waitForSelector(".order-card-stepper", { timeout: 5000 });
      await page.waitForTimeout(700);
      expect(await page.locator(".zaui-snackbar-bottom-visible").count() === 0, "Thêm từ thẻ vẫn bật thông báo (che thanh tab trong khi thẻ đã tự báo bằng bộ − số +)");

      await session.go("/products/dev-preview-dczc02-26");
      await session.scrollTo(1200);
      await page.waitForSelector(".detail-template__conversion .order-sticky-buy__add", { timeout: 8000 });
      await page.waitForTimeout(500);
      await page.locator(".order-sticky-buy__add").click();
      await page.waitForSelector(".order-sticky-buy__add.is-added", { timeout: 5000 });
      await page.waitForTimeout(500);
      expect(await page.locator(".zaui-snackbar-bottom-visible").count() === 0, "Trang chi tiết: nút đã tự báo \"Đã thêm\" mà vẫn bật thêm thông báo");

      await session.go("/cart");
      await page.waitForSelector(".cart-line__remove", { timeout: 8000 });
      await page.waitForFunction(() => !document.querySelector(".zaui-snackbar-bottom-visible"), null, { timeout: 8000 });
      await page.locator(".cart-line__remove").first().click();
      await page.waitForSelector(".zaui-snackbar-bottom-visible", { timeout: 5000 });
      await page.waitForTimeout(400);
      const onCart = { snackbar: await edges(".zaui-snackbar"), bar: await edges(".order-sticky-bar") };
      expect(onCart.snackbar[1] <= onCart.bar[0], `Giỏ hàng: thông báo (đáy ${onCart.snackbar[1]}) đè lên thanh "Đặt hàng" (đỉnh ${onCart.bar[0]})`);
      expect(onCart.snackbar[0] > 0, "Thông báo bị đẩy ra ngoài màn hình");
      await page.locator(".zaui-snackbar-action", { hasText: "Hoàn tác" }).click({ timeout: 3000 });
      await page.waitForSelector(".order-sticky-bar .order-button", { timeout: 5000 });
      return `Thẻ và trang chi tiết: tự báo tại nút, không thông báo. Giỏ: ${onCart.snackbar[0]}–${onCart.snackbar[1]}px trên thanh "Đặt hàng" (${onCart.bar[0]}px); nút Hoàn tác bấm được`;
    },
  },
  {
    id: "TC_UI_026", layer: L, kind: "Positive", env: "mock", name: "Tab Hỗ trợ thay nút hỗ trợ nổi",
    pre: "Bật đặt hàng. Khung 412 × 827 và 360 × 716.", steps: "1. Mở trang chủ, đọc thanh tab<br>2. Mở danh sách, danh mục, đơn hàng, hướng dẫn: tìm nút hỗ trợ nổi<br>3. Bấm tab \"Hỗ trợ\"<br>4. Bấm \"Chat Zalo\", rồi \"Hướng dẫn\", rồi quay lại và bấm \"Gửi yêu cầu\"",
    expected: "Thanh tab có 4 mục (Trang chủ, Danh mục, Giỏ hàng, Hỗ trợ), chữ không bị cắt; không màn nào còn nút hỗ trợ nổi; trang Hỗ trợ có đủ Chat Zalo, gọi hotline (hiện số), trạng thái giờ làm việc ba hàng việc hay làm, câu hỏi mở tại chỗ và lịch trong tuần; ngoài giờ thì nút chính là Gửi yêu cầu, bấm vào mở đúng đích; tab Hỗ trợ sáng ở trang Hỗ trợ và Hướng dẫn.",
    run: async (t) => {
      for (const [width, height] of [[412, 827], [360, 716]]) {
        const session = await t.open({ width, height, timezone: "Asia/Ho_Chi_Minh", initScript: CLOCK(23, 3) });
        await session.go("/home");
        const tabs = await session.page.evaluate(() => [...document.querySelectorAll(".tab-bar__item")].map((item) => { const label = item.querySelector("span"); return { text: label.textContent.trim(), cut: label.scrollWidth > label.clientWidth + 1 }; }));
        expect(tabs.map((tab) => tab.text).join("|") === "Trang chủ|Danh mục|Giỏ hàng|Hỗ trợ", `${width}px: thanh tab là "${tabs.map((tab) => tab.text).join("|")}"`);
        expect(!tabs.some((tab) => tab.cut), `${width}px: chữ trên tab bị cắt`);
        const floating = [];
        for (const route of ["/home", "/products", "/categories", "/orders", "/help"]) {
          await session.go(route, 500);
          if (await session.page.locator(".floating-support").count()) floating.push(route);
        }
        expect(!floating.length, `${width}px: còn nút hỗ trợ nổi ở ${floating.join(", ")}`);
        await session.go("/home");
        await session.page.locator(".tab-bar__item", { hasText: "Hỗ trợ" }).click();
        await session.page.waitForSelector(".support-hub", { timeout: 8000 });
        const hub = await session.page.evaluate(() => ({
          rows: [...document.querySelectorAll(".support-channels button, .support-row b")].map((row) => row.textContent.trim()),
          hotline: document.querySelector(".support-call__number")?.textContent.trim() ?? "",
          main: document.querySelector(".support-head__main")?.textContent.trim() ?? "",
          status: document.querySelector(".support-head__status")?.textContent.trim() ?? "",
          active: document.querySelector(".tab-bar__item.is-active")?.textContent.trim() ?? "",
        }));
        expect(hub.rows.join("|") === "Chat Zalo|Gọi hotline|Gửi yêu cầu|Đơn hàng của tôi|Yêu cầu đã gửi|Hướng dẫn đặt hàng" && hub.main === "Chat Zalo" && hub.status === "Đang làm việc, đến 17:30", `${width}px: trang Hỗ trợ có "${hub.rows.join("|")}", nút chính "${hub.main}", trạng thái "${hub.status}"`);
        expect(/^[\d\s.]{8,}$/.test(hub.hotline), `${width}px: hàng hotline không hiện số ("${hub.hotline}")`);
        expect(hub.active === "Hỗ trợ", `${width}px: tab đang sáng là "${hub.active}"`);
        await session.page.evaluate(() => { window.__opened = []; window.open = (url) => { window.__opened.push(String(url)); return null; }; });
        await session.page.locator(".support-head__main--zalo").click();
        await session.page.waitForFunction(() => window.__opened.length > 0, null, { timeout: 5000 });
        const opened = await session.page.evaluate(() => window.__opened[0]);
        expect(/^https:\/\/zalo\.me\//.test(opened), `${width}px: Chat Zalo mở "${opened}"`);
        await session.page.locator(".support-row--help").click();
        await session.page.waitForSelector(".help-screen", { timeout: 8000 });
        const help = await session.page.evaluate(() => ({ active: document.querySelector(".tab-bar__item.is-active")?.textContent.trim() ?? "", back: document.querySelector('button[aria-label="Quay lại"]') !== null }));
        expect(help.active === "Hỗ trợ" && help.back, `${width}px: ở Hướng dẫn tab sáng "${help.active}", có nút quay lại: ${help.back}`);
        await session.page.locator('button[aria-label="Quay lại"]').click();
        await session.page.waitForSelector(".support-hub", { timeout: 8000 });
        await session.page.locator(".support-head__side--request").click();
        await session.page.waitForFunction(() => location.pathname === "/quote" && new URLSearchParams(location.search).get("source") === "contact", null, { timeout: 8000 });
        await session.close();
      }
      const late = await t.open({ width: 412, height: 827, timezone: "Asia/Ho_Chi_Minh", initScript: CLOCK(23, 13) });
      await late.go("/contact");
      const off = await late.page.evaluate(() => ({ main: document.querySelector(".support-head__main").textContent.trim(), status: document.querySelector(".support-head__status").textContent.trim() }));
      expect(off.main === "Gửi yêu cầu" && /^Ngoài giờ, mở lại 08:00/.test(off.status), `Ngoài giờ: ${JSON.stringify(off)}`);
      await late.close();
      return `412px và 360px: 4 tab, không còn nút nổi; Chat Zalo, hotline, gửi yêu cầu và hướng dẫn hoạt động. 20:00: "${off.status}", nút chính "${off.main}"`;
    },
  },
  {
    id: "TC_UI_027", layer: L, kind: "Positive", env: "catalogue", alsoEnv: ["mock"], name: "Bản chưa bật đặt hàng: trang chi tiết luôn có nút gửi yêu cầu, gọi và chat",
    pre: "Chưa bật đặt hàng (chế độ dev-preview). Khung 412 × 827 và 360 × 716. Cấu hình công khai không có hotline và Zalo OA.", steps: "1. Mở trang chi tiết một sản phẩm sẵn hàng, KHÔNG cuộn: đo thanh dính<br>2. Đọc nút gọi, bấm nút chat<br>3. Bấm nút gửi yêu cầu ngay ở màn đầu<br>4. Mở sản phẩm đặt trước<br>5. Bấm \"So sánh\", chờ thông báo<br>6. Mở /orders<br>7. Đối chiếu: mở cùng trang ở bản bật đặt hàng",
    expected: "Thanh dính hiện ngay ở màn hình đầu và bấm được (\"Gửi yêu cầu đặt hàng\", sản phẩm đặt trước là \"Đăng ký đặt trước\"); nút gọi có số, nút chat mở Zalo (không còn nút xám hay báo \"chưa sẵn sàng\"); bấm gửi yêu cầu vào danh sách đã chọn sẵn sản phẩm; thông báo so sánh tự tắt, nút vẫn \"Đã chọn\"; /orders có nút về Trang chủ và \"Xem sản phẩm\". Bản bật đặt hàng: thanh số lượng và nút Thêm vào giỏ cũng hiện và bấm được ngay màn đầu.",
    run: async (t) => {
      const bar = (session) => session.page.evaluate(() => {
        const el = document.querySelector(".detail-template__conversion");
        if (!el) return null;
        const rect = el.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.left + rect.width * 0.65, Math.min(innerHeight - 4, rect.top + rect.height / 2));
        return { tucked: el.classList.contains("is-tucked"), top: Math.round(rect.top), bottom: Math.round(rect.bottom), opacity: getComputedStyle(el).opacity, label: el.querySelector(".detail-template__request")?.textContent.trim() ?? "", tappable: Boolean(hit && el.contains(hit)), viewport: innerHeight };
      });
      for (const [width, height] of [[412, 827], [360, 716]]) {
        const session = await t.open({ width, height });
        await session.go("/products/dev-preview-dcpl2045");
        await session.page.waitForSelector(".detail-template__conversion", { timeout: 10000 });
        await session.page.waitForTimeout(700);
        const first = await bar(session);
        expect(first && !first.tucked && first.opacity === "1" && first.bottom <= first.viewport + 1 && first.tappable, `${width}px: thanh gửi yêu cầu không hiện ở màn đầu (${JSON.stringify(first)})`);
        expect(first.label === "Gửi yêu cầu đặt hàng", `${width}px: nút trên thanh dính là "${first.label}"`);
        const contact = await session.page.evaluate(() => [...document.querySelectorAll(".detail-template__conversion .contact-pair > *")].map((el) => ({ tag: el.tagName, href: el.getAttribute("href") ?? "", disabled: Boolean(el.disabled), label: el.getAttribute("aria-label") ?? "", width: Math.round(el.getBoundingClientRect().width), height: Math.round(el.getBoundingClientRect().height) })));
        expect(contact.length === 2 && contact.every((item) => !item.disabled && item.width >= 40 && item.height >= 40), `${width}px: hai nút liên hệ trên thanh dính: ${JSON.stringify(contact)}`);
        expect(/^tel:\+?\d{8,}$/.test(contact[0].href) && /\d/.test(contact[0].label), `${width}px: nút gọi không có số (${JSON.stringify(contact[0])})`);
        await session.page.evaluate(() => { window.__opened = []; window.open = (url) => { window.__opened.push(String(url)); return null; }; });
        await session.page.locator(".detail-template__conversion .contact-pair [aria-label*='Zalo']").click();
        await session.page.waitForFunction(() => window.__opened.length > 0, null, { timeout: 5000 });
        const opened = await session.page.evaluate(() => window.__opened[0]);
        expect(/^https:\/\/zalo\.me\//.test(opened), `${width}px: nút chat mở "${opened}"`);
        expect(!(await session.page.getByText("chưa sẵn sàng").count()), `${width}px: còn thông báo "chưa sẵn sàng" sau khi bấm chat`);
        await session.page.locator(".detail-template__request").click();
        await session.page.waitForFunction(() => location.pathname === "/selection", null, { timeout: 8000 });
        await session.page.getByRole("button", { name: /Tiếp tục với 1 sản phẩm/ }).waitFor({ timeout: 8000 });
        await session.go("/products/dev-preview-dcmy125");
        await session.page.waitForSelector(".detail-template__conversion", { timeout: 10000 });
        await session.page.waitForTimeout(700);
        const preorder = await bar(session);
        expect(preorder && !preorder.tucked && preorder.tappable && preorder.label === "Đăng ký đặt trước", `${width}px: sản phẩm đặt trước: ${JSON.stringify(preorder)}`);
        if (width === 412) {
          await session.page.locator(".pd-tool", { hasText: "So sánh" }).first().click();
          await session.page.waitForSelector(".zaui-snackbar-bottom-visible", { timeout: 4000 });
          await session.page.waitForFunction(() => !document.querySelector(".zaui-snackbar-bottom-visible"), null, { timeout: 11_000 });
          expect(await session.page.locator(".pd-tool", { hasText: "Đang so sánh" }).count() === 1, "thông báo so sánh tắt nhưng nút không còn \"Đang so sánh\"");
          await session.go("/orders");
          await session.page.waitForSelector(".hn-empty", { timeout: 8000 });
          expect(await session.page.locator('button[aria-label="Quay lại"]').count() === 1 && await session.page.getByRole("button", { name: "Xem sản phẩm" }).count() === 1, "/orders khi chưa mở đặt hàng thiếu nút về Trang chủ hoặc \"Xem sản phẩm\"");
        }
        await session.close();
      }
      const ordering = await t.open({ env: "mock", width: 412, height: 827 });
      await ordering.go("/products/dev-preview-dcpl2045");
      await ordering.page.waitForSelector(".order-detail-purchase", { timeout: 10000 });
      await ordering.page.waitForTimeout(700);
      const atTop = await bar(ordering);
      expect(atTop && atTop.opacity === "1" && atTop.bottom <= atTop.viewport + 1 && atTop.tappable, `bản bật đặt hàng: thanh mua không hiện ở màn đầu (${JSON.stringify(atTop)})`);
      await ordering.close();
      return "412px và 360px: thanh gửi yêu cầu hiện và bấm được ngay màn đầu (kể cả sản phẩm đặt trước); nút gọi có số, nút chat mở zalo.me; thông báo so sánh tự tắt; /orders đủ lối thoát. Bản bật đặt hàng: thanh mua hiện ngay màn đầu";
    },
  },
  {
    id: "TC_UI_028", layer: L, kind: "Positive", env: "mock", name: "Rà lỗi nhỏ: lớp phủ, băng cuộn, thanh dính, máy hẹp, hover trên cảm ứng",
    pre: "Bật đặt hàng. Khung 412 × 827 và 360 × 716.", steps: "1. Mở tấm \"Lọc và sắp xếp\" và tấm chọn tỉnh: thử chạm vào logo ở đầu trang<br>2. Trang chủ: đo khối \"Sản phẩm bán chạy\" và độ tràn ngang ở 360px<br>3. Giỏ hàng: cuộn tới cuối, đo thanh \"Đặt hàng\" so với đáy màn hình<br>4. Chi tiết ở 360px: đo hàng tab và nút \"Thêm vào giỏ\"<br>5. Chi tiết đơn: đo khoảng cách hai nút cuối<br>6. Đếm luật :hover nằm ngoài @media (hover: hover)",
    expected: "Lớp phủ che cả đầu trang (không chạm được logo/ô tìm phía sau); khối bán chạy có một thẻ lớn rồi hai cột, nằm gọn trong lề, trang không tràn ngang; thanh \"Đặt hàng\" tràn hai mép và nằm sát ngay trên thanh tab; 4 tab chi tiết nằm trọn trong 360px, chữ trên nút không gãy dòng; \"Mua lại đơn này\" và \"Hủy đơn\" cách nhau ≥ 8px; không còn luật :hover nào áp dụng trên màn cảm ứng.",
    run: async (t) => {
      const session = await t.open({ width: 412, height: 827 });
      const { page } = session;
      const topmost = (x, y) => page.evaluate(([x, y]) => { const node = document.elementFromPoint(x, y); return { inTopbar: Boolean(node?.closest(".app-bar")), cls: String(node?.className?.baseVal ?? node?.className ?? "").slice(0, 60) }; }, [x, y]);

      await session.go("/products");
      await page.locator(".filter-button").first().click();
      await page.waitForSelector(".filter-sheet .hn-sheet__panel", { timeout: 8000 });
      await page.waitForTimeout(600);
      const overFilter = await topmost(206, 26);
      expect(!overFilter.inTopbar, `Tấm lọc mở mà vẫn chạm được đầu trang (phần tử trên cùng: ${overFilter.cls})`);
      await page.keyboard.press("Escape");
      await page.locator(".filter-sheet__apply").click({ timeout: 3000 }).catch(() => {});

      const hovers = await page.evaluate(() => {
        let loose = 0; let guarded = 0;
        const visit = (rules, inHover) => { for (const rule of rules) {
          if (rule instanceof CSSMediaRule) visit(rule.cssRules, inHover || /hover\s*:\s*hover/.test(rule.conditionText));
          else if (rule instanceof CSSStyleRule) { if (rule.selectorText.includes(":hover")) { if (inHover) guarded += 1; else loose += 1; } if (rule.cssRules?.length) visit(rule.cssRules, inHover); }
          else if (rule.cssRules) visit(rule.cssRules, inHover);
        } };
        for (const sheet of document.styleSheets) { try { visit(sheet.cssRules, false); } catch { /* tệp CSS khác nguồn */ } }
        return { loose, guarded };
      });
      expect(hovers.loose === 0, `Còn ${hovers.loose} luật :hover áp dụng cả trên màn cảm ứng`);
      expect(hovers.guarded > 20, `Chỉ thấy ${hovers.guarded} luật :hover trong @media (hover: hover): bộ lọc PostCSS có chạy không?`);

      await session.go("/home");
      await page.waitForSelector(".home-best-section .swiper-slide-active", { timeout: 12_000 });
      const strip = await page.evaluate(() => { const box = document.querySelector(".home-best-section .swiper-slide-active").getBoundingClientRect(); return [Math.round(box.left), Math.round(innerWidth - box.right)]; });
      expect(strip[0] === 16 && strip[1] > 150, `Khối "Sản phẩm bán chạy" sai bố cục (${strip.join(", ")})`);

      await flows.addFirstInStock(session, 2);
      await session.go("/cart");
      await page.waitForSelector(".order-sticky-bar", { timeout: 8000 });
      await session.scrollTo(99_999);
      await page.waitForTimeout(700);
      const cart = await page.evaluate(() => { const bar = document.querySelector(".order-sticky-bar").getBoundingClientRect(); return { left: Math.round(bar.left), right: Math.round(bar.right), gap: Math.round(document.querySelector(".tab-bar").getBoundingClientRect().top - bar.bottom), width: innerWidth }; });
      expect(cart.left === 0 && cart.right === cart.width, `Thanh "Đặt hàng" không tràn hai mép (${cart.left}–${cart.right} / ${cart.width}px)`);
      expect(Math.abs(cart.gap) <= 2, `Cuối trang giỏ: thanh "Đặt hàng" cách thanh tab ${cart.gap}px`);

      await flows.openCheckout(session);
      await flows.pick(page, 'input[name="fulfillment_method"][value="DELIVERY"]');
      await page.waitForSelector("button#order-province_code", { timeout: 8000 });
      await page.click("button#order-province_code");
      await page.waitForSelector(".location-sheet__list button", { timeout: 8000 });
      await page.waitForTimeout(500);
      const overSheet = await topmost(206, 26);
      expect(!overSheet.inTopbar, `Tấm chọn tỉnh mở mà vẫn chạm được đầu trang (phần tử trên cùng: ${overSheet.cls})`);
      expect(!/kết quả/.test(await page.locator(".location-sheet__count").innerText()), "Tấm chọn tỉnh ghi số kết quả khi khách chưa gõ gì");
      await page.locator(".location-sheet__list button").first().click();
      await page.waitForTimeout(400);
      await flows.fillRecipient(session, { method: "DELIVERY" });
      await flows.fillDelivery(session);
      await flows.review(session);
      const code = await flows.placeOrder(session);
      await flows.openOrder(session, code);
      const gap = await page.evaluate(() => { const buttons = [...document.querySelectorAll(".order-summary > .order-button")].map((button) => button.getBoundingClientRect()); return buttons.length >= 2 ? Math.round(buttons[1].top - buttons[0].bottom) : null; });
      expect(gap !== null, "Chi tiết đơn mới đặt thiếu nút \"Mua lại đơn này\" hoặc \"Hủy đơn\"");
      expect(gap >= 8, `"Mua lại đơn này" và "Hủy đơn" chỉ cách nhau ${gap}px`);
      await session.close();

      const narrow = await t.open({ width: 360, height: 716 });
      await narrow.go("/home");
      await narrow.page.waitForSelector(".home-best-section .swiper-slide-active", { timeout: 12_000 });
      const overflow = await narrow.page.evaluate(() => { const scroller = document.querySelector(".hn-page"); return scroller.scrollWidth - scroller.clientWidth; });
      expect(overflow <= 0, `Trang chủ 360px tràn ngang ${overflow}px`);
      await narrow.go("/products/dev-preview-dcpl2045");
      await narrow.page.waitForSelector(".order-detail-purchase", { timeout: 12_000 });
      // Tab "Liên quan" chỉ có sau khi danh sách liên quan tải xong.
      await narrow.page.waitForFunction(() => document.querySelectorAll(".detail-tabs > button").length === 4, null, { timeout: 10_000 });
      const detail = await narrow.page.evaluate(() => {
        const tabs = [...document.querySelectorAll(".detail-tabs > button")].map((tab) => Math.round(tab.getBoundingClientRect().right));
        // Nút thanh mua có hai dòng (chữ và tiền): mỗi dòng không được gãy.
        const add = [...document.querySelectorAll(".order-sticky-buy__label > b:first-child, .order-sticky-buy__add > small, .order-detail-purchase__now")].map((part) => { const range = document.createRange(); range.selectNodeContents(part); return new Set([...range.getClientRects()].filter((box) => box.width > 1).map((box) => Math.round(box.bottom / 6))).size; });
        return { tabs, add, width: innerWidth };
      });
      expect(detail.tabs.length === 4 && Math.max(...detail.tabs) <= detail.width, `360px: hàng tab chi tiết tràn (${detail.tabs.join(", ")} / ${detail.width}px)`);
      expect(Math.max(...detail.add) === 1, `360px: chữ trên nút mua gãy dòng (${detail.add.join(", ")} dòng)`);
      await narrow.close();
      return `Lớp phủ che đầu trang (tấm lọc, tấm chọn tỉnh); ${hovers.guarded} luật :hover đều trong @media (hover: hover); khối bán chạy ${strip[0]}–${strip[1]}px; thanh "Đặt hàng" tràn mép, sát đáy màn (${cart.gap}px); hai nút cuối đơn cách ${gap}px; 360px không tràn, 4 tab chi tiết vừa màn`;
    },
  },
  {
    id: "TC_UI_029", layer: L, kind: "Positive", env: "mock", name: "Máy tính bảng: dọc 800 × 1228, ngang 1280 × 748, máy bảng nhỏ 600 × 912",
    pre: "Bật đặt hàng. Ba khung máy tính bảng.", steps: "1. Mỗi khung: mở trang chủ, đo thanh tab, nút tìm, thẻ đầu của băng \"Sản phẩm bán chạy\", tràn ngang<br>2. 600px: đo tên các ô \"Hôm nay bạn làm gì?\"<br>3. Ngang: mở tấm lọc, tìm \"may\", thêm hàng rồi cuộn giỏ để đo thẻ tóm tắt dính<br>4. Dọc: đo dòng mã giảm giá trong cột tóm tắt của giỏ, mở tấm chọn mã và chạm vé đầu tiên",
    expected: "Ở cả ba khung vẫn là khung di động (thanh tab rộng hết màn, bám đáy); nút tìm ở đầu trang bấm được, thẻ đầu của băng cuộn thẳng lề nội dung; không tràn ngang; tên danh mục không bị cắt; tấm lọc không rộng quá 640px; kết quả tìm kiếm chia cột; thẻ tóm tắt dính nằm dưới đầu trang; dòng mã giảm giá nằm trọn trong cột; tấm chọn mã nằm trên mọi thứ khác.",
    run: async (t) => {
      const notes = [];
      for (const [width, height] of [[800, 1228], [1280, 748], [600, 912]]) {
        const session = await t.open({ width, height });
        const { page } = session;
        await session.go("/home");
        await page.waitForSelector(".home-best-section .swiper-slide-active", { timeout: 12_000 });
        await page.waitForTimeout(500);
        const home = await page.evaluate(() => {
          const rect = (selector) => { const node = document.querySelector(selector); if (!node || getComputedStyle(node).display === "none") return null; const box = node.getBoundingClientRect(); return [Math.round(box.left), Math.round(box.right)]; };
          const scroller = document.querySelector(".hn-page");
          const gutter = Math.round(parseFloat(getComputedStyle(document.querySelector(".hn-content")).paddingLeft));
          const cut = [...document.querySelectorAll(".home-job > span")].filter((node) => node.scrollWidth > node.clientWidth + 1).map((node) => node.textContent.trim());
          return { gutter, tab: rect(".tab-bar"), search: rect(".app-bar__button"), firstCard: rect(".home-best-section .swiper-slide-active"), overflow: scroller.scrollWidth - scroller.clientWidth, cut };
        });
        expect(home.tab?.[0] === 0 && home.tab[1] === width, `${width}px: thanh tab không rộng hết màn (${JSON.stringify(home.tab)})`);
        expect(home.search && home.search[0] >= 0 && home.search[1] - home.search[0] >= 44, `${width}px: nút tìm ở đầu trang ${JSON.stringify(home.search)}`);
        expect(home.firstCard && Math.abs(home.firstCard[0] - home.gutter) <= 1, `${width}px: thẻ đầu "Sản phẩm bán chạy" lệch lề nội dung (${home.firstCard?.join("–")}, lề ${home.gutter})`);
        expect(home.overflow <= 0, `${width}px: trang chủ tràn ngang ${home.overflow}px`);
        expect(home.cut.length === 0, `${width}px: tên danh mục bị cắt: ${home.cut.join(", ")}`);
        notes.push(`${width}px lề ${home.gutter}`);

        if (width === 1280) {
          await session.go("/products");
          await page.locator(".filter-button").first().click();
          await page.waitForSelector(".filter-sheet .hn-sheet__panel", { timeout: 8000 });
          await page.waitForTimeout(600);
          const sheet = await page.evaluate(() => { const box = document.querySelector(".filter-sheet .hn-sheet__panel").getBoundingClientRect(); return [Math.round(box.left), Math.round(box.right)]; });
          expect(sheet[1] - sheet[0] <= 640 && Math.abs(sheet[0] + sheet[1] - 1280) <= 2, `Tấm lọc cầm ngang ${sheet[0]}–${sheet[1]}px: phải ≤ 640px và canh giữa`);
          await page.keyboard.press("Escape");
          // Đóng tấm là lùi một bước lịch sử (nút Back của Android): chờ lùi xong rồi mới mở trang khác.
          await page.waitForSelector(".filter-sheet", { state: "detached", timeout: 4000 });
          await page.waitForTimeout(300);
          await session.go("/search?q=may", 1300);
          const columns = await page.evaluate(() => new Set([...document.querySelectorAll(".result-row")].map((node) => Math.round(node.getBoundingClientRect().left))).size);
          expect(columns >= 2, `Kết quả tìm kiếm cầm ngang chỉ có ${columns} cột`);
          await flows.addFirstInStock(session, 3);
          await session.go("/cart", 1300);
          await session.scrollTo(500);
          await page.waitForTimeout(500);
          // Hết cột thì khung tóm tắt dừng ở đáy cột và trôi theo trang; còn lại phải dính dưới đầu trang.
          // Màn thấp (cầm ngang) thì khung cao hơn chỗ trống nên cuộn cùng trang, không dính.
          const sticky = await page.evaluate(() => { const card = document.querySelector(".order-summary"), box = card.getBoundingClientRect(); return [Math.round(box.top), Math.round(document.querySelector(".app-bar").getBoundingClientRect().bottom), parseFloat(getComputedStyle(card).top), Math.abs(box.bottom - document.querySelector(".order-layout").getBoundingClientRect().bottom) <= 1, getComputedStyle(card).position === "sticky"]; });
          expect(!sticky[4] || (sticky[2] >= sticky[1] && (sticky[0] >= sticky[1] || sticky[3])), `Thẻ tóm tắt dính ở y=${sticky[0]} (top ${sticky[2]}px), chui dưới đầu trang (đáy ${sticky[1]})`);
          notes.push(`tấm lọc ${sheet[1] - sheet[0]}px, tìm kiếm ${columns} cột, thẻ tóm tắt ${sticky[4] ? `dính y=${sticky[0]}` : "cuộn cùng trang"}`);
        }
        if (width === 800) {
          await flows.addFirstInStock(session, 1);
          await session.go("/cart", 1300);
          const chips = await page.evaluate(() => { const column = document.querySelector(".order-summary").getBoundingClientRect(); return [...document.querySelectorAll(".order-summary .voucher-row")].filter((node) => node.getBoundingClientRect().right > column.right + 1).length; });
          expect(chips === 0, `${chips} dòng mã giảm giá tràn khỏi cột tóm tắt`);
          await page.locator(".voucher-row").click();
          await page.waitForSelector('.voucher-sheet__list[aria-busy="false"]', { timeout: 8000 });
          await page.waitForTimeout(500);
          const covered = await page.evaluate(() => [...document.querySelectorAll(".voucher-sheet :is(button, input)")].filter((node) => { const box = node.getBoundingClientRect(); const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2); return !top?.closest(".voucher-sheet"); }).length);
          expect(covered === 0, `${covered} nút trong tấm chọn mã bị khối khác đè`);
        }
        await session.close();
      }
      return `Khung di động ở cả ba cỡ; ${notes.join("; ")}.`;
    },
  },
  {
    id: "TC_UI_030", layer: L, kind: "Positive", env: "mock", name: "Bố cục máy tính bảng: chi tiết, So sánh, chọn nhiều sản phẩm, đơn hàng, ảnh lớn",
    pre: "Bật đặt hàng. Khung 712, 800, 920 và 1280px.", steps: "1. Mỗi khung: mở chi tiết, So sánh (2 model), Yêu cầu nhiều sản phẩm; đo cột và tràn ngang<br>2. 800px: mở ảnh lớn, đo bề rộng hộp<br>3. 800px: đặt một đơn, đo tiến trình đơn",
    expected: "Chi tiết: ảnh và giá nằm cạnh nhau, nút mua thấy ngay màn đầu; So sánh: mỗi model một cột, hai model chung nhóm thông số nằm cùng một hàng; danh sách chọn sản phẩm chia hai cột, nút tiếp tục nằm trên thanh tab và ghi đúng số đã chọn; ảnh lớn phủ kín màn; tiến trình đơn nằm ngang; không màn nào tràn ngang.",
    run: async (t) => {
      for (const [width, height] of [[712, 1000], [800, 1228], [920, 700], [1280, 748]]) {
        const session = await t.open({ width, height });
        const { page } = session;
        const noOverflow = async (label) => {
          const extra = await page.evaluate(() => { const scroller = document.querySelector(".hn-page"); return scroller.scrollWidth - scroller.clientWidth; });
          expect(extra <= 0, `${width}px, ${label}: tràn ngang ${extra}px`);
        };
        await session.go("/products/dev-preview-dcpl2045", 1300);
        const detail = await page.evaluate(() => { const box = (selector) => { const rect = document.querySelector(selector).getBoundingClientRect(); return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }; }; return { gallery: box(".pd-stage"), summary: box(".detail-template__summary") }; });
        expect(detail.summary.left >= detail.gallery.right && detail.summary.top < detail.gallery.bottom, `${width}px: ảnh và thông tin giá không nằm cạnh nhau`);
        const buy = await page.locator(".order-sticky-buy__add").boundingBox();
        expect(buy && buy.y + buy.height <= height, `${width}px: nút Thêm vào giỏ nằm dưới màn đầu (đáy ${Math.round(buy ? buy.y + buy.height : -1)})`);
        await noOverflow("chi tiết");
        if (width === 800) {
          await page.locator(".pd-zoom").first().click();
          await page.waitForTimeout(500);
          const dialog = await page.locator(".product-gallery-modal .viewer").boundingBox();
          expect(dialog && dialog.width === width && Math.abs(dialog.height - height) <= 1 && dialog.y === 0, `Ảnh lớn không phủ kín màn ${JSON.stringify(dialog)}`);
        }

        await session.go("/compare", 1200);
        await page.locator(".versus-start .pick-row").first().click();
        await page.locator(".versus__add").click();
        await page.waitForTimeout(500);
        await page.locator(".hn-sheet .pick-row").first().click();
        await page.waitForSelector(".versus__row", { timeout: 8000 });
        const compare = await page.evaluate(() => {
          const lefts = (selector) => [...document.querySelectorAll(selector)].map((node) => Math.round(node.getBoundingClientRect().left));
          return { cards: new Set(lefts(".versus__cards > .product-card")).size, groups: document.querySelectorAll(".versus__group").length, power: [...document.querySelectorAll(".versus__row")].filter((row) => row.querySelector("dt").textContent.trim() === "Nguồn điện").map((row) => [...row.querySelectorAll("dd")].map((value) => value.lastChild.textContent.trim())) };
        });
        expect(compare.cards === 2, `${width}px: So sánh có ${compare.cards} cột model`);
        expect(compare.groups === 1 && compare.power.length === 1 && compare.power[0].length === 2 && !compare.power[0].includes("Chưa có"), `Thông số "Nguồn điện" không đối chiếu trên một hàng: ${JSON.stringify(compare.power)}`);
        await noOverflow("So sánh");

        await session.go("/selection", 1200);
        await page.locator(".pick-list .pick-row").first().click();
        await session.scrollTo(400);
        await page.waitForTimeout(400);
        const picking = await page.evaluate(() => { const bar = document.querySelector(".action-bar"); return { columns: new Set([...document.querySelectorAll(".pick-list .pick-row")].map((row) => Math.round(row.getBoundingClientRect().left))).size, gap: Math.round(document.querySelector(".tab-bar").getBoundingClientRect().top - bar.getBoundingClientRect().bottom), label: bar.textContent.trim() }; });
        expect(picking.columns === 2 && Math.abs(picking.gap) <= 2 && /với 1 sản phẩm/.test(picking.label), `${width}px: danh sách chọn sản phẩm ${JSON.stringify(picking)}`);
        await noOverflow("chọn nhiều sản phẩm");

        if (width === 800) {
          await flows.addFirstInStock(session, 1);
          await flows.openCheckout(session);
          await flows.fillRecipient(session, {});
          await flows.review(session);
          await flows.placeOrder(session);
          await page.getByRole("button", { name: "Xem lại đơn hàng" }).click();
          await page.waitForSelector(".order-timeline li", { timeout: 8000 });
          const rows = await page.evaluate(() => new Set([...document.querySelectorAll(".order-timeline__dot")].map((node) => Math.round(node.getBoundingClientRect().top))).size);
          expect(rows === 1, `Tiến trình đơn không nằm ngang (${rows} hàng)`);
          await noOverflow("đơn hàng");
        }
        await session.close();
      }
      return "Chi tiết hai cột, So sánh theo cột, danh sách chọn hai cột ở 712/800/920/1280px; ảnh lớn và tiến trình đơn đúng ở 800px.";
    },
  },
  {
    id: "TC_UI_031", layer: L, kind: "Positive", env: "mock", name: "iPhone và iPad: ô nhập không làm iOS tự phóng to, giỏ hàng máy tính bảng không đè nhau",
    pre: "Bật đặt hàng. iPhone SE 375×647, iPhone 16 393×759, iPad 820×1136, iPad ngang 1180×776, Tab S9 ngang 1280×748. Chạy bằng Chromium với kích thước và User-Agent iOS, không phải WebKit thật.", steps: "1. Mở Tìm kiếm, Chi tiết, Yêu cầu tư vấn, Thanh toán, Đơn hàng: đo cỡ chữ mọi ô nhập và tràn ngang<br>2. Máy tính bảng: mở giỏ, cuộn cuối trang, đo dải gợi ý và khung tóm tắt; đo nút đặt hàng ở đầu trang",
    expected: "Mọi ô nhập từ 16px trở lên; không tràn ngang; dải gợi ý và khung tóm tắt không giao nhau; nút đặt hàng nằm trọn trong màn ngay khi mở giỏ.",
    run: async (t) => {
      const ios = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
      let fields = 0;
      await eachScreen([[375, 647], [393, 759], [820, 1136], [1180, 776], [1280, 748]], async ([width, height]) => {
        const session = await t.open({ width, height, ...(width === 1280 ? {} : { userAgent: ios }) });
        const { page } = session;
        const check = async (label) => {
          const found = await page.evaluate(() => {
            const inputs = [...document.querySelectorAll("input:not([type=checkbox]):not([type=radio]):not([type=hidden]), select, textarea")].filter((node) => node.offsetWidth);
            const scroller = document.querySelector(".hn-page");
            return { count: inputs.length, small: inputs.filter((node) => parseFloat(getComputedStyle(node).fontSize) < 16).map((node) => node.name || node.placeholder || node.className), extra: scroller.scrollWidth - scroller.clientWidth };
          });
          fields += found.count;
          expect(!found.small.length, `${width}px, ${label}: ô nhập dưới 16px: ${found.small.join(", ")}`);
          expect(found.extra <= 0, `${width}px, ${label}: tràn ngang ${found.extra}px`);
        };
        await session.go("/search?q=may", 1200); await check("tìm kiếm");
        await session.go("/products/dev-preview-dcpl2045", 1200); await check("chi tiết");
        await session.go("/quote", 1200); await check("yêu cầu tư vấn");
        await session.go("/orders", 1200); await check("đơn hàng");
        await flows.addFirstInStock(session, 2);
        await session.go("/cart", 1300); await check("giỏ hàng");
        if (width > 700) {
          const box = (selector) => page.locator(selector).first().boundingBox();
          const next = await box(".order-summary > .order-button");
          expect(next && next.y + next.height <= height, `${width}px: nút đặt hàng nằm dưới màn đầu`);
          await session.scrollTo(99999); await page.waitForTimeout(500);
          const strip = await box(".cart-suggest"), summary = await box(".order-summary");
          expect(strip && summary && (strip.x + strip.width <= summary.x || strip.y >= summary.y + summary.height), `${width}px: dải gợi ý chạy vào khung tóm tắt`);
        }
        await flows.openCheckout(session); await check("thanh toán");
        await session.close();
      });
      return `${fields} lượt ô nhập đều từ 16px; giỏ hàng máy tính bảng không đè nhau ở 820, 1180 và 1280px.`;
    },
  },
  {
    id: "TC_UI_032", layer: L, kind: "Positive", env: "mock", name: "Logo Hoa Nam hiện trên mọi màn",
    pre: "Bật đặt hàng, giỏ có hàng. Khung 360 × 716 và 800 × 1228.", steps: "1. Mở lần lượt mọi màn chính<br>2. Đo logo ở đầu trang",
    expected: "Mỗi màn có đúng một logo ở đầu trang, nhìn thấy trọn, không bị che.",
    run: async (t) => {
      const routes = ["/home", "/categories", "/products", DETAIL, "/search?q=may", "/cart", "/checkout", "/orders", "/compare", "/saved", "/quote", "/selection", "/contact"];
      await eachScreen([[360, 716], [800, 1228]], async ([width, height]) => {
        const session = await t.open({ width, height });
        await flows.addFirstInStock(session);
        for (const route of routes) {
          await session.go(route, 700);
          const logo = await session.page.evaluate(() => [...document.querySelectorAll(".app-bar__row .hn-wordmark__lockup")].map((node) => {
            const box = node.getBoundingClientRect();
            const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
            return { width: Math.round(box.width), top: Math.round(box.top), seen: Boolean(hit && hit.closest(".app-bar__row")) };
          }));
          expect(logo.length === 1 && logo[0].width >= 80 && logo[0].top >= 0 && logo[0].seen, `${width}px ${route}: logo ${JSON.stringify(logo)}`);
        }
        await session.close();
      });
      return `${routes.length} màn × 2 cỡ máy đều có logo`;
    },
  },
  {
    id: "TC_UI_033", layer: L, kind: "Edge", env: "mock", name: "Cỡ chữ của máy từ rất nhỏ tới rất lớn không làm vỡ trang chủ, danh sách, chi tiết",
    pre: "Cỡ chữ hệ thống 0,8 · 1 · 1,15 · 1,3 · 1,5 phóng đúng như Android WebView (chữ to lên, khung px và em giữ nguyên). Khung 320, 384, 800px.", steps: "1. Đặt cỡ chữ<br>2. Mở từng màn<br>3. Đo tràn ngang, chữ tràn nút, giá đè nút \"+\"",
    expected: "Không tràn ngang, chữ nằm trọn trong nút, giá không đè nút.",
    run: async (t) => {
      let checks = 0;
      await Promise.all([[320, 568], [384, 785], [800, 1180]].map(async ([width, height]) => {
        for (const scale of [0.8, 1, 1.15, 1.3, 1.5]) {
          const session = await t.open({ width, height, reducedMotion: "reduce", ...(scale === 1 ? {} : { initScript: `(${textZoom})(${scale})` }) });
          for (const route of ["/home", "/products", DETAIL, "/products/dev-preview-dcmy125"]) {
            await session.go(route, 700);
            await session.page.waitForSelector(".product-card", { timeout: 12_000 });
            const bad = await session.page.evaluate(() => {
              const problems = [], page = document.querySelector(".hn-page");
              if (page.scrollWidth > page.clientWidth + 1) problems.push(`tràn ngang ${page.scrollWidth - page.clientWidth}px`);
              const text = (node) => { const range = document.createRange(); range.selectNodeContents(node); return range.getBoundingClientRect(); };
              for (const button of document.querySelectorAll(".hero-slide__cta > span, .offer-ticket__stub, .offer-ticket button > span, .order-sticky-buy__add, .detail-template__request, .order-detail-purchase__now, .order-add-button--preorder, .home-job")) {
                const box = button.getBoundingClientRect(), inner = text(button);
                if (box.width && (inner.left < box.left - 1 || inner.right > box.right + 1 || inner.bottom > box.bottom + 2)) problems.push(`chữ tràn ${button.className.split(" ")[0] || button.parentElement.className || button.parentElement.tagName}`);
              }
              for (const card of document.querySelectorAll(".product-card")) {
                const add = card.querySelector(".order-add-button")?.getBoundingClientRect();
                for (const node of card.querySelectorAll(".order-preview-price s, .order-preview-price__unit")) {
                  const box = text(node);
                  if (add && box.width && box.right > add.left + 1 && box.bottom > add.top && add.bottom > box.top) problems.push("giá đè nút +");
                }
              }
              return [...new Set(problems)];
            });
            checks += 1;
            expect(!bad.length, `${width}px ${route} cỡ chữ ×${scale}: ${bad.join(", ")}`);
          }
          await session.close();
        }
      }));
      return `${checks} lượt đo không vỡ`;
    },
  },
  {
    id: "TC_UI_034", layer: L, kind: "Edge", env: "mock", name: "Không nút hay chữ nào nằm dưới viên nút ⋯ ✕ của Zalo, ở mọi màn và mọi hộp thoại",
    pre: "Giả lập Zalo (data-host=zalo) ở 320, 390, 820px. Vùng viên nút: 106px mép phải, cao 44px với mọi thứ đứng yên (đầu trang, hàng mục, hộp thoại); nội dung đang cuộn qua thì tới mép đầu trang 40px (đo trên máy thật: viên nút rộng 87px, từ 3 tới 36px).", steps: "1. Mở từng màn, đầu trang và sau khi cuộn<br>2. Mở menu, bộ lọc, ảnh lớn, chọn model, quyền riêng tư, xóa lịch sử, mã giảm giá, hủy đơn<br>3. Dò mọi nút và chữ trong vùng viên nút",
    expected: "Vùng viên nút trống (trừ nền mờ sau hộp thoại); nút đóng của app không nằm sát nút đóng của Zalo.",
    run: async (t) => {
      let checks = 0;
      await eachScreen([[320, 568], [390, 760], [820, 1180]], async ([width, height]) => {
        const session = await t.open({ width, height, reducedMotion: "reduce" });
        const { page } = session;
        const check = async (label) => {
          const bad = await page.evaluate(() => {
            document.documentElement.dataset.host = "zalo";
            const left = innerWidth - 106, found = new Set();
            const scroller = document.querySelector(".hn-page");
            const isPinned = (node) => { for (let at = node; at && at !== scroller; at = at.parentElement) if (/fixed|sticky/.test(getComputedStyle(at).position)) return true; return !scroller?.contains(node); };
            for (const node of document.querySelectorAll("button, a, input, h1, h2, h3, p, span, strong, img, svg")) {
              if (/backdrop/.test(node.getAttribute("class") ?? "")) continue;
              const control = node.matches("button, a, input");
              if (!control && !node.matches("img, svg") && ![...node.childNodes].some((child) => child.nodeType === 3 && child.data.trim())) continue;
              const box = node.getBoundingClientRect();
              if (box.top >= 44 || box.right <= left) continue;
              const bottom = isPinned(node) ? 44 : 40;
              if (box.width < 3 || box.height < 3) continue;
              const x = (Math.max(box.left, left) + Math.min(box.right, innerWidth)) / 2, y = (Math.max(box.top, 0) + Math.min(box.bottom, bottom)) / 2;
              if (Math.min(box.right, innerWidth) - Math.max(box.left, left) < 3 || Math.min(box.bottom, bottom) - Math.max(box.top, 0) < 3) continue;
              const top = document.elementFromPoint(x, y);
              if (top && (node === top || node.contains(top))) found.add(`${node.tagName} "${(node.getAttribute("aria-label") || node.textContent).trim().slice(0, 30)}"`);
            }
            return [...found];
          });
          checks += 1;
          expect(!bad.length, `${width}px ${label}: nằm dưới viên nút Zalo: ${bad.join(", ")}`);
        };
        for (const route of [...SCREENS, `${DETAIL}/gallery`, "/compare", "/requests", "/recent", "/selection"]) {
          await session.go(route, 600);
          await check(route);
          await page.evaluate(() => { document.querySelector(".hn-page").scrollTop = 600; });
          await page.waitForTimeout(150);
          await check(`${route} (đã cuộn)`);
        }
        const open = async (route, label, target) => {
          await session.go(route, 600);
          await target().click();
          await page.waitForTimeout(500);
          await check(label);
        };
        await open("/categories", "menu", () => page.locator('button[aria-label="Mở menu"]'));
        await open("/products", "bộ lọc", () => page.locator(".filter-button").first());
        await open(DETAIL, "ảnh lớn", () => page.locator(".pd-zoom"));
        await open("/compare", "chọn model", () => page.getByRole("button", { name: /Thêm|Chọn/ }).first());
        await open("/recent", "xóa lịch sử", () => page.getByRole("button", { name: /Xóa/ }).first());
        await open("/quote?source=contact", "quyền riêng tư", () => page.getByRole("button", { name: /dữ liệu|thông tin/i }).first());
        await flows.addFirstInStock(session);
        await open("/cart", "mã giảm giá", () => page.locator(".voucher-row").first());
        const code = await flows.orderPickup(session);
        await flows.openOrder(session, code);
        await page.getByRole("button", { name: "Hủy đơn" }).click();
        await page.waitForTimeout(500);
        await check("hủy đơn");
        await session.close();
      });
      return `${checks} lượt đo, vùng viên nút luôn trống`;
    },
  },
  {
    id: "TC_UI_035", layer: L, kind: "Positive", env: "dist", name: "Bản đóng gói chạy trong khung trang của Zalo vẫn hiện đủ ảnh máy ở mọi màn",
    pre: "Bản build; trang ở /zapps/<app>/, tệp ở địa chỉ khác như h5.zadn.vn của Zalo; khung trang của Zalo thay index.html.", steps: "1. Mở trang chủ, danh mục, danh sách, chi tiết, hỗ trợ<br>2. Kiểm mọi ảnh và mọi tệp trả về",
    expected: "Mọi ảnh hiện, không tệp nào 404, trang khai báo tiếng Việt.",
    run: async (t) => {
      const session = await t.open({ reducedMotion: "reduce" });
      const { page } = session;
      const missing = [];
      page.on("response", (response) => { if (response.status() >= 400) missing.push(response.url()); });
      let images = 0;
      for (const route of ["/home", "/categories", "/products", DETAIL, "/contact"]) {
        await session.go(route, 900);
        await page.waitForSelector("img", { timeout: 12_000 });
        const state = await page.evaluate(async () => {
          const list = [...document.images];
          list.forEach((image) => { image.loading = "eager"; });
          await Promise.all(list.map((image) => (image.complete ? null : new Promise((done) => { image.onload = image.onerror = done; }))));
          return { lang: document.documentElement.lang, total: list.length, broken: list.filter((image) => !image.naturalWidth).map((image) => image.src), fallback: document.querySelectorAll(".public-image--fallback").length };
        });
        expect(state.total > 0 && !state.broken.length && !state.fallback, `${route}: ảnh không tải được: ${JSON.stringify(state)}`);
        expect(state.lang === "vi", `${route}: lang=${state.lang}`);
        images += state.total;
      }
      expect(!missing.length, `Tệp 404: ${missing.slice(0, 5).join(", ")}`);
      await session.close();
      return `${images} ảnh hiện đủ, không tệp nào 404`;
    },
  },
  {
    id: "TC_UI_036", layer: L, kind: "Edge", env: "mock", name: "Cỡ chữ hệ thống 115% (Android phóng chữ trong Zalo): đầu trang thẳng hàng viên nút Zalo, không chữ nào bị cắt",
    pre: "Màn 384×785 như ảnh máy thật; mọi cỡ chữ nhân 1,15 còn khung giữ nguyên.", steps: "1. Mở các màn chính<br>2. Đo tâm logo và nút so với tâm viên nút \"⋯ ✕\" (20px)<br>3. Dò chữ bị cắt, biểu tượng lệch tâm, hàng lọc xuống dòng",
    expected: "Logo và nút lệch viên nút không quá 2px; không cắt chữ; biểu tượng đúng tâm; hàng lọc và nhãn thanh tab một dòng.",
    run: async (t) => {
      const session = await t.open({
        width: 384, height: 785, reducedMotion: "reduce",
        initScript: `(${textZoom})(1.15); document.addEventListener("DOMContentLoaded", () => { document.documentElement.dataset.previewFrame = "zmp"; });`,
      });
      const { page } = session;
      const issues = [];
      for (const route of ["/home", "/categories", "/products", "/search", DETAIL, "/contact", "/help", "/cart", "/orders", "/requests"]) {
        await session.go(route, 500);
        issues.push(...await page.evaluate((route) => {
          const found = [];
          const middle = (element) => { const box = element.getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; };
          document.querySelectorAll(".app-bar__row .brand-logo, .app-bar__row .app-bar__button").forEach((element) => { const { y } = middle(element); if (Math.abs(y - 20) > 2) found.push(`${route}: đầu trang lệch viên nút Zalo ${(y - 20).toFixed(1)}px`); });
          document.querySelectorAll(".hn-page button:not(.app-bar__button)").forEach((button) => {
            const box = button.getBoundingClientRect(); const icon = button.querySelector(":scope > svg");
            if (!box.width || !icon || button.querySelector("span, b") || (button.textContent.trim() && getComputedStyle(button).fontSize !== "0px")) return;
            const a = middle(button), b = middle(icon);
            if (Math.abs(a.x - b.x) > 1 || Math.abs(a.y - b.y) > 1) found.push(`${route}: biểu tượng lệch tâm ${button.className} ${(b.x - a.x).toFixed(1)},${(b.y - a.y).toFixed(1)}`);
          });
          document.querySelectorAll(".hn-page :is(h1, h2, strong, b, small, p, span)").forEach((element) => {
            const style = getComputedStyle(element); if (!element.offsetWidth || element.closest(".sr-only") || element.offsetWidth < 4) return;
            const own = [...element.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim());
            if (own && style.overflow === "hidden" && (element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 4)) found.push(`${route}: chữ bị cắt "${element.textContent.trim().slice(0, 40)}"`);
          });
          const rows = (selector) => new Set([...document.querySelectorAll(selector)].map((element) => Math.round(element.getBoundingClientRect().top))).size;
          if (rows(".catalogue-tools .availability-filter__options > button") > 1) found.push(`${route}: hàng lọc xuống dòng`);
          if (rows(".tab-bar__item > svg") > 1) found.push(`${route}: thanh tab lệch hàng`);
          return found;
        }, route));
      }
      expect(!issues.length, [...new Set(issues)].slice(0, 8).join("; "));
      await session.close();
      return "10 màn ở cỡ chữ 115%: đầu trang thẳng hàng, không cắt chữ, biểu tượng đúng tâm";
    },
  },
  {
    id: "TC_UI_037", layer: L, kind: "Positive", env: "mock", name: "Giỏ thu nhỏ, đầu trang đổi màu theo nền và nút quét mã",
    pre: "Bật đặt hàng. Khung 384 × 785.", steps: "1. Giỏ trống: mở trang chủ<br>2. Thêm 2 sản phẩm, mở trang chủ, danh mục, danh sách, giỏ<br>3. Cuộn trang chủ qua khỏi ảnh lớn<br>4. Bấm giỏ thu nhỏ<br>5. Mở ngoài Zalo và trong Zalo: tìm nút quét mã",
    expected: "Giỏ trống thì không có thanh; có hàng thì thanh nằm trọn trên các mục của thanh tab, số chiếc đúng, bấm vào mở giỏ (màn giỏ không hiện thanh). Đầu trang tối trên ảnh lớn, sáng khi cuộn qua. Nút quét mã chỉ có khi mở trong Zalo.",
    run: async (t) => {
      const session = await t.open({ width: 384, height: 785, initScript: "if (location.hash === '#zalo' || sessionStorage.qaZalo) { sessionStorage.qaZalo = '1'; window.ZJSBridge = { callCustomAction() {} }; }" });
      const { page } = session;
      const tone = () => page.evaluate(() => document.querySelector(".hn-shell").dataset.tone);
      await session.go("/home", 900);
      expect(await page.locator(".mini-cart").count() === 0, "Giỏ trống mà vẫn hiện giỏ thu nhỏ");
      expect(await page.locator(".home-finder__scan").count() === 0, "Nút quét mã hiện khi mở ngoài Zalo (bấm sẽ không chạy)");
      expect(await tone() === "dark", "Đầu trang không tối trên ảnh lớn");
      await session.scrollTo(1200); await page.waitForTimeout(400);
      expect(await tone() === "light", "Cuộn qua ảnh lớn mà đầu trang vẫn tối");
      await flows.addFirstInStock(session, 2);
      for (const route of ["/home", "/categories", "/products"]) {
        await session.go(route, 700);
        await page.waitForSelector(".mini-cart", { timeout: 8000 });
        await page.waitForTimeout(500);
        const box = await page.evaluate(() => { const bar = document.querySelector(".mini-cart").getBoundingClientRect(); const tabs = document.querySelector(".tab-bar__items").getBoundingClientRect().top; return { left: bar.left, right: innerWidth - bar.right, bottom: bar.bottom, tabs, height: bar.height }; });
        expect(box.left >= 0 && box.right >= 0 && box.bottom <= box.tabs && box.height <= 72, `${route}: giỏ thu nhỏ sai chỗ ${JSON.stringify(box)}`);
      }
      expect(/^2 chiếc/.test(await page.locator(".mini-cart small").innerText()), "Số lượng trên giỏ thu nhỏ sai");
      await page.locator(".mini-cart").click();
      await page.waitForSelector(".cart-lines", { timeout: 8000 });
      await page.waitForTimeout(1200);
      expect(await page.locator(".mini-cart").count() === 0, "Màn giỏ hàng vẫn hiện giỏ thu nhỏ");
      await page.evaluate(() => { sessionStorage.qaZalo = "1"; });
      await session.go("/home", 900);
      expect(await page.locator(".home-finder__scan").count() === 1, "Mở trong Zalo mà không có nút quét mã");
      return "giỏ trống không có thanh; 3 màn thanh nằm trên thanh tab, mở đúng giỏ; đầu trang tối → sáng khi cuộn; nút quét mã chỉ có trong Zalo";
    },
  },
  {
    id: "TC_UI_038", layer: L, kind: "Positive", env: "mock", name: "Đặt hàng gọn trong một màn",
    pre: "Bật đặt hàng, giỏ có 1 sản phẩm, chưa lưu người nhận.", steps: "1. Mở giỏ, tăng số lượng lên 2, bấm nút chính<br>2. Điền người nhận, lưu<br>3. Bấm Đặt hàng khi chưa tích đồng ý<br>4. Tích đồng ý, bấm Đặt hàng<br>5. Mở /checkout",
    expected: "Dòng hàng giữ nguyên bố cục khi số lượng từ 2. Nút chính lần đầu mở tấm điền thông tin; lưu xong nút ghi Đặt hàng kèm tổng tiền; chưa đồng ý thì không gửi; đặt xong không rời màn giỏ lần nào. /checkout mở cùng màn.",
    run: async (t) => {
      const session = await t.open({ width: 384, height: 785 });
      const { page } = session;
      await flows.addFirstInStock(session);
      await session.go("/checkout", 700);
      expect(await page.locator(".cart-lines").count() === 1, "/checkout không mở màn giỏ hàng");
      await session.go("/cart", 700);
      await page.locator('.cart-lines [aria-label^="Tăng"]').first().click();
      await page.waitForFunction(() => document.querySelector(".cart-line .order-quantity input").value === "2", null, { timeout: 5000 });
      const row = await page.evaluate(() => { const box = (selector) => document.querySelector(`.cart-lines ${selector}`).getBoundingClientRect(); return { name: Math.round(box(".cart-line__copy > h3").width), copy: Math.round(box(".cart-line__copy").width), height: Math.round(box("li").height) }; });
      expect(row.name >= row.copy * 0.9 && row.height <= 220, `Số lượng 2 làm vỡ dòng hàng: ${JSON.stringify(row)}`);
      const main = page.locator(".order-sticky-bar .order-button");
      expect(/Điền thông tin nhận hàng/.test(await main.innerText()), `Nút chính ghi "${await main.innerText()}"`);
      await main.click();
      await page.waitForSelector(".order-form-sheet #order-full_name, .order-form-sheet .recipient-card", { timeout: 5000 });
      await page.waitForTimeout(500);
      await flows.fillRecipient(session, { method: "DELIVERY" });
      await flows.fillDelivery(session);
      await flows.review(session);
      const label = (await main.innerText()).replace(/\s+/g, " ");
      expect(/^Đặt hàng .*\d.*₫/.test(label), `Nút chính sau khi lưu ghi "${label}"`);
      await main.click();
      await page.waitForTimeout(600);
      expect(await page.locator(".order-success").count() === 0, "Chưa đồng ý mà đơn đã gửi");
      expect(/\/cart/.test(page.url()), "Đã rời màn giỏ khi đang đặt hàng");
      await flows.placeOrder(session);
      return `một màn, 1 tấm điền thông tin; nút chính: "${label}"; chưa đồng ý thì không gửi`;
    },
  },
  {
    id: "TC_UI_047", layer: L, kind: "Positive", env: "mock", name: "Carousel tự chạy, dừng được, trang đứng đúng chỗ",
    pre: "Bật đặt hàng, giỏ có 1 sản phẩm. Khung 384 × 785, chuyển động bật; một máy bật giảm chuyển động.", steps: "1. Cuộn tới từng carousel (banner, Sản phẩm bán chạy, Ưu đãi, Hỗ trợ, Gợi ý thêm trong giỏ), đợi sang trang<br>2. Bấm Tạm dừng, đợi lâu hơn một trang<br>3. Mở máy bật giảm chuyển động",
    expected: "Mỗi carousel tự sang trang; banner và Hỗ trợ một trang nằm giữa khung, hàng sản phẩm thấy 2–3 thẻ và thẻ đang xem sát lề trái; bấm Tạm dừng thì đứng yên; máy bật giảm chuyển động thì không tự chạy.",
    run: async (t) => {
      const state = (page, selector) => page.evaluate((target) => {
        const root = document.querySelector(target), frame = root.querySelector(".swiper").getBoundingClientRect(), rail = root.classList.contains("carousel--rail");
        const anchor = (box) => rail ? box.left - frame.left - 16 : box.left + box.width / 2 - frame.left - frame.width / 2;
        const boxes = [...root.querySelectorAll(".swiper-slide")].map((slide) => slide.getBoundingClientRect());
        return {
          page: [...root.querySelectorAll(".carousel__dots button")].findIndex((dot) => dot.classList.contains("is-active")), playing: Boolean(root.dataset.playing), width: Math.round(frame.width),
          off: Math.min(...boxes.map((box) => Math.abs(anchor(box)))), shown: boxes.reduce((sum, box) => sum + Math.max(0, Math.min(box.right, frame.right) - Math.max(box.left, frame.left + 15)) / box.width, 0),
        };
      }, selector);
      const seen = await Promise.all([["/home", ".home-stage .carousel"], ["/home", ".home-best-section .carousel"], ["/home", ".offer-rail"], ["/contact", ".support-stage"], ["/cart", ".cart-suggest .carousel"]].map(async ([route, selector]) => {
        const session = await t.open({ width: 384, height: 785, reducedMotion: "no-preference" });
        const { page } = session;
        if (route === "/cart") await flows.addFirstInStock(session);
        await session.go(route, 700);
        await page.locator(selector).evaluate((node) => node.scrollIntoView({ block: "center" }));
        await page.waitForFunction((target) => document.querySelector(`${target} .swiper-initialized`) && document.querySelector(target).dataset.playing, selector, { timeout: 8000 });
        const first = await state(page, selector);
        expect(first.width === 384, `${selector}: khung rộng ${first.width}px, không hết chiều ngang màn`);
        await page.waitForFunction(([target, before]) => [...document.querySelectorAll(`${target} .carousel__dots button`)].findIndex((dot) => dot.classList.contains("is-active")) !== before, [selector, first.page], { timeout: 9000 });
        await page.locator(`${selector} .carousel__pause`).click();
        await page.waitForTimeout(1100);
        const stopped = await state(page, selector);
        expect(stopped.off <= 1, `${selector}: trang đang xem lệch ${stopped.off.toFixed(1)}px`);
        if (/best|suggest/.test(selector)) expect(stopped.shown >= 2 && stopped.shown <= 3, `${selector}: một khung hình thấy ${stopped.shown.toFixed(1)} thẻ`);
        await page.waitForTimeout(6000);
        const later = await state(page, selector);
        expect(later.page === stopped.page && !later.playing, `${selector}: đã bấm Tạm dừng mà vẫn chạy`);
        await session.close();
        return selector;
      }));
      const calm = await t.open({ width: 384, height: 785, reducedMotion: "reduce" });
      await calm.go("/contact", 900);
      expect(await calm.page.locator(".carousel[data-playing], .carousel__pause").count() === 0, "Máy bật giảm chuyển động mà carousel vẫn tự chạy");
      await calm.close();
      return `${seen.length} carousel tự sang trang, đứng đúng chỗ, dừng được; hàng sản phẩm thấy 2–3 thẻ; giảm chuyển động: đứng yên`;
    },
  },
  {
    id: "TC_UI_048", layer: L, kind: "Positive", env: "mock", alsoEnv: ["http"], name: "Danh mục: vuốt hoặc chạm để đổi, sản phẩm hiện ngay bên dưới",
    pre: "Bật đặt hàng. Khung 384 × 785.", steps: "1. Mở Danh mục<br>2. Vuốt sân khấu sang trái<br>3. Chạm ảnh nhỏ thứ tư<br>4. Chọn \"Dụng cụ cầm tay\"<br>5. Quay lại \"Máy công cụ\"<br>6. Danh mục có nhiều sản phẩm hơn số đang hiện: bấm \"Xem cả n sản phẩm\"",
    expected: "Vuốt hay chạm đều đổi cùng một danh mục ở sân khấu, hàng ảnh nhỏ và danh sách sản phẩm; đã hiện hết thì không mời xem tất cả; danh mục có hàng đứng trước; quay lại nhóm cũ vẫn ở danh mục vừa xem; Xem tất cả mở đúng danh mục.",
    run: async (t) => {
      const session = await t.open({ width: 384, height: 785, reducedMotion: "no-preference" });
      const { page } = session;
      await session.go("/categories?domain=POWER_TOOLS", 600);
      await page.waitForSelector(".category-stage .swiper-initialized", { timeout: 8000 });
      const name = () => page.evaluate(() => document.querySelector(".category-thumbs [aria-pressed=true]")?.textContent.replace(/\s+/g, " ").trim() ?? "");
      const settled = async () => { const label = await name(); await page.waitForFunction((target) => { const picks = document.querySelector(".category-picks"); return picks?.getAttribute("aria-label")?.replace(/\s+/g, " ") === `Sản phẩm: ${target}` && picks.getAttribute("aria-busy") === "false"; }, label, { timeout: 6000 }); return label; };
      const first = await settled();
      const box = await page.locator(".category-stage .swiper").boundingBox();
      await page.mouse.move(box.x + box.width * 0.75, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2, { steps: 8 });
      await page.mouse.up();
      await page.waitForTimeout(900);
      const swiped = await settled();
      expect(swiped !== first && /\/categories/.test(page.url()), `Vuốt không đổi danh mục (${first} → ${swiped}, ${page.url()})`);
      await page.locator(".category-thumbs button").nth(3).click();
      await page.waitForTimeout(900);
      const tapped = await settled();
      expect(tapped !== swiped, `Chạm ảnh nhỏ không đổi danh mục (${tapped})`);
      expect(await page.locator(".category-picks .product-card").count() > 0, `"${tapped}" không có sản phẩm`);
      await page.locator(".segmented-tabs button", { hasText: "Dụng cụ cầm tay" }).click();
      await page.waitForTimeout(900);
      await settled();
      expect(await page.locator(".category-picks .product-card").count() > 0, "Danh mục đầu của Dụng cụ cầm tay không có sản phẩm");
      await page.locator(".segmented-tabs button", { hasText: "Máy công cụ" }).click();
      await page.waitForTimeout(900);
      expect(await settled() === tapped, `Quay lại Máy công cụ không còn ở "${tapped}"`);
      expect(await page.locator(".category-picks__all").count() === 0, `"${tapped}" đã hiện hết sản phẩm mà vẫn mời xem tất cả`);
      await session.close();
      const full = await t.open({ env: "http", fakeApi: true, width: 384, height: 785 });
      await full.go("/categories?domain=POWER_TOOLS", 600);
      const all = full.page.locator(".category-picks__all");
      await all.waitFor({ timeout: 8000 });
      const label = await all.innerText();
      expect(/^Xem (cả [\d.]+|tất cả) sản phẩm$/.test(label), `Nút xem tất cả ghi "${label}"`);
      await all.click();
      await full.page.waitForFunction(() => location.pathname === "/products" && new URLSearchParams(location.search).get("category"), null, { timeout: 6000 });
      await full.close();
      return `vuốt: ${first} → ${swiped}; chạm: ${tapped}; nhớ danh mục của từng nhóm; "${label}" mở đúng danh sách`;
    },
  },
  {
    id: "TC_UI_049", layer: L, kind: "Positive", env: "mock", name: "Thanh menu dưới có ở giỏ hàng và trang chi tiết",
    pre: "Bật đặt hàng, giỏ có 1 sản phẩm. Khung 384 × 785, 320 × 640 và 820 × 1180.", steps: "1. Mở giỏ hàng, trang chi tiết: đo thanh menu và thanh mua<br>2. Cuộn hết trang<br>3. Từ trang chi tiết bấm tab Giỏ hàng, rồi tab Trang chủ",
    expected: "Thanh menu đủ 4 mục, hiện trọn; thanh Đặt hàng / Thêm vào giỏ nằm sát trên, không đè nhau; nội dung cuối trang không bị che; bấm tab chuyển đúng màn.",
    run: async (t) => {
      const notes = await Promise.all([[384, 785], [320, 640], [820, 1180]].map(async ([width, height]) => {
        const session = await t.open({ width, height });
        const { page } = session;
        await flows.addFirstInStock(session);
        for (const [route, bar] of [["/cart", ".order-sticky-bar"], [DETAIL, ".detail-template__conversion"]]) {
          await session.go(route, 900);
          await session.scrollTo(99_999);
          await page.waitForTimeout(600);
          const found = await page.evaluate((target) => {
            const rect = (selector) => { const node = document.querySelector(selector); if (!node || getComputedStyle(node).display === "none") return null; const box = node.getBoundingClientRect(); return { top: Math.round(box.top), bottom: Math.round(box.bottom) }; };
            const last = [...document.querySelectorAll(".hn-content *")].filter((node) => node.children.length === 0 && node.textContent.trim() && node.getClientRects().length && !node.closest(".order-sticky-bar, .detail-template__conversion, .swiper, [aria-hidden=true]") && getComputedStyle(node).position !== "absolute");
            return { items: document.querySelectorAll(".tab-bar__item").length, nav: rect(".tab-bar"), bar: rect(target), end: Math.round(Math.max(...last.map((node) => node.getBoundingClientRect().bottom))), height: innerHeight };
          }, bar);
          expect(found.items === 4 && found.nav && found.nav.bottom <= found.height + 1, `${width}px ${route}: thanh menu ${JSON.stringify(found)}`);
          const top = found.bar && found.bar.bottom > found.bar.top ? found.bar.top : found.nav.top;
          if (top !== found.nav.top) expect(Math.abs(found.bar.bottom - found.nav.top) <= 2, `${width}px ${route}: thanh mua (đáy ${found.bar.bottom}) và thanh menu (đỉnh ${found.nav.top}) không liền nhau`);
          expect(found.end <= top, `${width}px ${route}: cuối trang (${found.end}) bị thanh dưới (${top}) che`);
        }
        await page.locator(".tab-bar__item", { hasText: "Giỏ hàng" }).click();
        await page.waitForSelector(".cart-lines", { timeout: 8000 });
        await page.waitForFunction(() => document.querySelectorAll(".tab-bar").length === 1, null, { timeout: 8000 });
        await page.locator(".tab-bar__item", { hasText: "Trang chủ" }).click();
        await page.waitForFunction(() => location.pathname === "/home", null, { timeout: 8000 });
        await session.close();
        return width;
      }));
      return `${notes.join(", ")}px: 4 mục, thanh mua nằm sát trên thanh menu, cuối trang không bị che`;
    },
  },
  {
    id: "TC_UI_050", layer: L, kind: "Edge", env: "mock", name: "Carousel không bị treo khi trình duyệt giành cú chạm",
    pre: "Khung 384 × 785, chuyển động bật, cảm ứng thật.", steps: "1. Đặt ngón tay lên hàng \"Sản phẩm bán chạy\" rồi cuộn trang, đợi 7 giây<br>2. Vuốt ngang nửa chừng rồi cú chạm bị hủy, đợi 1 giây rồi 9 giây<br>3. Đẩy app xuống nền đúng lúc đang chuyển trang rồi mở lại",
    expected: "Sau mỗi lần, thẻ nằm đúng lề và carousel tự chạy tiếp, không đứng yên và không kẹt lệch.",
    run: async (t) => {
      const session = await t.open({ width: 384, height: 785, reducedMotion: "no-preference" });
      const { page } = session;
      const touch = await session.context.newCDPSession(page);
      const send = (type, x, y) => touch.send("Input.dispatchTouchEvent", { type, touchPoints: x === undefined ? [] : [{ x, y }] });
      const rail = ".home-best-section .carousel";
      const read = () => page.evaluate((target) => {
        const root = document.querySelector(target), box = root.querySelector(".swiper").getBoundingClientRect();
        return { page: [...root.querySelectorAll(".carousel__dots button")].findIndex((dot) => dot.className), top: box.top, off: Math.min(...[...root.querySelectorAll(".swiper-slide")].map((slide) => Math.abs(slide.getBoundingClientRect().left - 16))) };
      }, rail);
      const runs = async (label) => {
        const before = (await read()).page;
        await page.waitForFunction(([target, was]) => [...document.querySelectorAll(`${target} .carousel__dots button`)].findIndex((dot) => dot.className) !== was, [rail, before], { timeout: 11_000 }).catch(() => { throw new Error(`${label}: carousel đứng yên, không tự chạy tiếp`); });
        await page.waitForTimeout(900);
        const after = await read();
        expect(after.off <= 1, `${label}: thẻ kẹt lệch ${after.off.toFixed(1)}px`);
      };
      await session.go("/home", 900);
      await page.locator(rail).evaluate((node) => node.scrollIntoView({ block: "center" }));
      await page.waitForSelector(`${rail} .swiper-initialized`, { timeout: 8000 });
      await page.waitForTimeout(900);
      const y = (await read()).top + 120;
      await send("touchStart", 190, y);
      for (let index = 1; index <= 10; index += 1) { await send("touchMove", 192, y - index * 9); await page.waitForTimeout(16); }
      await send("touchEnd");
      await runs("Cuộn dọc");
      const at = (await read()).top + 90;
      await send("touchStart", 250, at);
      for (let index = 1; index <= 8; index += 1) { await send("touchMove", 250 - index * 5, at); await page.waitForTimeout(16); }
      const held = await read();
      expect(held.off > 8, "Vuốt ngang mà thẻ không đi theo tay");
      await send("touchCancel");
      await page.waitForTimeout(1000);
      const free = await read();
      expect(free.off <= 1, `Cú chạm bị hủy: thẻ kẹt lệch ${free.off.toFixed(1)}px`);
      await runs("Cú chạm bị hủy");
      await page.evaluate((target) => { document.querySelector(`${target} .swiper`).swiper.animating = true; }, rail);
      await runs("App chạy nền giữa lúc chuyển trang");
      await session.close();
      return "cuộn dọc, cú chạm bị hủy và app chạy nền: thẻ về đúng lề, tự chạy tiếp";
    },
  },
  {
    id: "TC_UI_051", layer: L, kind: "Positive", env: "mock", name: "Bản đồ nhỏ của cửa hàng mở Google Maps đúng địa chỉ",
    pre: "Bật đặt hàng, giỏ có 1 sản phẩm.", steps: "1. Tấm Thông tin nhận hàng, chọn Nhận tại cửa hàng, chạm bản đồ<br>2. Đặt đơn, mở chi tiết đơn, chạm bản đồ<br>3. Chọn Giao tận nơi",
    expected: "Có bản đồ nhỏ cho điểm nhận đang chọn; chạm thì mở Google Maps với địa chỉ đặt sẵn; không tới được Google thì vẫn có hình bản đồ, không hiện trang lỗi; giao tận nơi thì không có bản đồ.",
    run: async (t) => {
      const session = await t.open({ width: 384, height: 785 });
      const { page } = session;
      const tapMap = async (label) => {
        await page.evaluate(() => { window.__opened = []; window.open = (url) => { window.__opened.push(String(url)); return null; }; });
        const map = page.locator(".store-map__open");
        await map.scrollIntoViewIfNeeded();
        await map.click();
        await page.waitForFunction(() => window.__opened.length > 0, null, { timeout: 5000 });
        const url = new URL(await page.evaluate(() => window.__opened[0]));
        expect(url.hostname === "www.google.com" && url.pathname.startsWith("/maps/") && url.searchParams.get("query")?.length > 8, `${label}: mở ${url.href}`);
        expect(await page.locator(".store-map__sketch").count() === 1 && await page.locator(".store-map iframe").count() === 0, `${label}: không tới được Google mà khung bản đồ vẫn gắn vào`);
        return url.searchParams.get("query");
      };
      await flows.addFirstInStock(session);
      await session.go("/cart", 500);
      await flows.openRecipient(page);
      await flows.pick(page, 'input[name="fulfillment_method"][value="PICKUP"]');
      const first = await tapMap("Tấm nhận hàng");
      await flows.pick(page, 'input[name="fulfillment_method"][value="DELIVERY"]');
      expect(await page.locator(".store-map").count() === 0, "Giao tận nơi mà vẫn hiện bản đồ cửa hàng");
      await session.go("/cart", 500);
      const code = await flows.orderPickup(session);
      await flows.openOrder(session, code);
      const second = await tapMap("Chi tiết đơn");
      expect(first === second, `Hai nơi mở hai địa chỉ khác nhau (${first} / ${second})`);
      await session.close();
      return `mở Google Maps: "${first}"; không có mạng Google thì còn hình vẽ`;
    },
  },
  {
    id: "TC_UI_052", layer: L, kind: "Positive", env: "mock", name: "Giờ hỗ trợ: ngày tháng đúng, chạm từng ngày để xem giờ",
    pre: "Giờ máy giả: thứ Tư 23/12/2026 10:00 và thứ Bảy 26/12/2026 13:00 (giờ Việt Nam).", steps: "1. Mở Hỗ trợ, đọc tờ lịch và bảy ngày tới<br>2. Chạm Chủ Nhật, chạm Thứ Bảy<br>3. Lặp lại vào chiều thứ Bảy",
    expected: "Tờ lịch đúng ngày hôm nay, có vạch giờ hiện tại; bảy ngày bắt đầu từ hôm nay; Chủ Nhật ghi Nghỉ kèm lúc mở lại, Thứ Bảy 08:00–12:00; ngoài giờ thì báo mở lại khi nào.",
    run: async (t) => {
      const read = (page) => page.evaluate(() => {
        const text = (selector) => document.querySelector(selector)?.textContent.trim() ?? "";
        const days = [...document.querySelectorAll(".support-hours__week button")];
        return { leaf: `${text(".support-hours__leaf b")} ${text(".support-hours__leaf small")}`, name: text(".support-hours__name"), time: text(".support-hours__time"), state: text(".support-hours__state"), now: document.querySelectorAll(".support-hours__bar i").length, days: days.map((day) => day.textContent.trim()).join(" "), small: days.filter((day) => day.getBoundingClientRect().height < 44).length };
      });
      const session = await t.open({ width: 384, height: 785, timezone: "Asia/Ho_Chi_Minh", initScript: CLOCK(23, 3) });
      await session.go("/contact", 700);
      const today = await read(session.page);
      expect(today.leaf === "23 Tháng 12" && today.name.startsWith("Thứ Tư, hôm nay") && today.time === "08:00–17:30", `Hôm nay: ${JSON.stringify(today)}`);
      expect(today.state === "Đang làm việc, còn hơn 7 giờ" && today.now === 1, `Trạng thái "${today.state}", ${today.now} vạch giờ`);
      expect(today.days === "T423 T524 T625 T726 CN27 T228 T329" && !today.small, `Bảy ngày: ${today.days}`);
      await session.page.locator(".support-hours__week button").nth(4).click();
      const sunday = await read(session.page);
      expect(sunday.time === "Nghỉ" && sunday.leaf.startsWith("27") && sunday.state === "Mở lại 08:00 Thứ Hai" && !sunday.now, `Chủ Nhật: ${JSON.stringify(sunday)}`);
      await session.page.locator(".support-hours__week button").nth(3).click();
      expect((await read(session.page)).time === "08:00–12:00", "Thứ Bảy sai giờ");
      await session.close();
      const late = await t.open({ width: 384, height: 785, timezone: "Asia/Ho_Chi_Minh", initScript: CLOCK(26, 6) });
      await late.go("/contact", 700);
      const closed = await read(late.page);
      expect(closed.state === "Mở lại 08:00 Thứ Hai", `Chiều thứ Bảy: "${closed.state}"`);
      await late.close();
      return `${today.name.split(",")[0]} ${today.leaf}: ${today.time}; Chủ Nhật nghỉ; chiều thứ Bảy: ${closed.state}`;
    },
  },
  {
    id: "TC_UI_053", layer: L, kind: "Edge", env: "http", name: "Hai sản phẩm có đường dẫn chỉ khác ký tự cuối: chuyển qua lại không trắng màn",
    pre: "293 trong 933 sản phẩm thật có đường dẫn chỉ khác ký tự cuối với sản phẩm khác (dạng …-250a và …-250b).", steps: "1. Mở sản phẩm A<br>2. Ở \"Sản phẩm liên quan\" chạm sản phẩm B<br>3. Chạm lại A trong danh sách của B<br>4. Bấm Quay lại",
    expected: "Lần chuyển nào trang mới cũng hiện đủ tên, giá và nút mua; chỉ còn một trang trong khung.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true, width: 384, height: 785 });
      const { page, api } = session;
      const cards = Object.fromEntries(["a", "b"].map((letter, index) => [letter, { ...api.fixtures.products.data.items[index], id: `00000000-0000-4000-9100-00000000000${index}`, sku_id: `00000000-0000-4000-9100-00000000000${index}`, slug: `qa-may-cat-250${letter}`, name: `Máy cắt thử nghiệm ${letter.toUpperCase()}`, price: 1_290_000 + index * 100_000, availability: "IN_STOCK" }]));
      const letterOf = (route) => route.match(/qa-may-cat-250([ab])/)[1];
      api.on((call) => /^\/products\/qa-may-cat-250[ab]$/.test(call.route), (call) => ({ json: api.envelope({ ...api.fixtures.detail.data, variants: [], ...cards[letterOf(call.route)] }) }));
      api.on((call) => /^\/products\/qa-may-cat-250[ab]\/related$/.test(call.route), (call) => ({ json: { ...api.fixtures.related, data: { ...api.fixtures.related.data, items: [cards[letterOf(call.route) === "a" ? "b" : "a"]] } } }));
      const seen = [];
      const check = async (letter) => {
        await page.waitForFunction((slug) => location.pathname.endsWith(slug), cards[letter].slug, { timeout: 8000 });
        await page.waitForFunction((name) => [...document.querySelectorAll(".pd h1")].some((title) => title.textContent.includes(name) && title.getClientRects().length), cards[letter].name, { timeout: 8000 })
          .catch(() => { throw new Error(`Chuyển sang ${cards[letter].name}: màn trắng`); });
        await page.waitForTimeout(900);
        const now = await page.evaluate(() => {
          const shown = [...document.querySelectorAll(".pd")].filter((node) => node.getClientRects().length);
          const buy = document.querySelector(".detail-template__conversion .order-button, .order-sticky-buy__add")?.getBoundingClientRect();
          return { pages: shown.length, title: shown[0]?.querySelector("h1")?.textContent.trim() ?? "", price: shown[0]?.querySelector(".order-preview-price strong")?.getClientRects().length ?? 0, buy: Boolean(buy && buy.height > 40 && buy.bottom <= innerHeight) };
        });
        expect(now.pages === 1 && now.title.includes(cards[letter].name) && now.price && now.buy, `${cards[letter].name}: ${JSON.stringify(now)}`);
        seen.push(letter.toUpperCase());
      };
      const openRelated = async () => {
        const link = page.locator(".pd-section--related .product-card__link").first();
        await link.scrollIntoViewIfNeeded();
        await page.waitForTimeout(500);
        await link.click();
      };
      await session.go(`/products/${cards.a.slug}`, 600);
      await check("a");
      await openRelated();
      await check("b");
      await openRelated();
      await check("a");
      await page.locator('button[aria-label="Quay lại"]').click();
      await check("b");
      return `${seen.join(" → ")}: màn nào cũng đủ tên, giá, nút mua`;
    },
  },
  {
    id: "TC_UI_054", layer: L, kind: "Negative", env: "http", name: "Mất mạng giữa chừng: màn đang xem giữ nguyên, có dải báo và nút Thử lại phản hồi",
    pre: "Đang ở danh sách sản phẩm đã tải xong.", steps: "1. Tắt mạng<br>2. Bấm \"Thử lại\" khi vẫn chưa có mạng<br>3. Bật mạng lại",
    expected: "Sản phẩm vẫn còn trên màn; dải \"Đang mất mạng\" rộng hết màn, nằm sát trên các mục của thanh menu, chữ đọc rõ; bấm Thử lại thấy app đang thử rồi báo vẫn chưa có mạng; có mạng thì dải tự mất.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true, width: 384, height: 785 });
      const { page } = session;
      await session.go("/products", 600);
      await page.waitForSelector(".product-card", { timeout: 12_000 });
      const before = await page.locator(".product-card").count();
      await session.context.setOffline(true);
      await page.waitForSelector(".offline-strip", { timeout: 5000 });
      await page.waitForTimeout(400);
      const strip = await page.evaluate(() => {
        const node = document.querySelector(".offline-strip"), box = node.getBoundingClientRect(), style = getComputedStyle(node), button = node.querySelector("button").getBoundingClientRect();
        const light = (color) => { const [r, g, b] = color.match(/[\d.]+/g).map(Number).map((value) => { const part = value / 255; return part <= .03928 ? part / 12.92 : ((part + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
        const [ink, paper] = [light(style.color), light(style.backgroundColor)].sort((a, b) => b - a);
        return { text: node.querySelector("span").textContent, left: box.left, width: box.width, gap: Math.round(document.querySelector(".tab-bar__items").getBoundingClientRect().top - box.bottom), contrast: (ink + .05) / (paper + .05), solid: !/, 0\)$/.test(style.backgroundColor), button: button.height };
      });
      expect(strip.text === "Đang mất mạng" && strip.left === 0 && strip.width === 384 && Math.abs(strip.gap) <= 1, `Dải báo mất mạng sai chỗ: ${JSON.stringify(strip)}`);
      expect(strip.solid && strip.contrast >= 4.5 && strip.button >= 44, `Dải báo mất mạng khó đọc hoặc nút nhỏ: ${JSON.stringify(strip)}`);
      expect(await page.locator(".product-card").count() === before && await page.locator(".system-state").count() === 0, "Mất mạng làm mất danh sách đang xem");
      await page.locator(".offline-strip button").click();
      await page.waitForFunction(() => document.querySelector(".offline-strip button")?.textContent === "Đang thử lại…", null, { timeout: 2000 });
      await page.waitForFunction(() => document.querySelector(".offline-strip span")?.textContent === "Vẫn chưa có mạng", null, { timeout: 4000 });
      await session.context.setOffline(false);
      await page.waitForSelector(".offline-strip", { state: "detached", timeout: 8000 });
      expect(await page.locator(".product-card").count() >= before, "Có mạng lại mà danh sách bị mất");
      return `${before} sản phẩm giữ nguyên; dải báo tương phản ${strip.contrast.toFixed(1)}:1, tự mất khi có mạng`;
    },
  },
  {
    id: "TC_UI_055", layer: L, kind: "Positive", env: "mock", name: "Nhận báo giá số lượng lớn: chọn máy, nhập số lượng, quay lại đúng form và gửi đủ",
    pre: "Mở từ tab Hỗ trợ, chưa chọn sản phẩm nào.", steps: "1. Điền họ tên, SĐT<br>2. Bấm \"Chọn sản phẩm\", chọn hai máy, bấm Tiếp tục<br>3. Nhập số lượng 25 và 40<br>4. Gửi yêu cầu",
    expected: "Quay lại đúng form Nhận báo giá, chữ đã điền còn nguyên; mỗi máy có ô số lượng; máy chủ nhận đúng số lượng từng máy; màn thành công nhắc lại máy và số lượng.",
    run: async (t) => {
      const session = await t.open({ width: 384, height: 785 });
      const { page } = session;
      await session.go("/quote?source=contact&topic=bulk", 600);
      await page.fill("#quote-full_name", "Nguyễn Văn An");
      await page.fill("#quote-phone", "0901234567");
      await page.locator(".quote-pick .order-button").click();
      await page.waitForSelector(".pick-list .pick-row", { timeout: 8000 });
      for (const index of [0, 1]) await page.locator(".pick-list .pick-row").nth(index).click();
      await page.locator(".action-bar .order-button").click();
      await page.waitForFunction(() => location.pathname === "/quote" && new URLSearchParams(location.search).get("topic") === "bulk", null, { timeout: 8000 });
      await page.waitForSelector(".quote-goods .order-quantity input", { timeout: 8000 });
      const form = await page.evaluate(() => ({ title: document.querySelector("#quote-screen-title")?.textContent.replace(/\s+/g, " ").trim(), name: document.querySelector("#quote-full_name")?.value, phone: document.querySelector("#quote-phone")?.value, goods: document.querySelectorAll(".quote-goods .order-quantity input").length }));
      expect(form.title === "Nhận báo giá" && form.name === "Nguyễn Văn An" && form.phone.replace(/\D/g, "") === "0901234567" && form.goods === 2, `Quay lại form: ${JSON.stringify(form)}`);
      for (const [index, quantity] of [[0, "25"], [1, "40"]]) {
        const input = page.locator(".quote-goods .order-quantity input").nth(index);
        await input.fill(quantity);
        await input.press("Enter");
      }
      await page.waitForTimeout(300);
      await page.locator('.lead-form button[type="submit"]').click();
      await page.waitForSelector(".lead-success", { timeout: 12_000 });
      const sent = await page.evaluate(() => { const server = JSON.parse(localStorage.getItem("hn-dev-mock-commerce-v1")); const { body } = Object.values(server.quoteKeys).at(-1); return (typeof body === "string" ? JSON.parse(body) : body).items.map((item) => item.quantity); });
      expect(sent.join() === "25,40", `Máy chủ nhận số lượng ${sent.join(", ")}`);
      const receipt = (await session.text(".lead-success")).replace(/\u00a0/g, " ");
      expect(/× 25/.test(receipt) && /× 40/.test(receipt), `Màn thành công không nhắc lại số lượng: ${receipt.slice(0, 160)}`);
      return "2 máy, 25 và 40 chiếc: gửi đúng, form giữ nguyên, màn thành công nhắc lại";
    },
  },
  {
    id: "TC_UI_056", layer: L, kind: "Edge", env: "mock", name: "Lướt trang không bị nhảy: trang ở yên chỗ khách vừa cuộn tới",
    pre: "Khách quen (có giỏ, đã xem). Điện thoại 384 × 785 và máy tính bảng 820 × 1180.", steps: "1. Mở Trang chủ, Danh mục, danh sách sản phẩm, chi tiết, giỏ, Hỗ trợ<br>2. Cuộn xuống từng nấc 230px<br>3. Sau mỗi nấc đọc lại vị trí trang",
    expected: "Khối hiện dần, ảnh tải xong hay thẻ đổi trạng thái đều không đẩy trang đi chỗ khác.",
    run: async (t) => {
      let steps = 0;
      const jumps = [];
      await Promise.all([[384, 785], [820, 1180]].map(async ([width, height]) => {
        const session = await t.open({ width, height });
        const { page } = session;
        await flows.addFirstInStock(session, 1);
        for (const route of ["/home", "/categories", "/products", DETAIL, "/cart", "/contact"]) {
          await session.go(route, 700);
          const end = await page.evaluate(() => { const scroller = document.querySelector(".hn-page"); return scroller.scrollHeight - scroller.clientHeight; });
          for (let target = 170; target < Math.min(end, 4200); target += 233) {
            await page.evaluate((top) => { document.querySelector(".hn-page").scrollTop = top; }, target);
            await page.waitForTimeout(140);
            const now = await page.evaluate(() => Math.round(document.querySelector(".hn-page").scrollTop));
            steps += 1;
            if (Math.abs(now - target) > 2) jumps.push(`${width}px ${route} ${target} → ${now}`);
          }
        }
        await session.close();
      }));
      expect(!jumps.length, `Trang tự nhảy: ${jumps.slice(0, 5).join("; ")}${jumps.length > 5 ? ` và ${jumps.length - 5} chỗ khác` : ""}`);
      return `${steps} nấc cuộn trên 6 màn × 2 cỡ máy: không nấc nào bị trôi`;
    },
  },
  {
    id: "TC_UI_057", layer: L, kind: "Negative", env: "http", name: "Màn báo lỗi và tấm lọc khi máy chủ hỏng: nút cao bình thường, không khối nào đè nhau",
    pre: "Máy chủ trả lỗi cho sản phẩm và danh mục. Điện thoại 384 × 785.", steps: "1. Mở danh sách khi /products lỗi 500<br>2. Mở app khi máy chủ báo bảo trì<br>3. Mở tấm lọc khi /categories lỗi<br>4. Máy chủ chạy lại, bấm Thử lại",
    expected: "Nút Thử lại, Gọi hotline cao 44 đến 64px, nằm trọn trong màn; bảo trì báo ở cả giỏ hàng; các nhóm trong tấm lọc xếp nối nhau, không đè; bấm Thử lại thì danh sách hiện ra.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true, width: 384, height: 785 });
      const { page, api } = session;
      const buttons = (where) => page.evaluate(() => [...document.querySelectorAll(".system-state__actions > *")].map((node) => { const box = node.getBoundingClientRect(); return { text: node.textContent.trim(), height: Math.round(box.height), left: box.left, right: box.right }; }))
        .then((list) => { expect(list.length && list.every((item) => item.height >= 44 && item.height <= 64 && item.left >= 0 && item.right <= 384), `${where}: ${JSON.stringify(list)}`); return list.length; });
      let down = true;
      api.on((call) => down && call.route === "/products", () => ({ status: 500, json: api.failure("INTERNAL_ERROR") }));
      await session.go("/products", 400);
      await page.waitForSelector(".system-state__actions", { timeout: 15_000 });
      await buttons("Danh sách lỗi 500");
      expect(!(await page.locator(".catalogue-count:visible").count()), "Danh sách lỗi mà vẫn hiện số đếm sản phẩm");
      down = false;
      await page.locator(".system-state__actions button", { hasText: "Thử lại" }).click();
      await page.waitForSelector(".product-card", { timeout: 12_000 });
      let categoriesDown = true;
      api.on((call) => categoriesDown && call.route === "/categories", () => ({ status: 500, json: api.failure("INTERNAL_ERROR") }));
      await session.go("/products", 800);
      await page.locator(".filter-button, .catalogue-tools button[aria-haspopup='dialog']").last().click();
      await page.waitForSelector(".chip-choice--failed", { timeout: 12_000 });
      await page.waitForTimeout(400);
      const groups = await page.evaluate(() => [...document.querySelectorAll(".hn-sheet .chip-choice")].map((node) => { const box = node.getBoundingClientRect(); return { name: (node.querySelector("legend, b")?.textContent ?? "").trim(), top: box.top, bottom: box.bottom }; }));
      groups.slice(1).forEach((group, index) => expect(group.top >= groups[index].bottom - 1, `Tấm lọc: "${group.name}" đè lên "${groups[index].name}"`));
      categoriesDown = false;
      await page.locator(".chip-choice--failed button").click();
      await page.waitForFunction(() => !document.querySelector(".chip-choice--failed") && document.querySelectorAll('.hn-sheet input[name="filter-category"]').length > 1, null, { timeout: 12_000 });
      const maintenance = await t.open({ fakeApi: true, width: 384, height: 785 });
      maintenance.api.on((call) => call.route === "/config", (call, defaults) => { const { json } = defaults(call); return { json: { ...json, data: { ...json.data, maintenance: { enabled: true, message: "Hệ thống bảo trì đến 14:00." } } } }; });
      for (const route of ["/home", "/cart"]) {
        await maintenance.go(route, 600);
        await maintenance.page.waitForSelector(".system-state__actions", { timeout: 15_000 });
        expect(/bảo trì/i.test(await maintenance.text(".system-state")), `${route} không báo bảo trì`);
      }
      return `${groups.length} nhóm lọc không đè nhau; nút lỗi cao 44–64px; bảo trì báo ở trang chủ và giỏ`;
    },
  },
  {
    id: "TC_UI_058", layer: L, kind: "Edge", env: "http", name: "Mở app khi mạng chậm: khung chờ đứng đúng chỗ nội dung, không xô màn, thanh menu đủ mục từ đầu",
    pre: "Khách từng mở app (đặt hàng đang bật). Mỗi lần gọi máy chủ trễ 700 ms trở lên.", steps: "1. Mở \"/\" và /home<br>2. Ghi mọi lần bố cục bị xô từ lúc trống tới lúc đủ dữ liệu<br>3. Đếm mục của thanh menu ở khung đầu tiên",
    expected: "Tổng độ xô bố cục dưới 0,02; thanh menu có 4 mục ngay từ đầu, không đổi từ 3 sang 4.",
    run: async (t) => {
      const seen = [];
      for (const size of [{ width: 384, height: 785 }, { width: 820, height: 1180 }]) {
      const session = await t.open({
        fakeApi: true, ...size,
        initScript: `window.__shift = 0; window.__tabs = []; new PerformanceObserver((list) => { for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__shift += entry.value; }).observe({ type: "layout-shift", buffered: true });
          new MutationObserver(() => { for (const bar of document.querySelectorAll(".tab-bar__items")) if (window.__tabs.at(-1) !== bar.children.length) window.__tabs.push(bar.children.length); }).observe(document, { childList: true, subtree: true });`,
      });
      const { page, api } = session;
      await flows.addFirstInStock(session);
      await page.locator("[data-card] .public-image").first().click(); // hàng "Sản phẩm đã xem" cũng phải đứng yên
      await page.waitForSelector(".pd", { timeout: 8000 });
      await session.go("/home", 1200); // lần mở đầu tiên: máy nhớ cửa hàng đang bật đặt hàng
      let order = 0;
      api.on(() => true, async (call, defaults) => { order += 1; await new Promise((done) => { setTimeout(done, 700 + (order % 4) * 150); }); return defaults(call); });
      for (const route of size.width < 600 ? ["/", "/home"] : ["/home"]) {
        await session.go(route, 0);
        await page.waitForSelector(".hero-slide, .home-hero img", { timeout: 15_000 });
        await page.waitForTimeout(2500);
        const result = await page.evaluate(() => ({ shift: Number(window.__shift.toFixed(3)), tabs: window.__tabs }));
        expect(result.shift < 0.02, `${route}: bố cục bị xô ${result.shift}`);
        expect(result.tabs.join() === "4", `${route}: thanh menu đổi số mục ${result.tabs.join(" → ")}`);
        expect(await page.locator(".home-resume__recent li").count() > 0, `${route}: thiếu hàng Sản phẩm đã xem`);
        seen.push(`${size.width}px ${route} ${result.shift}`);
      }
      await session.close();
      }
      return `độ xô bố cục: ${seen.join(", ")}; thanh menu 4 mục từ khung đầu`;
    },
  },
  {
    id: "TC_UI_059", layer: L, kind: "Edge", env: "mock", name: "Cỡ chữ Android 100% đến 150%: khung nở theo chữ, giá thẳng hàng, bộ − số + trong giỏ đứng yên",
    pre: "WebView Android phóng chữ nhưng giữ nguyên khung px và đơn vị em (đo trên máy thật).", steps: "1. Đặt cỡ chữ 100%, 115%, 130%, 150%<br>2. Trang chủ: so khối tên với hai dòng chữ, so hàng giá các thẻ<br>3. Giỏ: đổi số lượng 1, 2, 10, 99 và đo vị trí bộ − số +",
    expected: "App đo đúng hệ số phóng chữ; khối tên đủ chỗ cho hai dòng nên giá các thẻ thẳng hàng; ô số lượng không nhảy dòng khi tiền dài ra; không có gì tràn ngang.",
    run: async (t) => {
      const seen = [];
      for (const factor of [1, 1.15, 1.3, 1.5]) {
        const session = await t.open({ width: 384, height: 785, reducedMotion: "reduce", ...(factor === 1 ? {} : { initScript: `(${textZoom})(${factor})` }) });
        const { page } = session;
        await flows.addBySlug(session, "dev-preview-d020501");
        await session.go("/home", 900);
        const home = await page.evaluate(() => {
          const root = document.documentElement, rail = [...document.querySelectorAll(".product-rail .product-card")].slice(0, 4);
          const tops = rail.map((card) => Math.round(card.querySelector(".order-preview-price").getBoundingClientRect().top));
          return { em: Number(getComputedStyle(root).getPropertyValue("--em-fit")), text: Number(getComputedStyle(root).getPropertyValue("--text-fit")), spread: Math.max(...tops) - Math.min(...tops), over: document.querySelector(".hn-page").scrollWidth - innerWidth };
        });
        expect(Math.abs(home.em - factor) < .02 && Math.abs(home.text - factor) < .02, `Cỡ chữ ${factor}: app đo được em ${home.em}, chữ ${home.text}`);
        expect(home.spread <= 1 && home.over <= 0, `Cỡ chữ ${factor}: giá các thẻ lệch ${home.spread}px, tràn ngang ${home.over}px`);
        await session.go("/cart", 700);
        const tops = [];
        for (const quantity of ["1", "2", "10", "99"]) {
          const input = page.locator(".cart-line .order-quantity input").first();
          await input.fill(quantity);
          await input.press("Enter");
          await page.waitForTimeout(150);
          tops.push(await page.evaluate(() => { const line = document.querySelector(".cart-line"); return Math.round(line.querySelector(".order-quantity").getBoundingClientRect().top - line.getBoundingClientRect().top); }));
        }
        expect(new Set(tops).size === 1, `Cỡ chữ ${factor}: bộ − số + nhảy chỗ ${tops.join(" → ")}`);
        seen.push(`${Math.round(factor * 100)}%`);
        await session.close();
      }
      return `${seen.join(", ")}: giá thẳng hàng, bộ − số + đứng yên từ 1 tới 99 chiếc`;
    },
  },
];
