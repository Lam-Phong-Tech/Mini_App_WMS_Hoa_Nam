/* Lớp 7: Performance. */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const { expect, backend } = require("./lib.cjs");

const L = "Performance";
const DETAIL = "/products/dev-preview-dczc02-26";
const gz = (file) => zlib.gzipSync(fs.readFileSync(file)).length;
const walk = (dir, out = []) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(file, out); else out.push(file);
  }
  return out;
};
const throttle = async (session, rate) => {
  const cdp = await session.context.newCDPSession(session.page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate });
  return cdp;
};

module.exports = [
  {
    id: "TC_PERF_001", layer: L, kind: "Edge", env: "dist", serial: true, name: "Khởi động lạnh trên máy yếu (CPU chậm 4 lần)",
    pre: "Bản build production, bộ nhớ đệm trống, CPU giả lập chậm 4 lần (cỡ máy Android phổ thông).", steps: "1. Mở /home lần đầu<br>2. Đo thời điểm khung app hiện và thời điểm có sản phẩm",
    expected: "Khung app hiện dưới 2,5 giây; sản phẩm đầu tiên dưới 4 giây.",
    run: async (t) => {
      const runs = [];
      for (let index = 0; index < 3; index += 1) {
        const session = await t.open();
        await throttle(session, 4);
        const begun = Date.now();
        await session.page.goto(session.url("/home"), { waitUntil: "commit" });
        await session.page.waitForSelector(".hn-shell", { timeout: 20_000 });
        const shell = Date.now() - begun;
        await session.page.waitForSelector(".product-card", { timeout: 20_000 });
        runs.push({ shell, content: Date.now() - begun });
        await session.close();
      }
      const median = (key) => runs.map((run) => run[key]).sort((a, b) => a - b)[1];
      expect(median("shell") < 2500, `Khung app hiện sau ${median("shell")}ms`);
      expect(median("content") < 4000, `Sản phẩm hiện sau ${median("content")}ms`);
      return `trung vị 3 lần: khung app ${median("shell")}ms, sản phẩm ${median("content")}ms`;
    },
  },
  {
    id: "TC_PERF_002", layer: L, kind: "Edge", env: "dist", name: "Ngân sách dung lượng gói phát hành",
    pre: "Bản build production.", steps: "1. Đo JS khởi động, CSS (nén gzip), ảnh lớn nhất, số phông, tổng gói",
    expected: "JS khởi động ≤ 150 kB gzip; CSS ≤ 150 kB gzip; ảnh lớn nhất ≤ 150 kB; ≤ 5 khai báo phông, nguồn đầu đều là woff2; tổng gói ≤ 3 MB.",
    run: async (t) => {
      const dir = t.servers.dist.outDir;
      const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
      const entry = [...html.matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+\.(?:js|css))"/g)].map((match) => path.join(dir, match[1]));
      const js = entry.filter((file) => file.endsWith(".js")).reduce((sum, file) => sum + gz(file), 0);
      const css = entry.filter((file) => file.endsWith(".css")).reduce((sum, file) => sum + gz(file), 0);
      const files = walk(dir);
      const total = files.reduce((sum, file) => sum + fs.statSync(file).size, 0);
      const images = files.filter((file) => /\.(png|jpe?g|webp|avif|gif)$/.test(file)).map((file) => [path.basename(file), fs.statSync(file).size]).sort((a, b) => b[1] - a[1]);
      // Phông: nguồn đầu tiên của mỗi @font-face là thứ trình duyệt tải; phải là woff2 (tệp hoặc nhúng sẵn).
      const cssText = files.filter((file) => file.endsWith(".css")).map((file) => fs.readFileSync(file, "utf8")).join("");
      const faces = [...cssText.matchAll(/@font-face\s*\{[^}]*?src:\s*url\(([^)]{0,120})/g)].map((match) => match[1].replace(/["']/g, ""));
      const fonts = faces.filter((source) => /^data:font\/woff2|\.woff2(\?|$)/.test(source));
      const kb = (bytes) => `${(bytes / 1024).toFixed(0)} kB`;
      expect(js > 0 && js <= 150 * 1024, `JS khởi động ${kb(js)} gzip`);
      expect(css > 0 && css <= 150 * 1024, `CSS ${kb(css)} gzip`);
      expect(!images.length || images[0][1] <= 150 * 1024, `Ảnh lớn nhất ${images[0]?.[0]} ${kb(images[0]?.[1] ?? 0)}`);
      expect(faces.length >= 1 && faces.length <= 5 && fonts.length === faces.length, `${faces.length} @font-face, ${fonts.length} dùng woff2: ${faces.map((source) => source.slice(0, 40)).join(" | ")}`);
      expect(total <= 3 * 1024 * 1024, `Tổng gói ${kb(total)}`);
      return `JS khởi động ${kb(js)} gzip, CSS ${kb(css)} gzip, ảnh lớn nhất ${kb(images[0]?.[1] ?? 0)}, ${fonts.length} @font-face đều woff2, tổng ${kb(total)}`;
    },
  },
  {
    id: "TC_PERF_003", layer: L, kind: "Edge", env: "dist", name: "Bố cục không nhảy khi tải (CLS)",
    pre: "Bản build production, điện thoại 390px.", steps: "1. Mở trang chủ, danh sách, chi tiết<br>2. Cộng dồn layout-shift không do người dùng trong 3 giây sau khi tải",
    expected: "CLS mỗi màn dưới 0,1.",
    run: async (t) => {
      const seen = [];
      for (const route of ["/home", "/products", DETAIL]) {
        const session = await t.open({ initScript: () => { window.__cls = 0; new PerformanceObserver((list) => { for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__cls += entry.value; }).observe({ type: "layout-shift", buffered: true }); } });
        await session.go(route, 3000);
        const cls = await session.page.evaluate(() => window.__cls);
        expect(cls < 0.1, `${route}: CLS ${cls.toFixed(3)}`);
        seen.push(`${route} ${cls.toFixed(3)}`);
        await session.close();
      }
      return seen.join("; ");
    },
  },
  {
    id: "TC_PERF_004", layer: L, kind: "Positive", env: "mock", name: "Ảnh ngoài màn hình tải lười, giải mã không chặn",
    pre: "Danh sách 12 sản phẩm trên điện thoại.", steps: "1. Mở danh sách<br>2. Đọc thuộc tính loading/decoding của ảnh dưới màn hình đầu",
    expected: "Mọi ảnh sản phẩm dưới màn hình đầu có loading=lazy; ảnh chưa tải xong có decoding=async (ảnh đã có sẵn thì vẽ ngay, khỏi chớp trắng); ô ảnh giữ chỗ sẵn (cao > 0) trước khi ảnh về.",
    run: async (t) => {
      const session = await t.open();
      await session.go("/products");
      await session.page.waitForFunction(() => document.querySelectorAll(".product-card img").length >= 8, null, { timeout: 12_000 });
      const info = await session.page.evaluate(() => {
        const images = [...document.querySelectorAll(".product-card img")];
        const below = images.filter((image) => image.getBoundingClientRect().top > window.innerHeight);
        return { total: images.length, below: below.length, eager: below.filter((image) => image.loading !== "lazy").length, sync: images.filter((image) => image.decoding !== "async" && !image.complete).length,
          collapsed: [...document.querySelectorAll(".product-card .public-image")].filter((box) => box.getBoundingClientRect().height < 40).length };
      });
      expect(info.below > 0 && info.eager === 0, `${info.eager}/${info.below} ảnh dưới màn hình không tải lười`);
      expect(info.sync === 0 && info.collapsed === 0, `${info.sync} ảnh giải mã đồng bộ, ${info.collapsed} ô ảnh không giữ chỗ`);
      return `${info.total} ảnh: ${info.below} ảnh dưới màn hình đều lazy, decoding=async, ô ảnh giữ chỗ`;
    },
  },
  {
    id: "TC_PERF_005", layer: L, kind: "Edge", env: "http", timeoutMs: 120_000, name: "Danh sách dài 300 sản phẩm: cuộn tải thêm, DOM không phình",
    pre: "Máy chủ trả 300 sản phẩm, 20 sản phẩm mỗi trang (con trỏ); danh sách từ 80 sản phẩm chuyển sang lưới ảo hóa.", steps: "1. Mở danh sách<br>2. Cuộn xuống cuối, bấm Xem thêm sản phẩm 10 lần (220 sản phẩm)<br>3. Đếm thẻ trong DOM và số lần gọi API",
    expected: "Mỗi trang gọi đúng 1 lần, không trùng con trỏ; số thẻ thật trong DOM ≤ 120 (ảo hóa) dù đã tải hơn 200 sản phẩm.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true });
      session.api.on((call) => call.method === "GET" && call.route === "/products" && !call.query.has("ids[]"), (call, defaults) => {
        const base = defaults(call).json;
        const offset = Number(call.query.get("cursor") ?? 0);
        const limit = Number(call.query.get("limit") ?? 20);
        const items = Array.from({ length: Math.min(limit, 300 - offset) }, (_, index) => {
          const number = offset + index;
          const source = base.data.items[number % base.data.items.length];
          return { ...source, id: `00000000-0000-4000-9000-${String(number).padStart(12, "0")}`, slug: `qa-sp-${number}`, name: `Sản phẩm kiểm thử ${number + 1}` };
        });
        return { json: { ...base, data: { items, page_info: { limit, has_more: offset + limit < 300, next_cursor: offset + limit < 300 ? String(offset + limit) : null, total: 300 } } } };
      });
      await session.go("/products");
      await session.page.waitForSelector(".product-card", { timeout: 12_000 });
      const pageCalls = () => session.api.calls.filter((call) => call.method === "GET" && call.route === "/products" && !call.query.has("ids[]"));
      for (let round = 0; round < 14 && pageCalls().length < 11; round += 1) {
        const before = pageCalls().length;
        await session.page.evaluate(() => { const page = document.querySelector(".hn-page"); page.scrollTo(0, page.scrollHeight); });
        const more = session.page.locator("button", { hasText: /Xem thêm sản phẩm/ }).first();
        await more.waitFor({ timeout: 8000 });
        await more.click();
        await session.page.waitForFunction((count) => window.__qaCalls?.() > count || true, before, { timeout: 100 }).catch(() => undefined);
        for (let wait = 0; wait < 40 && pageCalls().length === before; wait += 1) await session.page.waitForTimeout(100);
        await session.page.waitForTimeout(500);
      }
      const loaded = pageCalls().length * 20;
      const pages = pageCalls().map((call) => call.query.get("cursor") ?? "0");
      const dom = await session.page.locator(".product-card").count();
      expect(loaded >= 200, `Chỉ tải được ${loaded} sản phẩm`);
      expect(new Set(pages).size === pages.length, `Gọi trùng trang: ${pages.join(",")}`);
      expect(dom <= 120, `DOM giữ ${dom} thẻ sau khi tải ${loaded} sản phẩm`);
      return `tải ${loaded} sản phẩm bằng ${pages.length} lần gọi không trùng; DOM giữ ${dom} thẻ`;
    },
  },
  {
    id: "TC_PERF_006", layer: L, kind: "Edge", env: "dist", serial: true, timeoutMs: 150_000, name: "Không rò bộ nhớ khi đi lại nhiều lần (Memory Leak)",
    pre: "Bản build production.", steps: "1. Lặp 14 vòng: danh sách → chi tiết → quay lại → trang chủ<br>2. Sau vòng 4 và vòng 14: ép thu gom rác, đo heap và số nút DOM",
    expected: "Heap tăng không quá 6 MB và số nút DOM tăng không quá 20% giữa vòng 4 và vòng 14.",
    run: async (t) => {
      const session = await t.open();
      const cdp = await session.context.newCDPSession(session.page);
      await cdp.send("HeapProfiler.enable");
      const sample = async () => {
        await cdp.send("HeapProfiler.collectGarbage");
        await session.page.waitForTimeout(300);
        await cdp.send("HeapProfiler.collectGarbage");
        const { usedSize } = await cdp.send("Runtime.getHeapUsage");
        return { heap: usedSize, nodes: await session.page.evaluate(() => document.getElementsByTagName("*").length) };
      };
      await session.go("/home");
      const tab = (index) => session.page.locator(".tab-bar__item").nth(index).click();
      let early = null;
      for (let round = 1; round <= 14; round += 1) {
        await tab(1);
        await session.page.waitForSelector(".hn-content a, .hn-content button", { timeout: 10_000 });
        await session.page.goto(session.url("/products"), { waitUntil: "commit" }).catch(() => undefined);
        await session.page.waitForSelector(".product-card__link", { timeout: 15_000 });
        await session.page.locator(".product-card__link").nth(round % 6).click({ position: { x: 60, y: 60 } });
        await session.page.waitForSelector(".pd", { timeout: 15_000 });
        await session.page.waitForTimeout(350);
        await session.page.goBack();
        await session.page.waitForSelector(".product-card__link", { timeout: 15_000 });
        await tab(0);
        await session.page.waitForTimeout(350);
        if (round === 4) early = await sample();
      }
      const late = await sample();
      const growth = (late.heap - early.heap) / 1024 / 1024;
      expect(growth < 6, `Heap tăng ${growth.toFixed(1)} MB (${(early.heap / 1048576).toFixed(1)} → ${(late.heap / 1048576).toFixed(1)} MB)`);
      expect(late.nodes <= early.nodes * 1.2, `Nút DOM ${early.nodes} → ${late.nodes}`);
      return `heap ${(early.heap / 1048576).toFixed(1)} → ${(late.heap / 1048576).toFixed(1)} MB (${growth >= 0 ? "+" : ""}${growth.toFixed(1)} MB); nút DOM ${early.nodes} → ${late.nodes}`;
    },
  },
  {
    id: "TC_PERF_007", layer: L, kind: "Edge", env: "http", name: "Tiết kiệm yêu cầu: không gọi trùng, ô tìm kiếm có debounce",
    pre: "Bộ nối HTTP thật của app, máy chủ giả lập ghi lại mọi lần gọi.", steps: "1. Mở trang chủ, đếm lần gọi API và lần gọi trùng URL<br>2. Gõ nhanh 11 ký tự vào ô tìm kiếm",
    expected: "Trang chủ gọi ≤ 9 API, cộng thông số của từng banner (≤ 4, đọc trước để banner nào cũng đủ thông số khi vuốt tới); không URL nào bị gọi quá 1 lần; 11 ký tự gõ liền chỉ sinh ≤ 2 lần tìm.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true });
      await session.go("/home", 1500);
      const urls = session.api.calls.map((call) => `${call.method} ${call.route}?${call.query.toString()}`);
      const duplicated = urls.filter((url, index) => urls.indexOf(url) !== index);
      const banners = urls.filter((url) => url.startsWith("GET /products/")).length;
      expect(urls.length - banners <= 9 && banners <= 4 && !duplicated.length, `${urls.length} lần gọi, ${banners} là thông số banner: ${urls.map((url) => url.split("?")[0].replace("GET ", "")).join(", ")}; trùng: ${duplicated.join(", ")}`);
      await session.go("/search", 800);
      const before = session.api.calls.length;
      await session.page.locator('input[type="search"]:visible').first().pressSequentially("may khoan p", { delay: 45 });
      await session.page.waitForTimeout(1800);
      const searches = session.api.calls.slice(before).filter((call) => call.route === "/products" && call.query.get("q"));
      expect(searches.length >= 1 && searches.length <= 2, `${searches.length} lần tìm cho 11 ký tự: ${searches.map((call) => call.query.get("q")).join(" | ")}`);
      return `trang chủ ${urls.length} lần gọi (${banners} là thông số banner), 0 trùng; gõ 11 ký tự → ${searches.length} lần tìm`;
    },
  },
  {
    id: "TC_PERF_008", layer: L, kind: "Positive", name: "Máy chủ DEV thật: nén phản hồi, dung lượng và độ trễ",
    pre: "Máy chủ DEV thật, chỉ đọc. Đo từ máy kiểm thử ở nước ngoài qua proxy nên độ trễ cao hơn thực tế trong nước.", steps: "1. GET /home, /products?limit=20 có Accept-Encoding gzip<br>2. Gọi /products 5 lần, lấy trung vị thời gian tới byte đầu",
    expected: "Có nén gzip/br; /home ≤ 400 kB sau giải nén; trung vị TTFB dưới 3 giây (ngưỡng nới vì đo từ xa).",
    run: async () => {
      const home = await backend("/home");
      const encoding = home.headers["content-encoding"] ?? "";
      expect(/gzip|br|zstd/.test(encoding), `Không nén: content-encoding "${encoding}"`);
      expect(home.body.length <= 400_000, `/home nặng ${(home.body.length / 1024).toFixed(0)} kB`);
      const times = [];
      for (let index = 0; index < 5; index += 1) times.push((await backend("/products?limit=20")).ms);
      times.sort((a, b) => a - b);
      expect(times[2] < 3000, `Trung vị TTFB ${times[2]}ms`);
      return `nén ${encoding}; /home ${(home.body.length / 1024).toFixed(0)} kB (đã giải nén); TTFB /products trung vị ${times[2]}ms, chậm nhất ${times[4]}ms (đo từ xa, chỉ để tham khảo)`;
    },
  },
  {
    id: "TC_PERF_009", layer: L, kind: "Edge", name: "Tải lớn phía máy chủ: Load/Stress/Spike Test, N+1 Query, Connection Pool",
    pre: "Cần môi trường staging riêng và sự đồng ý của chủ hệ thống; kịch bản k6 có sẵn ở scripts/qa/load/k6-catalogue.js.", steps: "1. Chạy k6 tăng dần tới 500 người dùng đồng thời trong 10 phút<br>2. Spike 0 → 500 trong 10 giây<br>3. Bật slow query log, đếm truy vấn cho 1 lần GET /products (N+1 Query)<br>4. Theo dõi Connection Pool và hàng đợi",
    expected: "p95 dưới 800ms, lỗi dưới 1%; không truy vấn N+1; pool không cạn; hệ thống tự hồi sau spike.",
    blocked: "Không chạy thử tải lên máy chủ DEV dùng chung khi chưa có sự đồng ý (có thể làm sập môi trường của đội khác) và không có quyền xem CSDL. Đã chuẩn bị kịch bản k6 để DEV chạy trên staging.",
  },
];
