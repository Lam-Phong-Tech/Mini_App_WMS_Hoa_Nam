/*
 * Bộ chạy kiểm thử hệ thống (QA 9 lớp) cho Mini App Hoa Nam.
 *
 * Chạy:  node scripts/qa/system-qa.cjs            (toàn bộ)
 *        node scripts/qa/system-qa.cjs --only=UI,API
 *        node scripts/qa/system-qa.cjs --id=TC_API_003
 *
 * Cần Playwright + Chromium có sẵn trên máy (npm i -D playwright). Tệp này
 * không được app import. Bộ chạy tự bật máy chủ Vite ở cổng riêng và tự tắt.
 *
 * Ba môi trường:
 *  - mock:  app chạy với máy chủ mẫu trên thiết bị (order-preview), đủ luồng đặt hàng.
 *  - http:  app gọi API thật qua tầng HTTP; mọi request bị chặn ở trình duyệt và
 *           trả lời bằng dữ liệu đọc từ máy chủ DEV (chỉ GET) + máy chủ giả cho đơn hàng,
 *           nên giả lập được mọi mã lỗi, timeout, node sập mà không ghi gì lên máy chủ.
 *  - dist:  bản build thật phục vụ tĩnh, để đo hiệu năng.
 */
"use strict";

const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const http = require("node:http");
const zlib = require("node:zlib");
const { spawn, execFileSync } = require("node:child_process");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..", "..");
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "hn-qa-"));
// catalogue = bản CHƯA bật đặt hàng (chế độ dev-preview, dữ liệu mẫu, chỉ xem và gửi yêu cầu).
// QA_PORT_BASE: đổi dải cổng để chạy hai lượt kiểm thử cùng lúc.
const PORT_BASE = Number(process.env.QA_PORT_BASE) || 4190;
const PORTS = { mock: PORT_BASE, http: PORT_BASE + 1, dist: PORT_BASE + 2, catalogue: PORT_BASE + 3 };
const MOCK_LATENCY_MS = 350;

const readEnvValue = (file, key) => {
  try {
    const line = fs.readFileSync(path.join(ROOT, file), "utf8").split("\n").find((row) => row.startsWith(`${key}=`));
    return line ? line.slice(key.length + 1).trim() : "";
  } catch { return ""; }
};
const BACKEND_ORIGIN = process.env.QA_BACKEND_ORIGIN || readEnvValue(".env.backend-preview", "VITE_PUBLIC_API_BASE_URL");
const BACKEND_API = `${BACKEND_ORIGIN.replace(/\/$/, "")}/api/v1/public`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class Blocked extends Error {}
const expect = (condition, message) => { if (!condition) throw new Error(message); };

/* Máy chủ ------------------------------------------------------------------ */

const ping = (url) => new Promise((resolve) => {
  const request = http.get(url, (response) => { response.resume(); resolve(response.statusCode ?? 0); });
  request.on("error", () => resolve(0));
  request.setTimeout(2000, () => { request.destroy(); resolve(0); });
});

const waitHttp = async (url, timeoutMs = 90_000) => {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const status = await ping(url);
    if (status >= 200 && status < 500) return;
    await sleep(400);
  }
  throw new Error(`Máy chủ không lên: ${url}`);
};

// Gọi thẳng Vite bằng Node: chạy được trên cả Linux lẫn Windows, và tắt đúng tiến trình mình mở.
const VITE = path.join(ROOT, "node_modules", "vite", "bin", "vite.js");

const startVite = async (mode, port, env = {}) => {
  const child = spawn(process.execPath, [VITE, "--mode", mode, "--port", String(port), "--strictPort", "--host", "127.0.0.1"], {
    cwd: ROOT, env: { ...process.env, ...env }, stdio: "ignore",
  });
  const origin = `http://127.0.0.1:${port}`;
  await waitHttp(`${origin}/home`);
  return { origin, alive: () => child.exitCode === null && child.signalCode === null, stop: () => { child.kill(); } };
};

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".ttf": "font/ttf", ".ico": "image/x-icon" };

/** Bản build chạy dưới /zapps/<APP_ID>/ như trong Zalo (ZMPRouter đặt basename theo APP_ID). */
const DIST_BASE = "/zapps/qa";
/** Tệp đóng gói nằm ở địa chỉ khác với trang, như h5.zadn.vn/zapps/<app>/<bản>/ của Zalo. */
const DIST_FILES = "/zadn/zapps/qa/1";

