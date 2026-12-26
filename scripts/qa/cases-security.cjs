/* Lớp 6: Security (OWASP). */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { ROOT, expect, flows, backend, Blocked } = require("./lib.cjs");

/** npm trên Windows là npm.cmd, Node không chạy thẳng được: gọi tệp npm-cli.js đi kèm Node. */
const NPM_CLI = path.join(path.dirname(process.execPath), "node_modules", "npm", "bin", "npm-cli.js");
const runNpm = (npmArgs, options) => (process.platform === "win32" ? execFileSync(process.execPath, [NPM_CLI, ...npmArgs], options) : execFileSync("npm", npmArgs, options));

const L = "Security";
const XSS = ["<img src=x onerror=\"window.__xss=1\">", "<script>window.__xss=1</script>", "\"><svg onload=window.__xss=1>", "javascript:window.__xss=1"];
const xssFired = (session) => session.page.evaluate(() => Boolean(window.__xss) || Boolean(document.querySelector(".hn-shell img[onerror], .hn-shell svg[onload], .hn-shell script")));
const walk = (dir, out = []) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(file, out); else out.push(file);
  }
  return out;
};

module.exports = [
  {
    id: "TC_SEC_001", layer: L, kind: "Negative", env: "mock", name: "XSS phản chiếu qua ô tìm kiếm và tham số URL",
    pre: `4 chuỗi tấn công: ${XSS.map((item) => item.replace(/</g, "&lt;").replace(/\|/g, "/")).join(" , ")}`, steps: "1. Mở /products?q=<chuỗi> và /search?q=<chuỗi><br>2. Gõ chuỗi vào ô tìm kiếm",
    expected: "Chuỗi hiện ra như chữ thường; không thẻ script/img nào được tạo; mã không chạy.",
    run: async (t) => {
      const session = await t.open();
      for (const payload of XSS) {
        for (const route of [`/products?q=${encodeURIComponent(payload)}`, `/search?q=${encodeURIComponent(payload)}`, `/products?category=${encodeURIComponent(payload)}&sort=${encodeURIComponent(payload)}`]) {
          await session.go(route, 500);
          expect(!(await xssFired(session)), `Mã chạy với ${route}`);
        }
      }
      await session.go("/search", 300);
      await session.page.locator('input[type="search"]:visible').first().fill(XSS[0]);
      await session.page.waitForTimeout(1200);
      expect(!(await xssFired(session)), "Mã chạy khi gõ vào ô tìm kiếm");
      expect((await session.text(".hn-content")).includes("onerror"), "Từ khóa không được hiện lại dạng chữ");
      return `${XSS.length} chuỗi × 3 đường dẫn + ô tìm kiếm: hiện dạng chữ, không chạy mã`;
    },
  },
  {
    id: "TC_SEC_002", layer: L, kind: "Negative", env: "http", name: "XSS lưu trữ qua dữ liệu máy chủ (tên, mô tả, thông số, ảnh)",
    pre: "Máy chủ trả sản phẩm có tên/mô tả/thông số chứa mã độc, URL ảnh dạng javascript:.", steps: "1. Mở danh sách, chi tiết, thêm vào giỏ, mở giỏ",
    expected: "Mọi nơi hiện dạng chữ; không có thuộc tính onerror/onload, không có href/src javascript:.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true });
      const poison = (item) => ({ ...item, name: `Khoan ${XSS[0]}`, short_description: XSS[1], description: `${XSS[2]} mô tả`, model: XSS[0], brand: item.brand ? { ...item.brand, display_name: XSS[0] } : item.brand,
        specifications: [{ code: "x", label: XSS[0], value: XSS[1] }], features: [XSS[2]], images: [{ url: "javascript:window.__xss=1", alt: XSS[0] }] });
      session.api.on((call) => call.method === "GET" && /^\/products/.test(call.route), (call, defaults) => {
        const reply = defaults(call);
        if (reply.status === 404 || !reply.json?.data) return reply;
        const data = reply.json.data.items ? { ...reply.json.data, items: reply.json.data.items.map(poison) } : poison(reply.json.data);
        return { json: { ...reply.json, data } };
      });
      await session.go("/products", 600);
      expect(!(await xssFired(session)), "Mã chạy ở danh sách");
      await session.page.locator(".product-card__link").first().click();
      await session.page.waitForSelector(".order-detail-purchase", { timeout: 12_000 });
      await session.settle();
      expect(!(await xssFired(session)), "Mã chạy ở trang chi tiết");
      await session.page.locator(".order-sticky-buy__add").click();
      await session.go("/cart", 600);
      const bad = await session.page.evaluate(() => [...document.querySelectorAll("[href^='javascript:' i], [src^='javascript:' i]")].length);
      expect(!(await xssFired(session)) && bad === 0, `Giỏ hàng: ${bad} liên kết javascript:`);
      expect((await session.text(".hn-content")).includes("onerror"), "Tên độc hại không hiện dạng chữ trong giỏ");
      return "danh sách, chi tiết, giỏ: dữ liệu độc hại hiện dạng chữ, 0 liên kết javascript:";
    },
  },
  {
    id: "TC_SEC_003", layer: L, kind: "Negative", env: "mock", name: "XSS qua dữ liệu khách nhập (họ tên, địa chỉ, ghi chú)",
    pre: "Họ tên, địa chỉ, ghi chú chứa thẻ img/script.", steps: "1. Nhập dữ liệu độc hại vào từng ô rồi Lưu<br>2. Sửa lại cho đúng, đặt hàng<br>3. Xem màn thành công, chi tiết đơn",
    expected: "Họ tên tự bỏ mọi ký tự đặc biệt; địa chỉ và ghi chú báo lỗi rõ ràng, tấm không đóng, không gửi gì tới máy chủ; mã không chạy ở màn nào.",
    run: async (t) => {
      const session = await t.open();
      await flows.addFirstInStock(session);
      await flows.openCheckout(session);
      await flows.fillRecipient(session, { name: `An ${XSS[0]}`, method: "DELIVERY" });
      await flows.fillDelivery(session, `12 ${XSS[2]}`);
      await flows.review(session);
      const error = (field) => session.page.locator(`#order-${field}-error`).innerText().catch(() => null);
      const shown = { name: await session.page.inputValue("#order-full_name"), address: await error("address") };
      expect(/^[\p{L}\p{N} ]+$/u.test(shown.name) && shown.address && await session.page.locator(".order-form-sheet").count() === 1, `Dữ liệu độc hại lọt qua: ${JSON.stringify(shown)}`);
      await session.page.fill("#order-full_name", "Nguyễn Văn An");
      await session.page.fill("#order-address", "12 Lê Lợi");
      await flows.fillNote(session, XSS[1]);
      expect(await error("note"), "Ghi chú chứa thẻ script lọt qua");
      expect((await session.mockServer()).orders.length === 0, "Đã gửi đơn dù dữ liệu sai");
      await session.page.fill("#order-note", "Gọi trước & để ở bảo vệ");
      await flows.review(session);
      expect(!(await xssFired(session)), "Mã chạy ở màn giỏ");
      await flows.placeOrder(session);
      expect(!(await xssFired(session)), "Mã chạy ở màn thành công");
      const code = (await session.history())[0].code;
      await flows.openOrder(session, code);
      expect(!(await xssFired(session)), "Mã chạy ở chi tiết đơn");
      const order = (await session.mockServer()).orders.at(-1);
      expect(!/[<>]/.test(order.full_name + order.address + order.note), "Máy chủ vẫn nhận thẻ HTML");
      return `${code}: ô tên còn "${shown.name}"; địa chỉ "${shown.address}"; ghi chú bị chặn`;
    },
  },
  {
    id: "TC_SEC_004", layer: L, kind: "Negative", name: "Mã nguồn không dùng hàm chèn HTML/chạy chuỗi nguy hiểm",
    pre: "Thư mục src (trừ tệp kiểm thử).", steps: "1. Quét dangerouslySetInnerHTML, innerHTML =, outerHTML =, insertAdjacentHTML, document.write, eval(, new Function(",
    expected: "Không có lần dùng nào.",
    run: async () => {
      const files = walk(path.join(ROOT, "src")).filter((file) => /\.(ts|tsx)$/.test(file) && !/\.test\.tsx?$/.test(file));
      const pattern = /dangerouslySetInnerHTML|\.innerHTML\s*=|\.outerHTML\s*=|insertAdjacentHTML|document\.write\(|\beval\(|new Function\(/;
      const hits = files.flatMap((file) => fs.readFileSync(file, "utf8").split("\n").map((line, index) => pattern.test(line) && !/^\s*(\/\/|\*)/.test(line) ? `${path.relative(ROOT, file)}:${index + 1}` : null).filter(Boolean));
      expect(!hits.length, `Dùng hàm nguy hiểm tại: ${hits.join(", ")}`);
      return `${files.length} tệp nguồn: 0 lần dùng`;
    },
  },
  {
    id: "TC_SEC_005", layer: L, kind: "Negative", env: "http", name: "Không rò PII: URL, console, bộ nhớ máy",
    pre: "Đặt một đơn với họ tên, SĐT, địa chỉ; không tích lưu thông tin.", steps: "1. Đặt đơn<br>2. Quét mọi URL đã gọi, mọi dòng console, localStorage và sessionStorage",
    expected: "SĐT/họ tên/địa chỉ chỉ có trong thân POST /orders; không có trên URL, console hay bộ nhớ máy.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true });
      await flows.addFirstInStock(session);
      await flows.openCheckout(session);
      await flows.fillRecipient(session, { name: "Phạm Thị Bí Mật", phone: "0977123456", method: "DELIVERY" });
      await flows.fillDelivery(session, "99 Ngõ Kín");
      await flows.review(session);
      await flows.placeOrder(session);
      const secret = /0977123456|Bí Mật|Ngõ Kín/;
      const urls = session.api.calls.map((call) => decodeURIComponent(call.url));
      const storage = await session.page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage), document.cookie]));
      expect(!urls.some((url) => secret.test(url)), "PII trên URL");
      expect(!secret.test(JSON.stringify(session.consoleMessages)), "PII trong console");
      expect(!secret.test(storage), "PII trong bộ nhớ máy dù khách không chọn lưu");
      expect(secret.test(session.api.calls.find((call) => call.method === "POST" && call.route === "/orders").body), "Phép thử không hiệu lực: thân POST không có dữ liệu");
      return `${urls.length} URL, ${session.consoleMessages.length} dòng console, bộ nhớ máy: không có PII`;
    },
  },
  {
    id: "TC_SEC_006", layer: L, kind: "Negative", env: "mock", name: "IDOR: không xem được đơn người khác bằng cách đoán mã đơn",
    pre: "Đơn PV-900001, PV-900002 thuộc khách khác; máy này chưa từng đặt.", steps: "1. Mở thẳng /orders/PV-900001 và /orders/PV-900002<br>2. Mở /orders/PV-000001, /orders/../admin",
    expected: "Chỉ hiện form tra cứu (cần cả SĐT); không lộ tên, SĐT, địa chỉ, sản phẩm, tổng tiền.",
    run: async (t) => {
      const session = await t.open();
      for (const code of ["PV-900001", "PV-900002", "PV-000001", "..%2Fadmin"]) {
        await session.go(`/orders/${code}`, 900);
        const text = await session.text(".hn-content");
        expect(!/090\d{1}\s?\d{3}\s?\d{3}|Tiền hàng|Tổng tiền|Giao tận nơi|Lê Lợi|chiếc ×/.test(text), `${code}: lộ dữ liệu đơn "${text.slice(0, 160)}"`);
        expect(await session.page.locator("#lookup-phone").count() === 1 || /không tìm thấy|không tồn tại|không hợp lệ/i.test(text), `${code}: không yêu cầu SĐT`);
      }
      return "4 mã đơn đoán mò: chỉ hiện form tra cứu, không lộ dữ liệu";
    },
  },
  {
    id: "TC_SEC_007", layer: L, kind: "Negative", env: "dist", name: "Bản phát hành không chứa bí mật, source map hay địa chỉ nội bộ",
    pre: "Bản build production và các tệp .env trong kho mã.", steps: "1. Quét khóa riêng, token, JWT, mật khẩu, IP nội bộ trong bản build<br>2. Quét tên biến nhạy cảm trong .env*",
    expected: "Không có bí mật; .env chỉ chứa biến công khai VITE_*; không có tệp .map.",
    run: async (t) => {
      const files = walk(t.servers.dist.outDir);
      const secret = /-----BEGIN [A-Z ]*PRIVATE KEY|AKIA[0-9A-Z]{16}|sk_live_[0-9a-zA-Z]{10,}|eyJhbGciOi[\w-]{10,}\.[\w-]{10,}|xox[baprs]-[\w-]{10,}|(?:secret|api)[_-]?key["']?\s*[:=]\s*["'][\w-]{12,}["']|\b(?:10\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b/i;
      const hits = files.filter((file) => /\.(js|css|html|json)$/.test(file)).flatMap((file) => { const match = fs.readFileSync(file, "utf8").match(secret); return match ? [`${path.basename(file)}: ${match[0].slice(0, 30)}`] : []; });
      expect(!hits.length, `Nghi là bí mật: ${hits.join("; ")}`);
      expect(!files.some((file) => file.endsWith(".map")), "Có source map");
      // zmp-cli ghi mã đăng nhập vào .env trên máy triển khai: tệp đó không được nằm trong kho mã, giá trị không được lọt vào bản build.
      const tracked = execFileSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).split("\n");
      expect(!tracked.includes(".env"), ".env (chứa mã đăng nhập Zalo) đang nằm trong kho mã");
      const local = path.join(ROOT, ".env");
      const token = fs.existsSync(local) ? fs.readFileSync(local, "utf8").match(/^ZMP_TOKEN=["']?([^"'\s]+)/m)?.[1] : null;
      expect(!token || !files.some((file) => fs.readFileSync(file).includes(token)), "Mã đăng nhập Zalo lọt vào bản build");
      const envFiles = tracked.filter((name) => /^\.env/.test(name));
      const sensitive = envFiles.flatMap((name) => fs.readFileSync(path.join(ROOT, name), "utf8").split("\n").filter((line) => /^\s*[A-Z0-9_]*(SECRET|PASSWORD|PRIVATE|TOKEN|API_KEY)[A-Z0-9_]*\s*=\s*\S+/.test(line)).map((line) => `${name}: ${line.split("=")[0]}`));
      expect(!sensitive.length, `Biến nhạy cảm trong .env: ${sensitive.join(", ")}`);
      return `${files.length} tệp build + ${envFiles.length} tệp .env: không có bí mật, không có .map`;
    },
  },
  {
    id: "TC_SEC_008", layer: L, kind: "Negative", env: "mock", name: "Liên kết ngoài an toàn, không chuyển hướng mở (Open Redirect)",
    pre: "Các màn chính và các URL có tham số chuyển hướng giả.", steps: "1. Quét mọi thẻ a ở trang chủ, chi tiết, liên hệ, hướng dẫn<br>2. Mở /%5Cevil.example, /home?redirect=https://evil.example, /products?next=//evil.example",
    expected: "target=_blank luôn kèm rel noopener; không có href javascript:; app không rời khỏi tên miền của mình.",
    run: async (t) => {
      const session = await t.open();
      const bad = [];
      for (const route of ["/home", "/products/dev-preview-dczc02-26", "/contact", "/help"]) {
        await session.go(route, 500);
        bad.push(...await session.page.evaluate((at) => [...document.querySelectorAll("a")].filter((link) => /^javascript:/i.test(link.getAttribute("href") ?? "") || (link.target === "_blank" && !/noopener/.test(link.rel))).map((link) => `${at}: ${link.outerHTML.slice(0, 80)}`), route));
      }
      expect(!bad.length, `Liên kết không an toàn: ${bad.join(" | ")}`);
      for (const route of ["/%5Cevil.example", "/home?redirect=https://evil.example", "/products?next=//evil.example", "/home#//evil.example"]) {
        await session.go(route, 700);
        expect(new URL(session.page.url()).hostname === "127.0.0.1", `${route} → ${session.page.url()}`);
      }
      return "liên kết ngoài đều có rel noopener; 4 URL chuyển hướng giả không rời app";
    },
  },
  {
    id: "TC_SEC_009", layer: L, kind: "Positive", name: "Máy chủ DEV thật: header bảo mật và CORS theo danh sách cho phép",
    pre: "Máy chủ DEV thật, chỉ đọc.", steps: "1. GET /config với Origin của Zalo Mini App<br>2. GET /config với Origin lạ https://evil.example",
    expected: "Có HSTS, X-Content-Type-Options nosniff, X-Frame-Options; CORS chỉ cho nguồn Zalo, không trả * và không phản chiếu nguồn lạ.",
    run: async () => {
      const zalo = await backend("/config", { headers: { Origin: "https://h5.zdn.vn" } });
      const evil = await backend("/config", { headers: { Origin: "https://evil.example" } });
      const h = zalo.headers;
      expect(/max-age=\d{6,}/.test(h["strict-transport-security"] ?? ""), `HSTS: ${h["strict-transport-security"]}`);
      expect(h["x-content-type-options"] === "nosniff" && /DENY|SAMEORIGIN/i.test(h["x-frame-options"] ?? ""), `nosniff/frame: ${h["x-content-type-options"]} / ${h["x-frame-options"]}`);
      expect(h["access-control-allow-origin"] === "https://h5.zdn.vn", `CORS cho Zalo: ${h["access-control-allow-origin"]}`);
      const allowed = evil.headers["access-control-allow-origin"];
      expect(!allowed || (allowed !== "*" && allowed !== "https://evil.example"), `CORS cho nguồn lạ: ${allowed}`);
      return `HSTS ${h["strict-transport-security"]}; nosniff; X-Frame-Options ${h["x-frame-options"]}; nguồn lạ không được phép`;
    },
  },
  {
    id: "TC_SEC_010", layer: L, kind: "Negative", name: "Máy chủ DEV thật: SQL Injection và Path Traversal (chỉ đọc)",
    pre: "Các chuỗi: ' OR 1=1--, UNION SELECT, ; DROP TABLE, ../../etc/passwd, byte rỗng.", steps: "1. Đưa chuỗi vào q, category, slug<br>2. Đọc mã trạng thái và nội dung",
    expected: "Chỉ trả 200 (0 kết quả hoặc kết quả bình thường), 400 hoặc 404; không 500; không lộ thông báo SQL hay stack.",
    run: async () => {
      const payloads = ["' OR 1=1--", "\" OR \"\"=\"", "1; DROP TABLE products;--", "' UNION SELECT NULL,NULL,version()--", "%' AND SLEEP(5)--", "../../etc/passwd", "%00"];
      const seen = [];
      const baseline = (await backend("/products?limit=1&q=zzzzqa-khong-co")).ms;
      for (const payload of payloads) {
        for (const route of [`/products?limit=5&q=${encodeURIComponent(payload)}`, `/products?limit=5&category=${encodeURIComponent(payload)}`, `/products/${encodeURIComponent(payload)}`]) {
          const response = await backend(route);
          expect([200, 400, 404].includes(response.status), `${route}: ${response.status}`);
          expect(!/SQLSTATE|syntax error|ORA-\d|psql|mysql|Traceback|Exception|at [\w.]+\(|root:x:/i.test(response.body), `${route}: lộ lỗi nội bộ "${response.body.slice(0, 160)}"`);
          expect(response.ms < baseline + 4000, `${route}: chậm bất thường ${response.ms}ms (nghi SLEEP chạy)`);
          seen.push(response.status);
        }
      }
      return `${seen.length} yêu cầu: ${[...new Set(seen)].sort().join("/")}; không 500, không lộ lỗi SQL, không trễ bất thường`;
    },
  },
  {
    id: "TC_SEC_011", layer: L, kind: "Negative", owner: "Backend", name: "Máy chủ DEV thật: không lộ phiên bản phần mềm máy chủ",
    pre: "Máy chủ DEV thật.", steps: "1. Đọc header Server, X-Powered-By của một phản hồi bình thường và một phản hồi 404",
    expected: "Không có số phiên bản (ví dụ nginx/1.28.3) hay X-Powered-By.",
    run: async () => {
      const ok = await backend("/config");
      const missing = await backend("/khong-co-qa");
      const leaks = [ok, missing].flatMap((response) => [response.headers.server, response.headers["x-powered-by"]]).filter((value) => value && (/\d+\.\d+/.test(value) || /express|php|asp/i.test(value)));
      expect(!leaks.length, `Máy chủ lộ phiên bản: ${[...new Set(leaks)].join(", ")}. Cách sửa (DEV backend): thêm "server_tokens off;" vào khối http của nginx rồi reload.`);
      return "không lộ phiên bản";
    },
  },
  {
    id: "TC_SEC_012", layer: L, kind: "Negative", name: "Thư viện phụ thuộc không có lỗ hổng mức cao/nghiêm trọng",
    pre: "package-lock.json hiện tại, chỉ tính thư viện đi vào bản phát hành.", steps: "1. Chạy npm audit --omit=dev",
    expected: "0 lỗ hổng mức high/critical.",
    run: async () => {
      let raw;
      try { raw = runNpm(["audit", "--omit=dev", "--json"], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 120_000 }); }
      catch (error) { raw = error.stdout; }
      let report;
      try { report = JSON.parse(raw); } catch { throw new Blocked("Không gọi được kho npm để tra lỗ hổng từ môi trường này."); }
      if (!report.metadata) throw new Blocked(`npm audit không trả kết quả: ${String(report.message ?? report.error?.summary ?? "").slice(0, 120)}`);
      const count = report.metadata.vulnerabilities;
      const severe = Object.values(report.vulnerabilities ?? {}).filter((item) => ["high", "critical"].includes(item.severity)).map((item) => `${item.name} (${item.severity})`);
      expect(!severe.length, `Còn lỗ hổng mức cao: ${severe.join(", ")}`);
      return `high ${count.high}, critical ${count.critical}, moderate ${count.moderate}, low ${count.low}`;
    },
  },
  {
    id: "TC_SEC_016", layer: L, kind: "Negative", owner: "nâng cấp công cụ build", name: "Công cụ build/dev (không đi vào bản phát hành) không có lỗ hổng mức cao/nghiêm trọng ngoài ngoại lệ đã ghi nhận",
    pre: "Toàn bộ package-lock.json, tính cả devDependencies (zmp-cli, vite, vitest). Ngoại lệ có lý do nằm ở scripts/qa/audit-exceptions.json.", steps: "1. Chạy npm audit (không --omit=dev)<br>2. Lọc mức high/critical<br>3. Đối chiếu từng mục với danh sách ngoại lệ còn hiệu lực",
    expected: "Không còn lỗ hổng high/critical nào ngoài ngoại lệ đã ghi nhận; ngoại lệ tự hết hiệu lực khi gói gốc có bản mới.",
    run: async () => {
      let raw;
      try { raw = runNpm(["audit", "--json"], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 120_000, maxBuffer: 64 * 1024 * 1024 }); }
      catch (error) { raw = error.stdout; }
      let report;
      try { report = JSON.parse(raw); } catch { throw new Blocked("Không gọi được kho npm để tra lỗ hổng từ môi trường này."); }
      if (!report.metadata) throw new Blocked("npm audit không trả kết quả.");
      const count = report.metadata.vulnerabilities;
      const vulns = report.vulnerabilities ?? {};
      const isSerious = (name) => ["high", "critical"].includes(vulns[name]?.severity);
      // Gói thật sự mang cảnh báo (lá của chuỗi "via"), chỉ tính nhánh mức high/critical.
      const sources = (name, seen = new Set()) => {
        if (seen.has(name) || !vulns[name]) return [];
        seen.add(name);
        const own = vulns[name].via.some((via) => typeof via !== "string") ? [name] : [];
        return [...new Set([...own, ...vulns[name].via.filter((via) => typeof via === "string" && isSerious(via)).flatMap((via) => sources(via, seen))])];
      };
      const exceptions = JSON.parse(fs.readFileSync(path.join(__dirname, "audit-exceptions.json"), "utf8")).exceptions ?? [];
      const rank = { low: 1, moderate: 2, high: 3, critical: 4 };
      const versionOf = (name) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, "node_modules", name, "package.json"), "utf8")).version; } catch { return null; } };
      const latestOf = (name) => { try { return runNpm(["view", name, "version"], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 60_000 }).trim(); } catch { return null; } };
      const notes = [];
      const covered = new Set();
      exceptions.forEach((item) => {
        const found = vulns[item.package];
        if (!found) { notes.push(`ngoại lệ "${item.package}" không còn cần, xóa được`); return; }
        const guard = item.valid_while_latest;
        const installed = guard ? versionOf(guard.package) : null;
        const latest = guard ? latestOf(guard.package) : null;
        if (guard && installed !== guard.version) { notes.push(`ngoại lệ "${item.package}" hết hiệu lực: ${guard.package} đang cài ${installed}, ngoại lệ ghi cho ${guard.version}`); return; }
        if (guard && latest && latest !== guard.version) { notes.push(`ngoại lệ "${item.package}" hết hiệu lực: đã có ${guard.package}@${latest}, hãy nâng lên rồi xét lại`); return; }
        if (rank[found.severity] > rank[item.max_severity ?? "high"]) { notes.push(`ngoại lệ "${item.package}" không phủ mức ${found.severity}`); return; }
        const strayNodes = found.nodes.filter((node) => !(item.nodes ?? []).includes(node));
        if (strayNodes.length) { notes.push(`ngoại lệ "${item.package}" không phủ vị trí ${strayNodes.join(", ")}`); return; }
        covered.add(item.package);
        notes.push(`${item.package}@${versionOf(item.package)} (${found.severity})${guard && !latest ? ", chưa kiểm được bản mới của " + guard.package : ""}`);
      });
      const open = Object.keys(vulns).filter(isSerious).filter((name) => { const from = sources(name); return !from.length || from.some((source) => !covered.has(source)); });
      const openSources = [...new Set(open.flatMap((name) => sources(name)).filter((source) => !covered.has(source)))];
      expect(open.length === 0, `Công cụ build/dev còn lỗ hổng high/critical chưa xử lý ở: ${(openSources.length ? openSources : open).join(", ")} (npm audit: ${count.critical} critical, ${count.high} high, ${count.moderate} moderate; thư viện phát hành: 0). ${notes.length ? "Ghi chú ngoại lệ: " + notes.join("; ") + "." : ""}`);
      const evidence = `npm audit: ${count.critical} critical, ${count.high} high, ${count.moderate} moderate, ${count.low} low trong ${report.metadata.dependencies?.total ?? "?"} gói. ${covered.size ? `Mọi mục high đều thuộc ngoại lệ đã ghi nhận: ${notes.join("; ")}. Lý do ở scripts/qa/audit-exceptions.json.` : "Không cần ngoại lệ nào."}`;
      return covered.size ? { evidence, waived: `${covered.size} ngoại lệ` } : evidence;
    },
  },
  {
    id: "TC_SEC_013", layer: L, kind: "Negative", name: "Máy chủ DEV thật: có giới hạn tần suất và từ chối thân yêu cầu quá lớn",
    pre: "Máy chủ DEV thật.", steps: "1. Đọc header X-RateLimit-* của GET<br>2. POST /orders với thân 2 MB (không có khóa hợp lệ nên chắc chắn bị từ chối)",
    expected: "Có X-RateLimit-Limit/Remaining; thân quá lớn bị từ chối bằng 4xx (413/400/422/428), không 5xx, không treo.",
    run: async () => {
      const get = await backend("/categories");
      expect(Number(get.headers["x-ratelimit-limit"]) > 0 && "x-ratelimit-remaining" in get.headers, `Header giới hạn: ${get.headers["x-ratelimit-limit"]} / ${get.headers["x-ratelimit-remaining"]}`);
      const big = await backend("/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ note: "x".repeat(2_000_000) }) });
      if (big.status === 429) throw new Blocked("Máy chủ DEV đang giới hạn tần suất POST; chạy lại sau 1 phút.");
      expect(big.status >= 400 && big.status < 500, `Thân 2 MB → ${big.status}`);
      return `GET giới hạn ${get.headers["x-ratelimit-limit"]}/cửa sổ; thân 2 MB → ${big.status} sau ${big.ms}ms`;
    },
  },
  {
    id: "TC_SEC_014", layer: L, kind: "Negative", name: "Dò SĐT khi tra cứu đơn (Brute Force), khóa tạm, nhật ký kiểm toán",
    pre: "Cần API tra cứu đơn (P4) chạy trên máy chủ.", steps: "1. Gửi 50 lần tra cứu sai SĐT cho cùng một mã đơn<br>2. Kiểm tra bị chặn 429 và có ghi nhật ký<br>3. Kiểm tra thông báo đúng/sai không phân biệt",
    expected: "Bị giới hạn sau vài lần sai; không phân biệt \"sai mã\" với \"sai SĐT\"; có Audit Log.",
    blocked: "API tra cứu đơn (P4) chưa có trên máy chủ DEV (404) và không có quyền đọc nhật ký máy chủ. Phía app đã kiểm ở TC_BL_015 và TC_SEC_006.",
  },
  {
    id: "TC_SEC_015", layer: L, kind: "Negative", name: "Đăng nhập, JWT/Refresh Token, phân quyền RBAC, Session Fixation, CSRF",
    pre: "Mini App công khai: không đăng nhập, không cookie phiên, không vai trò.", steps: "—", expected: "—",
    na: "Không áp dụng: app không có đăng nhập/phiên/cookie (xác nhận ở TC_HA_001), nên không có bề mặt cho JWT, RBAC, Session Fixation hay CSRF dựa trên cookie.",
  },
];