/** Build bản thật (máy chủ mẫu, không trễ giả) rồi phục vụ tĩnh có gzip như CDN/Zalo. */
const startDist = async (port) => {
  const outDir = path.join(TMP, "dist");
  // Không dùng bản đồng bộ: build giữa chừng sẽ làm đứng các ca đang chạy song song.
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [VITE, "build", "--mode", "order-preview", "--outDir", outDir, "--emptyOutDir", "--logLevel", "error"], {
      cwd: ROOT, env: { ...process.env, VITE_DEV_MOCK_LATENCY_MS: "0" }, stdio: "ignore",
    });
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`vite build thoát với mã ${code}`))));
  });
  const server = http.createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, "http://x").pathname);
    // Như Zalo thật: đường dẫn của trang luôn trả khung trang (hoặc 404 nếu hỏi tệp), tệp chỉ có ở DIST_FILES.
    const inFiles = pathname.startsWith(`${DIST_FILES}/`);
    const file = inFiles ? path.join(outDir, pathname.slice(DIST_FILES.length)) : path.join(outDir, "index.html");
    const found = inFiles ? file.startsWith(outDir) && fs.existsSync(file) && !fs.statSync(file).isDirectory() : !/\.(webp|png|svg|js|css|json|woff2?|ttf|ico)$/.test(pathname);
    if (!found) { response.writeHead(404); response.end(); return; }
    const body = inFiles ? fs.readFileSync(file) : Buffer.from(fs.readFileSync(file, "utf8").replace('lang="vi"', 'lang="en"').replaceAll('"./assets/', `"${DIST_FILES}/assets/`).replace(/<link rel="icon"[^>]*>/, ""));
    const type = MIME[path.extname(file)] ?? "application/octet-stream";
    const compress = /text|javascript|json|svg/.test(type);
    response.writeHead(200, { "Content-Type": type, ...(compress ? { "Content-Encoding": "gzip" } : {}), "Cache-Control": "no-store" });
    response.end(compress ? zlib.gzipSync(body) : body);
  });
  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  return { origin: `http://127.0.0.1:${port}`, base: DIST_BASE, appId: DIST_BASE.split("/").pop(), outDir, alive: () => server.listening, stop: () => server.close() };
};

/* Máy chủ DEV thật: chỉ đọc --------------------------------------------------- */

/** Gọi máy chủ DEV bằng curl (đã cấu hình proxy của máy). Trả { status, headers, body, json, ms }. */
/** Dựng tham số curl cho một lần gọi máy chủ DEV thật. */
const curlArgs = (pathAndQuery, { method = "GET", headers = {}, body = null, timeout = 25 } = {}) => {
  const headerFile = path.join(TMP, `h-${Date.now()}-${Math.random().toString(36).slice(2)}.txt`);
  const args = ["-s", "-m", String(timeout), "-X", method, "-D", headerFile, "-w", "\n%{http_code} %{time_starttransfer}", "--compressed", "-H", "Accept: application/json"];
  Object.entries(headers).forEach(([key, value]) => args.push("-H", `${key}: ${value}`));
  if (body !== null) args.push("--data-binary", "@-"); // thân đi qua stdin: không vướng giới hạn độ dài dòng lệnh
  // curl trên Windows gửi chữ có dấu bằng bảng mã của máy, không phải UTF-8: mã hóa sẵn phần đó, phần còn lại giữ nguyên văn.
  args.push(`${BACKEND_API}${pathAndQuery.replace(/[^\x00-\x7f]+/g, encodeURIComponent)}`);
  return { args, headerFile };
};

const parseCurl = (raw, headerFile, pathAndQuery) => {
  const cut = raw.lastIndexOf("\n");
  const [status, seconds] = raw.slice(cut + 1).trim().split(" ");
  const text = raw.slice(0, cut);
  const headerText = fs.existsSync(headerFile) ? fs.readFileSync(headerFile, "utf8") : "";
  // Proxy thêm một khối "200 Connection Established" ở đầu: lấy khối cuối.
  const lastBlock = headerText.trim().split(/\r?\n\r?\n/).pop() ?? "";
  const responseHeaders = {};
  lastBlock.split(/\r?\n/).slice(1).forEach((line) => {
    const index = line.indexOf(":");
    if (index > 0) {
      const key = line.slice(0, index).trim().toLowerCase();
      responseHeaders[key] = responseHeaders[key] ? `${responseHeaders[key]}, ${line.slice(index + 1).trim()}` : line.slice(index + 1).trim();
    }
  });
  let json = null;
  try { json = JSON.parse(text); } catch { /* không phải JSON */ }
  if (Number(status) === 0) throw new Blocked(`Máy chủ DEV không phản hồi: ${pathAndQuery}`);
  return { status: Number(status), headers: responseHeaders, body: text, json, ms: Math.round(Number(seconds) * 1000) };
};

/** Gọi đồng bộ: chỉ dùng lúc nạp dữ liệu mẫu trước khi mở trình duyệt. */
const backendSync = (pathAndQuery, options = {}) => {
  const { args, headerFile } = curlArgs(pathAndQuery, options);
  let raw;
  try { raw = execFileSync("curl", args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024, ...(options.body != null ? { input: options.body } : {}) }); }
  catch (error) { throw new Blocked(`Không gọi được máy chủ DEV (${BACKEND_ORIGIN}): ${String(error.message).split("\n")[0]}`); }
  return parseCurl(raw, headerFile, pathAndQuery);
};

/** Gọi bất đồng bộ trong ca kiểm thử: không làm đứng các phiên trình duyệt đang chạy song song. */
const backend = (pathAndQuery, options = {}) => new Promise((resolve, reject) => {
  const { args, headerFile } = curlArgs(pathAndQuery, options);
  const child = spawn("curl", args, { stdio: ["pipe", "pipe", "ignore"] });
  const chunks = [];
  child.stdout.on("data", (chunk) => chunks.push(chunk));
  child.on("error", (error) => reject(new Blocked(`Không gọi được máy chủ DEV (${BACKEND_ORIGIN}): ${error.message}`)));
  child.on("close", () => {
    try { resolve(parseCurl(Buffer.concat(chunks).toString("utf8"), headerFile, pathAndQuery)); }
    catch (error) { reject(error); }
  });
  child.stdin.on("error", () => undefined);
  child.stdin.end(options.body ?? undefined);
});

let fixtureCache = null;
/** Dữ liệu thật của máy chủ DEV (GET) để app chế độ http hiển thị đúng dữ liệu thật. */
const loadFixtures = () => {
  if (fixtureCache) return fixtureCache;
  const get = (p) => {
    const response = backendSync(p);
    if (response.status !== 200 || !response.json?.success) throw new Blocked(`Máy chủ DEV trả ${response.status} cho ${p}`);
    return response.json;
  };
  const products = get("/products?limit=20");
  const first = products.data.items[0];
  fixtureCache = {
    config: get("/config"),
    health: get("/health/version"),
    home: get("/home"),
    categories: get("/categories"),
    products,
    facets: get("/facets"),
    options: get("/fulfillment-options"),
    detail: get(`/products/${encodeURIComponent(first.slug)}`),
    related: get(`/products/${encodeURIComponent(first.slug)}/related`),
    slug: first.slug,
  };
  return fixtureCache;
};

/* Trình duyệt ---------------------------------------------------------------- */

const ADDRESS_FIXTURE = {
  provinces: [{ code: "01", name: "Thành phố Hà Nội" }, { code: "79", name: "Thành phố Hồ Chí Minh" }, { code: "48", name: "Thành phố Đà Nẵng" }],
  communes: [{ code: "00004", name: "Phường Ba Đình" }, { code: "00008", name: "Phường Ngọc Hà" }, { code: "00070", name: "Phường Hoàn Kiếm" }],
};

const envelope = (data, meta = {}) => ({ success: true, message: "OK", data, meta: { request_id: `qa-${Date.now()}`, ...meta }, error_code: null, errors: null });
const failure = (errorCode, message = "Lỗi giả lập", errors = null, meta = {}) => ({ success: false, message, data: null, meta: { request_id: `qa-${Date.now()}`, ...meta }, error_code: errorCode, errors });

/**
 * Máy chủ giả cho chế độ http. `handlers` là danh sách { test(call), reply(call) }
 * xét trước mặc định; reply trả { status, json | body, headers, delayMs, abort }.
 */
const installFakeApi = async (context, { orders = true, handlers = [] } = {}) => {
  const fixtures = loadFixtures();
  const calls = [];
  const state = { ordersByKey: new Map(), created: 0, handlers: [...handlers] };
  const orderableCard = (item, index) => ({ ...item, price: 1_290_000 + index * 100_000, sku_id: item.id, pack_size: 4, unit: item.unit || "Chiếc" });
  const config = JSON.parse(JSON.stringify(fixtures.config));
  if (orders) config.data.feature_flags = { ...config.data.feature_flags, orders: true };
  const productPage = JSON.parse(JSON.stringify(fixtures.products));
  if (orders) productPage.data.items = productPage.data.items.map(orderableCard);
  const detail = JSON.parse(JSON.stringify(fixtures.detail));
  // Dữ liệu thật hiện chỉ có một quy cách mặc định chưa có giá/tồn: bản giả lập coi là sản phẩm đơn để đặt được.
  if (orders) Object.assign(detail.data, { price: 1_290_000, sku_id: detail.data.id, pack_size: 4, variants: [] });

  const defaults = (call) => {
    const { method, route, query } = call;
    if (method === "GET") {
      if (route === "/config") return { json: config };
      if (route === "/health/version") return { json: fixtures.health };
      if (route === "/home") return { json: fixtures.home };
      if (route === "/categories") return { json: fixtures.categories };
      if (route === "/facets") return { json: fixtures.facets };
      if (route === "/fulfillment-options") return { json: fixtures.options };
      if (route === "/products" && query.has("ids[]")) {
        const ids = query.getAll("ids[]");
        const items = productPage.data.items.filter((item) => ids.includes(item.id));
        return { json: envelope({ items, missing_ids: ids.filter((id) => !items.some((item) => item.id === id)) }) };
      }
      if (route === "/products") return { json: productPage };
      if (route === `/products/${fixtures.slug}`) return { json: detail };
      if (route === `/products/${fixtures.slug}/related`) return { json: fixtures.related };
      const bySlug = productPage.data.items.find((item) => route === `/products/${item.slug}`);
      if (bySlug) return { json: envelope({ ...detail.data, ...bySlug }) };
      if (/^\/products\/[^/]+\/related$/.test(route)) return { json: envelope({ items: [], page_info: { limit: 20, has_more: false, next_cursor: null } }) };
    }
    if (method === "POST" && route === "/orders") {
      const key = call.headers["idempotency-key"];
      if (!key) return { status: 428, json: failure("IDEMPOTENCY_KEY_REQUIRED") };
      const previous = state.ordersByKey.get(key);
      if (previous) return previous.body === call.body ? { status: 200, json: { ...previous.json, meta: { ...previous.json.meta, idempotent_replay: true } } } : { status: 409, json: failure("IDEMPOTENCY_CONFLICT") };
      const input = JSON.parse(call.body);
      const subtotal = input.items.reduce((sum, item) => sum + (productPage.data.items.find((card) => card.id === item.product_id)?.price ?? 0) * item.quantity, 0);
      const fee = input.fulfillment_method === "DELIVERY" && subtotal < fixtures.options.data.free_shipping_from ? fixtures.options.data.shipping_fee : 0;
      state.created += 1;
      const json = envelope({
        order_id: `00000000-0000-4000-8000-${String(state.created).padStart(12, "0")}`, code: `PV-QA-${String(state.created).padStart(5, "0")}`, status: "NEW",
        fulfillment_method: input.fulfillment_method, requested_date: input.requested_date, time_slot: input.time_slot, subtotal, shipping_fee: fee, total: subtotal + fee,
        has_unpriced_items: false, created_at: new Date().toISOString(),
      });
      state.ordersByKey.set(key, { body: call.body, json });
      return { status: 201, json };
    }
    return { status: 404, json: failure("RESOURCE_NOT_FOUND", "Không tìm thấy tài nguyên hoặc đường dẫn yêu cầu.") };
  };

  await context.route(/\/api\/v1\/public\//, async (routeHandle) => {
    const request = routeHandle.request();
    const url = new URL(request.url());
    const call = {
      method: request.method(), route: decodeURIComponent(url.pathname.split("/api/v1/public")[1] || "/"), query: url.searchParams, url: request.url(),
      headers: request.headers(), body: request.postData() ?? "", at: Date.now(),
    };
    calls.push(call);
    const custom = state.handlers.find((handler) => handler.test(call));
    const reply = (custom ? await custom.reply(call, defaults) : null) ?? defaults(call);
    if (reply.delayMs) await sleep(reply.delayMs);
    if (reply.abort) { await routeHandle.abort("failed").catch(() => undefined); return; }
    await routeHandle.fulfill({
      status: reply.status ?? 200,
      headers: { "Content-Type": reply.contentType ?? "application/json", ...(reply.headers ?? {}) },
      body: reply.body ?? JSON.stringify(reply.json),
    }).catch(() => undefined);
  });
  return { calls, state, fixtures, on: (test, reply) => state.handlers.unshift({ test, reply }), envelope, failure };
};

/** Máy đang bận (`--slow=2`): chỉ nới thời gian CHỜ, không nới ngưỡng đo của ca hiệu năng. */
const SLOW = Number(process.argv.find((arg) => arg.startsWith("--slow="))?.split("=")[1] ?? 1);

/** Chạy một ca trên nhiều khổ màn: cùng lúc cho nhanh, hoặc lần lượt khi máy đang bận (mỗi cửa sổ tốn vài trăm MB). */
const eachScreen = async (screens, check) => {
  if (SLOW <= 1) { await Promise.all(screens.map(check)); return; }
  for (const screen of screens) await check(screen);
};

/** Mở một phiên trình duyệt sạch (bộ nhớ riêng) trên máy chủ `server`. */
const openSession = async (browser, server, options = {}) => {
  const width = options.width ?? 390;
  const context = await browser.newContext({
    viewport: { width, height: options.height ?? (width > 600 ? 1024 : 844) },
    isMobile: options.mobile ?? true, hasTouch: options.mobile ?? true, deviceScaleFactor: options.deviceScaleFactor ?? 1,
    locale: "vi-VN", timezoneId: options.timezone ?? "Asia/Ho_Chi_Minh",
    colorScheme: options.colorScheme ?? "light", reducedMotion: options.reducedMotion ?? "no-preference",
    ...(options.storageState ? { storageState: options.storageState } : {}),
    ...(options.userAgent ? { userAgent: options.userAgent } : {}),
  });
  // Kín mạng: không gọi ra ngoài. Ảnh ngoài bị chặn (thử luôn ảnh lỗi), danh mục hành chính dùng dữ liệu cố định.
  await context.route(/^https?:\/\/(?!127\.0\.0\.1[:/])/, (route) => route.abort());
  if (!options.addressKitDown) {
    await context.route(/\/address-kit-proxy\//, (route) => route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify(route.request().url().includes("/communes") ? { communes: ADDRESS_FIXTURE.communes } : { provinces: ADDRESS_FIXTURE.provinces }),
    }));
  } else {
    await context.route(/\/address-kit-proxy\//, (route) => route.fulfill({ status: 503, body: "down" }));
  }
  if (server.appId) await context.addInitScript((appId) => { window.APP_ID = appId; }, server.appId);
  if (options.initScript) await context.addInitScript(options.initScript);
  // Máy chủ chưa công bố số lượng còn (đúng như máy chủ thật hiện nay): giới hạn chỉ còn là mức 9.999 của app.
  if (options.stockUnknown) await context.route(/\/src\/services\/public-api\.ts/, async (route) => {
    const response = await route.fetch();
    const code = await response.text();
    const next = code.replace(/stock_quantity: DEV_PREVIEW_STOCK\[content\.model\]/g, "stock_quantity: undefined");
    if (next === code) throw new Error("Không gỡ được số lượng mẫu khỏi public-api.ts");
    await route.fulfill({ response, body: next });
  });
  const api = options.fakeApi ? await installFakeApi(context, options.fakeApi === true ? {} : options.fakeApi) : null;
  const page = await context.newPage();
  page.setDefaultTimeout(30_000 * SLOW);
  const pageErrors = [];
  const consoleMessages = [];
  page.on("pageerror", (error) => pageErrors.push(String(error.message)));
  page.on("console", (message) => consoleMessages.push({ type: message.type(), text: message.text() }));
  page.on("dialog", (dialog) => { pageErrors.push(`dialog: ${dialog.message()}`); void dialog.dismiss().catch(() => undefined); });

  const session = {
    context, page, api, origin: server.origin, pageErrors, consoleMessages,
    url: (route) => server.origin + (server.base ?? "") + route,
    /** Lỗi console thật (bỏ lỗi tải ảnh ngoài bị chặn có chủ đích). */
    realConsoleErrors: () => consoleMessages.filter((message) => message.type === "error" && !/Failed to load resource|net::ERR_|ERR_FAILED/.test(message.text)).map((message) => message.text),
    async go(route, waitMs = 0) {
      await page.goto(session.url(route), { waitUntil: "domcontentloaded", timeout: 60_000 });
      await session.settle();
      if (waitMs) await page.waitForTimeout(waitMs);
    },
    /** Chờ app dựng xong và hết khung chờ tải. */
    async settle(timeout = 15_000 * SLOW) {
      await page.waitForSelector(".hn-shell, .hn-page, .route-loading", { timeout }).catch((error) => {
        // Trang trắng: nói luôn trình duyệt báo gì, để phân biệt lỗi app với máy hết tài nguyên.
        const seen = [...pageErrors, ...consoleMessages.filter((message) => message.type === "error").map((message) => message.text)].slice(-4).join(" | ");
        throw new Error(`Trang trắng ở ${page.url()}: ${seen || "không có lỗi nào"} (${error.message.split("\n")[0]})`);
      });
      await page.waitForFunction(() => !document.querySelector('.route-loading, .wait, .home-stage__skeleton, [aria-busy="true"]:not(button)'), null, { timeout }).catch(() => undefined);
      await page.waitForTimeout(250);
    },
    scrollTo: (y) => page.evaluate((top) => document.querySelector(".hn-page")?.scrollTo(0, top), y),
    storage: (key) => page.evaluate((name) => window.localStorage.getItem(name), key),
    json: async (key) => { try { return JSON.parse(await session.storage(key)); } catch { return null; } },
    cartLines: async () => (await session.json("hn-order-cart-v1"))?.lines ?? [],
    history: async () => (await session.json("hn-order-history-v1"))?.entries ?? [],
    /** "Cơ sở dữ liệu" của máy chủ mẫu (đơn, khóa chống trùng, yêu cầu). */
    mockServer: async () => (await session.json("hn-dev-mock-commerce-v1")) ?? { orders: [], orderKeys: {}, cancelKeys: {}, quoteKeys: {}, quotes: [] },
    text: (selector) => page.locator(selector).first().innerText(),
    screenshot: (file) => page.screenshot({ path: file }).catch(() => undefined),
    close: () => context.close(),
  };
  return session;
};

/* Luồng dùng chung (máy chủ mẫu) --------------------------------------------- */

/** Tấm trượt mở, đóng xong và bắt đầu nhận chạm (bottom-sheet.tsx: TAP_GUARD_MS, EXIT_MS 300ms). */
const SHEET_MS = 450;

const flows = {
  /** Chọn ô radio/checkbox bằng cách chạm vào nhãn của nó (ô gốc bị ẩn sau thẻ tùy biến). */
  async pick(page, selector) {
    const input = page.locator(selector).first();
    if (await input.isChecked()) return;
    await page.locator(`label:has(${selector})`).first().click();
    if (!(await input.isChecked())) await input.evaluate((element) => element.click());
  },
  async addFirstInStock(session, count = 1) {
    await session.go("/products");
    const buttons = session.page.locator(".order-add-button:not(.order-add-button--preorder)");
    await buttons.first().waitFor({ timeout: 10_000 });
    const inCart = () => Number.parseInt(document.querySelector(".tab-bar__badge")?.textContent ?? "0", 10) || 0;
    for (let index = 0; index < count; index += 1) {
      const before = await session.page.evaluate(inCart);
      await buttons.first().click();
      // Xác nhận món đã vào giỏ ngay tại đây: nếu cú bấm trượt thì ca hỏng với lý do rõ, không mơ hồ ở bước sau.
      await session.page.waitForFunction(`(${inCart})() > ${before}`, null, { timeout: 5000 })
        .catch(() => { throw new Error(`Bấm "Thêm vào giỏ" lần ${index + 1} nhưng số trong giỏ không tăng (vẫn ${before})`); });
      await session.page.waitForTimeout(350);
    }
  },
  /** Thêm đúng một sản phẩm theo slug với số lượng cho trước (từ trang chi tiết). */
  async addBySlug(session, slug, quantity = 1) {
    const { page } = session;
    await session.go(`/products/${slug}`);
    await page.waitForSelector(".order-detail-purchase", { timeout: 12_000 });
    if (quantity !== 1) {
      const input = page.locator('.detail-template__conversion .order-quantity input').first();
      await input.fill(String(quantity));
      await input.press("Enter");
      await page.waitForTimeout(250);
    }
    await page.locator(".order-sticky-buy__add").click();
    await page.waitForTimeout(500);
  },
  /** Đặt hàng nằm gọn trong màn Giỏ hàng; người nhận và địa chỉ ở tấm "Thông tin nhận hàng". */
  async openCheckout(session) {
    await session.go("/cart");
    await flows.openRecipient(session.page);
  },
  /** Mở tấm "Thông tin nhận hàng" nếu chưa mở. */
  async openRecipient(page) {
    if (await page.locator("#order-full_name, .recipient-card").count()) return;
    await page.waitForSelector(".order-row--recipient", { timeout: 20_000 });
    await page.locator(".order-row--recipient").click();
    await page.waitForSelector("#order-full_name, .recipient-card", { timeout: 10_000 });
    await page.waitForTimeout(SHEET_MS);
  },
  /** Bấm nút xác nhận của tấm đang mở; tấm đóng khi thông tin hợp lệ. */
  async saveSheet(page) {
    if (!(await page.locator(".order-form-sheet:not(.is-closing)").count())) return;
    await page.locator(".order-form-sheet .hn-sheet__foot .order-button").click();
    await page.waitForTimeout(SHEET_MS);
  },
  /** Tên và SĐT đã có sẵn thì gói thành thẻ; bấm "Sửa" để mở lại hai ô nhập. */
  async editRecipient(page) {
    await flows.openRecipient(page);
    await page.waitForSelector("#order-full_name, .recipient-card", { timeout: 10_000 });
    if (!(await page.locator("#order-full_name").count())) await page.locator('.recipient-card [aria-label="Sửa người nhận"]').click();
    await page.waitForSelector("#order-full_name", { timeout: 5000 });
  },
  /** Mở tấm chọn mã, gõ mã rồi bấm Áp dụng; trả câu báo lỗi (tấm vẫn mở) hoặc null khi mã đã dùng cho đơn. */
  async applyVoucher(page, code) {
    if (!(await page.locator(".voucher-sheet").count())) await page.locator(".voucher-row").first().click();
    await page.waitForSelector('.voucher-sheet__list[aria-busy="false"]', { timeout: 10_000 });
    await page.waitForTimeout(SHEET_MS);
    await page.fill('input[aria-label="Nhập mã giảm giá"]', code);
    await page.locator('.voucher-sheet__form button[type="submit"]').click();
    // Mã đúng thì tấm tự đóng và dòng "Mã giảm giá" đổi thành mã vừa gõ; mã sai thì tấm mở nguyên kèm lý do.
    const outcome = await page.waitForFunction((code) => {
      const error = document.querySelector("#voucher-sheet-error")?.textContent.trim();
      if (error) return { error };
      return !document.querySelector(".voucher-sheet") && document.querySelector(".voucher-row.is-applied b")?.textContent === code ? { error: null } : false;
    }, code.toUpperCase(), { timeout: 8000 }).then((handle) => handle.jsonValue());
    return outcome.error;
  },
  async fillRecipient(session, { name = "Nguyễn Văn An", phone = "0901234567", method = "PICKUP" } = {}) {
    const { page } = session;
    await flows.editRecipient(page);
    await page.fill("#order-full_name", name);
    await page.fill("#order-phone", phone);
    await flows.pick(page, `input[name="fulfillment_method"][value="${method}"]`);
    await page.waitForTimeout(300);
    if (method === "PICKUP" && await page.locator('input[name="pickup_point_id"]').count()) await flows.pick(page, 'input[name="pickup_point_id"]');
  },
  /** Ghi chú nằm trong tấm "Thời gian nhận"; tấm người nhận đang mở thì lưu lại trước. */
  async openTime(page) {
    await flows.saveSheet(page);
    await page.locator(".order-row--time").click();
    await page.waitForSelector("#order-note", { timeout: 10_000 });
    await page.waitForTimeout(SHEET_MS);
  },
  async fillNote(session, note) {
    await flows.openTime(session.page);
    await session.page.fill("#order-note", note);
    await flows.saveSheet(session.page);
  },
  async fillDelivery(session, street = "12 Lê Lợi") {
    const { page } = session;
    await flows.openRecipient(page);
    await flows.pick(page, 'input[name="fulfillment_method"][value="DELIVERY"]');
    await page.waitForTimeout(400);
    if (await page.locator("button#order-province_code").count()) {
      await flows.pickPlace(page, "#order-province_code");
      if (await page.locator("button#order-ward_name").count()) {
        await flows.pickPlace(page, "#order-ward_name");
      } else {
        await page.fill("input#order-ward_name", "Phường Ba Đình");
      }
      await page.fill("#order-address", street);
    } else {
      await page.fill("#order-address", `${street}, Phường Ba Đình, Hà Nội`);
    }
  },
  /** Mở tấm chọn tỉnh hoặc phường, chọn dòng thứ `index` rồi chờ tấm đóng hẳn. */
  async pickPlace(page, field, index = 0) {
    await page.click(`button${field}`);
    await page.waitForSelector(".location-sheet__list button", { timeout: 10_000 });
    await page.waitForTimeout(SHEET_MS);
    await page.locator(".location-sheet__list button").nth(index).click();
    await page.waitForTimeout(SHEET_MS);
  },
  /** Lưu thông tin nhận hàng để về lại màn giỏ, nơi có tóm tắt đơn và nút "Đặt hàng". */
  async review(session) {
    await flows.saveSheet(session.page);
    await session.page.waitForTimeout(400);
  },
  /**
   * Cuộn tới phần tử rồi chờ nó đứng yên và hiện rõ. Thẻ nội dung của app hiện dần và
   * trượt lên 26px khi cuộn tới (use-scroll-reveal); bấm ngay lúc đó có thể trượt mục tiêu nhỏ.
   */
  async steady(page, selector, { quietMs = 300, timeout = 5000 } = {}) {
    await page.locator(selector).first().scrollIntoViewIfNeeded();
    await page.evaluate(({ selector, quietMs, timeout }) => new Promise((resolve) => {
      const started = performance.now();
      let last = "";
      let since = started;
      const read = () => {
        const element = document.querySelector(selector);
        if (!element) return "";
        const box = element.getBoundingClientRect();
        let opacity = 1;
        let hidden = false;
        for (let node = element; node; node = node.parentElement) { const style = getComputedStyle(node); opacity *= Number(style.opacity); if (style.visibility === "hidden") hidden = true; }
        return `${Math.round(box.top)}:${Math.round(box.left)}:${opacity.toFixed(2)}:${hidden}`;
      };
      const tick = () => {
        const now = performance.now();
        const current = read();
        if (current !== last) { last = current; since = now; }
        if ((current.endsWith(":1.00:false") && now - since >= quietMs) || now - started > timeout) resolve();
        else requestAnimationFrame(tick);
      };
      tick();
    }), { selector, quietMs, timeout });
  },
  /** Tick đồng ý rồi đặt hàng; trả mã đơn khi màn thành công hiện. */
  async placeOrder(session, { expectSuccess = true } = {}) {
    const { page } = session;
    await flows.steady(page, ".order-acknowledge input");
    await page.locator(".order-acknowledge input").check();
    await page.getByRole("button", { name: /^Đặt hàng/ }).click({ noWaitAfter: true });
    if (!expectSuccess) return null;
    return flows.orderCode(page, 15_000);
  },
  /**
   * Chờ màn thành công và đọc mã đơn từ đúng phần tử chứa mã. Không dùng innerText (rỗng khi
   * thẻ còn đang hiện dần) hay textContent của cả khối (dính chữ của dòng liền sau).
   */
  async orderCode(page, timeout = 15_000) {
    const handle = await page.waitForFunction(() => { const code = document.querySelector(".order-success__meta b")?.textContent?.trim() ?? ""; return /^PV-[A-Z0-9-]+$/.test(code) ? code : false; }, null, { timeout });
    return handle.jsonValue();
  },
  /** Câu báo đơn chưa gửi được, đứng ngay trên nút đặt hàng ở đáy màn. */
  async failure(page, timeout = 25_000) {
    const note = page.locator(".order-sticky-bar .order-stop:not(.order-stop--info)");
    await note.waitFor({ timeout });
    return note.innerText();
  },
  /** Gửi hỏng thì chính nút đặt hàng đổi thành "Thử lại". */
  async retryOrder(page) {
    await page.locator(".order-sticky-bar .order-place", { hasText: "Thử lại" }).click();
  },
  /** Mở chi tiết một đơn như khách quay lại sau: tra cứu bằng mã đơn + số điện thoại. */
  async openOrder(session, code, phone = "0901234567") {
    const { page } = session;
    await session.go(`/orders/${code}`, 500);
    // Đường dẫn đã có mã đơn nên app chỉ hỏi số điện thoại.
    if (await page.locator("#lookup-phone").count()) {
      await page.fill("#lookup-phone", phone);
      await page.getByRole("button", { name: "Xem đơn hàng" }).click();
    }
    await page.waitForSelector(".order-status-card", { timeout: 12_000 });
    await session.settle();
  },
  /** Đặt một đơn nhận tại cửa hàng từ đầu tới màn thành công; trả mã đơn. */
  async orderPickup(session) {
    await flows.addFirstInStock(session);
    await flows.openCheckout(session);
    await flows.fillRecipient(session);
    await flows.review(session);
    return flows.placeOrder(session);
  },
};

/** Đọc số tiền "1.290.000 ₫" thành số nguyên đồng. */
const money = (text) => { const digits = String(text ?? "").replace(/[^\d]/g, ""); return digits ? Number(digits) : null; };

/* Đo đạc ---------------------------------------------------------------------- */

const measure = {
  overflowX: (page) => page.evaluate(() => {
    const root = document.documentElement;
    const scroller = document.querySelector(".hn-page");
    return Math.max(root.scrollWidth - window.innerWidth, scroller ? scroller.scrollWidth - scroller.clientWidth : 0);
  }),
  /** Phần tử tại tâm của `selector` có đúng là nó (không bị thanh dính che). */
  isTopmost: (page, selector) => page.evaluate((query) => {
    const element = document.querySelector(query);
    if (!element) return null;
    const box = element.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return { visible: box.top >= 0 && box.bottom <= window.innerHeight, topmost: hit === element || element.contains(hit) || Boolean(hit && hit.contains(element)), top: Math.round(box.top), bottom: Math.round(box.bottom), height: window.innerHeight };
  }, selector),
};

module.exports = { eachScreen, ROOT, TMP, PORTS, MOCK_LATENCY_MS, BACKEND_ORIGIN, BACKEND_API, chromium, sleep, expect, Blocked, startVite, startDist, backend, loadFixtures, openSession, installFakeApi, flows, measure, money, envelope, failure, fs, path, zlib, execFileSync };
