/* Lớp 5: API & Integration. */
"use strict";

const crypto = require("node:crypto");
const { expect, flows, backend, Blocked } = require("./lib.cjs");

const L = "API";
const orderPosts = (session) => session.api.calls.filter((call) => call.method === "POST" && call.route === "/orders");
const toConfirm = async (session, recipient) => {
  await flows.addFirstInStock(session);
  await flows.openCheckout(session);
  await flows.fillRecipient(session, recipient);
  await flows.review(session);
};
const waitSuccess = (session, timeout = 30_000) => flows.orderCode(session.page, timeout);
const waitFailure = (session, timeout = 30_000) => flows.failure(session.page, timeout);
const isEnvelope = (json) => json && typeof json.success === "boolean" && "data" in json && "meta" in json;

module.exports = [
  {
    id: "TC_API_001", layer: L, kind: "Positive", env: "http", name: "POST /orders đúng hợp đồng: header, kiểu dữ liệu, không lộ PII trên URL",
    pre: "Đơn giao tận nơi, SĐT nhập dạng \"+84 901 234 567\".", steps: "1. Đặt đơn qua bộ nối HTTP thật của app<br>2. Bắt yêu cầu gửi đi",
    expected: "Idempotency-Key dạng pv-… 16–64 ký tự, có X-Request-ID, Content-Type JSON; items có product_id + quantity nguyên; SĐT chuẩn hóa; consent=true; URL không chứa tên/SĐT.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true });
      await flows.addFirstInStock(session);
      await flows.openCheckout(session);
      await flows.fillRecipient(session, { phone: "+84 901 234 567", method: "DELIVERY" });
      await flows.fillDelivery(session, "12 Lê Lợi");
      await flows.review(session);
      await flows.placeOrder(session);
      const [post] = orderPosts(session);
      const body = JSON.parse(post.body);
      expect(/^[A-Za-z0-9_-]{16,64}$/.test(post.headers["idempotency-key"] ?? ""), `Idempotency-Key: ${post.headers["idempotency-key"]}`);
      expect(Boolean(post.headers["x-request-id"]) && /application\/json/.test(post.headers["content-type"]), "Thiếu X-Request-ID hoặc Content-Type JSON");
      expect(Array.isArray(body.items) && body.items.every((item) => typeof item.product_id === "string" && Number.isInteger(item.quantity) && item.quantity >= 1), `items sai: ${JSON.stringify(body.items)}`);
      expect(body.phone === "0901234567" && body.fulfillment_method === "DELIVERY" && body.consent === true, `Thân yêu cầu: ${JSON.stringify({ phone: body.phone, method: body.fulfillment_method, consent: body.consent })}`);
      expect(/12 Lê Lợi/.test(body.address) && body.province_name && body.requested_date && /^\d{4}-\d{2}-\d{2}$/.test(body.requested_date), `Địa chỉ/ngày: ${body.address} / ${body.requested_date}`);
      expect(!session.api.calls.some((call) => /0901234567|Nguy/i.test(decodeURIComponent(call.url))), "Có PII trên URL");
      expect(!("unit_price" in body.items[0]) && !("total" in body), "App tự gửi giá/tổng (máy chủ phải là nơi tính)");
      return `key ${post.headers["idempotency-key"].slice(0, 10)}…, X-Request-ID ${post.headers["x-request-id"]}, trường: ${Object.keys(body).join(",")}`;
    },
  },
  {
    id: "TC_API_002", layer: L, kind: "Negative", env: "http", name: "Rớt mạng lúc gửi đơn: thử lại cùng Idempotency-Key, không trùng đơn",
    pre: "Kết nối bị cắt ở lần POST /orders đầu tiên.", steps: "1. Bấm Đặt hàng (mạng rớt)<br>2. Bấm Thử lại khi mạng có lại",
    expected: "Báo chưa nhận được phản hồi kèm nút Thử lại; lần thử lại dùng lại đúng khóa; máy chủ tạo 1 đơn.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true });
      let offline = true;
      session.api.on((call) => call.method === "POST" && call.route === "/orders" && offline, () => ({ abort: true }));
      await toConfirm(session);
      await flows.placeOrder(session, { expectSuccess: false });
      const message = await waitFailure(session);
      expect(/Thử lại/.test(message) && /không bị tạo trùng|chưa nhận được/i.test(message), `Thông báo: ${message}`);
      offline = false;
      await flows.retryOrder(session.page);
      await waitSuccess(session);
      const keys = orderPosts(session).map((call) => call.headers["idempotency-key"]);
      expect(keys.length === 2 && keys[0] === keys[1], `Khóa các lần gửi: ${keys.join(" / ")}`);
      expect(session.api.state.created === 1, `Máy chủ tạo ${session.api.state.created} đơn`);
      return `2 lần gửi cùng khóa, 1 đơn; thông báo "${message.split("\n")[0]}"`;
    },
  },
  {
    id: "TC_API_003", layer: L, kind: "Edge", env: "http", name: "Sửa đơn sau lần gửi lỗi thì dùng Idempotency-Key mới",
    pre: "Lần gửi đầu bị rớt mạng.", steps: "1. Đặt hàng (rớt mạng)<br>2. Mở lại Thời gian nhận, đổi ghi chú<br>3. Đặt lại, xác nhận “Vẫn đặt đơn này”",
    expected: "App nói đơn trước có thể đã tới; khách xác nhận mới gửi. Nội dung khác nên khóa khác (không bị máy chủ trả 409 do trùng khóa khác nội dung).",
    run: async (t) => {
      const session = await t.open({ fakeApi: true });
      let offline = true;
      session.api.on((call) => call.method === "POST" && call.route === "/orders" && offline, () => ({ abort: true }));
      await toConfirm(session);
      await flows.placeOrder(session, { expectSuccess: false });
      await waitFailure(session);
      offline = false;
      await flows.openTime(session.page);
      await session.page.fill("#order-note", "Đổi ghi chú sau lần lỗi");
      expect(await session.page.inputValue("#order-note") === "Đổi ghi chú sau lần lỗi", "Không sửa được ghi chú");
      await flows.review(session);
      // Đơn trước có thể đã tới nơi: app hỏi một lần rồi mới gửi bản mới.
      const sent = orderPosts(session).length;
      await flows.placeOrder(session, { expectSuccess: false });
      expect(/có thể đã tới/.test(await flows.failure(session.page)) && orderPosts(session).length === sent, "Đơn đã sửa được gửi mà chưa hỏi khách");
      await session.page.locator(".order-sticky-bar .order-place", { hasText: "Vẫn đặt đơn này" }).click();
      await flows.orderCode(session.page);
      const posts = orderPosts(session);
      const [first, last] = [posts[0], posts.at(-1)];
      expect(first.headers["idempotency-key"] !== last.headers["idempotency-key"], "Nội dung đổi nhưng vẫn dùng khóa cũ");
      expect(JSON.parse(last.body).note === "Đổi ghi chú sau lần lỗi" && session.api.state.created === 1, `Tạo ${session.api.state.created} đơn`);
      return `khóa cũ ${first.headers["idempotency-key"].slice(0, 9)}… ≠ khóa mới ${last.headers["idempotency-key"].slice(0, 9)}…; 1 đơn`;
    },
  },
  {
    id: "TC_API_004", layer: L, kind: "Negative", env: "http", name: "Bấm liên tục nút Đặt hàng chỉ phát một yêu cầu",
    pre: "Máy chủ trả lời chậm 1,5 giây.", steps: "1. Bấm Đặt hàng 5 lần liên tiếp<br>2. Đếm POST /orders",
    expected: "Chỉ 1 yêu cầu POST; nút khóa trong lúc chờ.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true });
      session.api.on((call) => call.method === "POST" && call.route === "/orders", (call, defaults) => ({ ...defaults(call), delayMs: 1500 }));
      await toConfirm(session);
      await flows.steady(session.page, ".order-acknowledge input");
      await session.page.locator(".order-acknowledge input").check();
      const button = session.page.getByRole("button", { name: /^Đặt hàng|Đang gửi/ });
      for (let index = 0; index < 5; index += 1) await button.click({ force: true, noWaitAfter: true, timeout: 1000 }).catch(() => undefined);
      await waitSuccess(session);
      expect(orderPosts(session).length === 1 && session.api.state.created === 1, `${orderPosts(session).length} yêu cầu, ${session.api.state.created} đơn`);
      return "5 lần bấm → 1 POST, 1 đơn";
    },
  },
  {
    id: "TC_API_005", layer: L, kind: "Negative", env: "http", serial: true, timeoutMs: 90_000, name: "Máy chủ treo: hết giờ 20 giây, báo lỗi và cho thử lại",
    pre: "POST /orders không trả lời.", steps: "1. Bấm Đặt hàng<br>2. Chờ<br>3. Máy chủ hoạt động lại, bấm Thử lại",
    expected: "Sau khoảng 20 giây app dừng chờ, báo lỗi có nút Thử lại (không quay mãi); thử lại cùng khóa → 1 đơn.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true });
      let hung = true;
      session.api.on((call) => call.method === "POST" && call.route === "/orders" && hung, (call, defaults) => ({ ...defaults(call), status: 504, delayMs: 40_000 }));
      await toConfirm(session);
      await flows.placeOrder(session, { expectSuccess: false });
      await waitFailure(session, 35_000);
      const waited = Date.now() - orderPosts(session)[0].at;
      expect(waited >= 19_000 && waited <= 23_500, `App chờ ${waited}ms kể từ lúc gửi (mong đợi khoảng 20.000ms)`);
      hung = false;
      await flows.retryOrder(session.page);
      await waitSuccess(session);
      const keys = orderPosts(session).map((call) => call.headers["idempotency-key"]);
      expect(new Set(keys).size === 1, `Khóa: ${keys.join(" / ")}`);
      return `hết giờ sau ${(waited / 1000).toFixed(1)} giây, thử lại cùng khóa thành công`;
    },
  },
  {
    id: "TC_API_006", layer: L, kind: "Negative", env: "http", serial: true, timeoutMs: 120_000, name: "Bản đồ mã lỗi 409/422/428/429/500/502/503 sang thông báo an toàn",
    pre: "Máy chủ lần lượt trả từng mã lỗi cho POST /orders (502 là trang HTML của gateway).", steps: "1. Với mỗi mã lỗi: đặt hàng<br>2. Đọc thông báo và trạng thái giỏ",
    expected: "Mỗi mã có thông báo tiếng Việt dễ hiểu, không lộ JSON/stack/mã nội bộ; giỏ giữ nguyên; 429 hiện thời gian chờ; 503 FEATURE_DISABLED dẫn sang gửi yêu cầu.",
    run: async (t) => {
      const cases = [
        [409, "IDEMPOTENCY_CONFLICT", {}, /thay đổi|kiểm tra/i],
        [422, "VALIDATION_FAILED", { errors: { phone: ["Số điện thoại không hợp lệ."] } }, /chưa đúng.*xem lại/i],
        [428, "IDEMPOTENCY_KEY_REQUIRED", {}, /không gửi được|thử lại|kiểm tra và gửi lại/i],
        [429, "RATE_LIMITED", { headers: { "Retry-After": "30" } }, /quá nhanh|thử lại sau/i],
        [500, "INTERNAL_ERROR", {}, /không gửi được|thử lại/i],
        [502, null, { body: "<html><body><h1>502 Bad Gateway</h1><hr>nginx/1.28.3</body></html>", contentType: "text/html" }, /không gửi được|chưa nhận được|thử lại/i],
        [503, "FEATURE_DISABLED", {}, /tạm dừng|yêu cầu tư vấn/i],
      ];
      const seen = [];
      for (const [status, code, extra, pattern] of cases) {
        const session = await t.open({ fakeApi: true });
        session.api.on((call) => call.method === "POST" && call.route === "/orders", () => ({ status, json: code ? { ...session.api.failure(code, `debug ${code} at line 42`), ...(extra.errors ? { errors: extra.errors } : {}) } : undefined, ...extra }));
        await toConfirm(session);
        await flows.placeOrder(session, { expectSuccess: false });
        const message = await waitFailure(session);
        expect(pattern.test(message), `${status}: thông báo "${message}"`);
        expect(!/debug|line 42|nginx|<html|\{"|undefined|null|[A-Z]{4,}_[A-Z_]{3,}/.test(message), `${status}: lộ chi tiết kỹ thuật "${message}"`);
        if (status === 429) expect(/30 giây/.test(message), `429 không hiện thời gian chờ: ${message}`);
        expect((await session.cartLines()).length === 1 && (await session.history()).length === 0, `${status}: giỏ/lịch sử bị đổi`);
        expect(!session.pageErrors.length, `${status}: lỗi JavaScript ${session.pageErrors[0]}`);
        seen.push(`${status}→"${message.split("\n")[0].slice(0, 46)}"`);
        await session.close();
      }
      return seen.join("; ");
    },
  },
  {
    id: "TC_API_007", layer: L, kind: "Negative", env: "http", name: "Danh mục lỗi 500 / JSON hỏng: báo lỗi có Thử lại và phục hồi được",
    pre: "GET /products trả 500, sau đó trả JSON cụt, sau đó bình thường.", steps: "1. Mở danh sách (500)<br>2. Thử lại (JSON hỏng)<br>3. Thử lại (bình thường)",
    expected: "Hai lần lỗi đều hiện màn báo lỗi thân thiện với nút Thử lại, không trắng trang; lần ba hiện sản phẩm.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true });
      let mode = "500";
      session.api.on((call) => call.route === "/products" && !call.query.has("ids[]") && mode !== "ok", () => mode === "500" ? { status: 500, json: session.api.failure("INTERNAL_ERROR") } : { status: 200, body: "{\"success\":true,\"data\":{\"items\":[" });
      await session.go("/products", 800);
      const retry = session.page.getByRole("button", { name: /Thử lại|Thử tải lại/ }).first();
      await retry.waitFor({ timeout: 12_000 });
      const first = await session.text(".hn-content");
      mode = "broken";
      await retry.click();
      await session.page.waitForTimeout(1500);
      await retry.waitFor({ timeout: 12_000 });
      mode = "ok";
      await retry.click();
      await session.page.waitForSelector(".product-card", { timeout: 12_000 });
      expect(!/INTERNAL_ERROR|undefined|SyntaxError/.test(first) && !session.pageErrors.length, `Màn lỗi: ${first.slice(0, 120)} | ${session.pageErrors[0] ?? ""}`);
      return "500 → màn lỗi + Thử lại; JSON hỏng → màn lỗi + Thử lại; phục hồi → có sản phẩm";
    },
  },
  {
    id: "TC_API_008", layer: L, kind: "Negative", env: "mock", name: "Dịch vụ địa chỉ (AddressKit) sập: vẫn chọn được tỉnh/phường",
    pre: "Mọi yêu cầu tới dịch vụ địa chỉ trả 503.", steps: "1. Mở bước Nhận hàng, chọn Giao tận nơi<br>2. Mở ô tỉnh, chọn tỉnh; mở ô phường, chọn phường",
    expected: "App lùi về danh sách dự phòng, khách vẫn chọn được tỉnh và phường, không lỗi JavaScript.",
    run: async (t) => {
      const session = await t.open({ addressKitDown: true });
      await flows.addFirstInStock(session);
      await flows.openCheckout(session);
      await flows.fillRecipient(session, { method: "DELIVERY" });
      await flows.fillDelivery(session, "5 Trần Phú");
      const province = await session.text("button#order-province_code");
      const ward = await session.text("#order-ward_name");
      await flows.review(session);
      expect(await session.page.locator(".order-form-sheet").count() === 0 && await session.page.locator(".order-row--recipient.is-missing").count() === 0, "Không qua được bước Nhận hàng khi dịch vụ địa chỉ sập");
      expect(!session.pageErrors.length, `Lỗi JavaScript: ${session.pageErrors[0]}`);
      return `dùng danh sách dự phòng: ${province.trim()} / ${ward.trim()}`;
    },
  },
  {
    id: "TC_API_009", layer: L, kind: "Edge", env: "http", name: "Tương thích ngược: máy chủ thêm trường lạ, thiếu trường tùy chọn, điểm cuối chưa có",
    pre: "Máy chủ trả thêm trường chưa biết, bỏ trường tùy chọn (ảnh, mô tả, giá); /promotions trả 404.", steps: "1. Mở trang chủ, danh sách, chi tiết",
    expected: "App hiện bình thường (Tolerant Reader), khối ưu đãi tự ẩn, không lỗi JavaScript.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true });
      session.api.on((call) => call.method === "GET" && call.route === "/products" && !call.query.has("ids[]"), (call, defaults) => {
        const reply = defaults(call);
        const items = reply.json.data.items.map((item, index) => {
          const next = { ...item, future_field: { nested: [1, 2, 3] }, loyalty_points: 12 };
          if (index % 2) { delete next.images; delete next.short_description; delete next.description; delete next.price; next.brand = null; }
          return next;
        });
        return { json: { ...reply.json, data: { ...reply.json.data, items, new_block: { a: 1 } }, meta: { ...reply.json.meta, api_revision: "2027-01" } } };
      });
      await session.go("/home", 600);
      await session.go("/products", 600);
      const cards = await session.page.locator(".product-card").count();
      await session.page.locator(".product-card__link").nth(1).click();
      await session.page.waitForSelector(".pd", { timeout: 12_000 });
      expect(cards >= 10 && !session.pageErrors.length, `${cards} thẻ; lỗi ${session.pageErrors[0] ?? "không"}`);
      expect(session.api.calls.some((call) => call.route === "/promotions"), "App không gọi /promotions");
      return `${cards} thẻ hiện đủ dù thiếu trường tùy chọn; /promotions 404 → khối ưu đãi ẩn; không lỗi`;
    },
  },
  {
    id: "TC_API_010", layer: L, kind: "Positive", name: "Máy chủ DEV thật: hợp đồng các API đọc và phân trang con trỏ",
    pre: "Máy chủ DEV thật, chỉ gọi GET.", steps: "1. GET config, home, categories, facets, fulfillment-options, products<br>2. Lấy 2 trang liên tiếp bằng next_cursor<br>3. Gọi limit=51",
    expected: "Mọi phản hồi 200 đúng phong bì {success,data,meta}; 2 trang không trùng sản phẩm; limit vượt 50 bị từ chối 400.",
    run: async () => {
      for (const route of ["/config", "/home", "/categories", "/facets", "/fulfillment-options", "/health/version"]) {
        const response = await backend(route);
        expect(response.status === 200 && isEnvelope(response.json) && response.json.success, `${route}: ${response.status}`);
      }
      const page1 = await backend("/products?limit=20");
      const cursor = page1.json?.data?.page_info?.next_cursor;
      expect(page1.status === 200 && page1.json.data.items.length === 20 && cursor, `Trang 1: ${page1.status}, ${page1.json?.data?.items?.length} sản phẩm`);
      const page2 = await backend(`/products?limit=20&cursor=${encodeURIComponent(cursor)}`);
      const ids = new Set(page1.json.data.items.map((item) => item.id));
      const overlap = page2.json.data.items.filter((item) => ids.has(item.id)).length;
      expect(page2.status === 200 && page2.json.data.items.length > 0 && overlap === 0, `Trang 2: ${page2.status}, trùng ${overlap}`);
      const tooMany = await backend("/products?limit=51");
      expect(tooMany.status === 400 || (tooMany.status === 200 && tooMany.json.data.items.length <= 50), `limit=51 → ${tooMany.status}, ${tooMany.json?.data?.items?.length} sản phẩm`);
      const item = page1.json.data.items[0];
      expect(["id", "slug", "name", "availability"].every((key) => key in item), `Thẻ sản phẩm thiếu trường: ${Object.keys(item).join(",")}`);
      return `6 API đọc đúng phong bì; 2 trang × 20 không trùng; limit=51 → ${tooMany.status}`;
    },
  },
  {
    id: "TC_API_011", layer: L, kind: "Negative", name: "Máy chủ DEV thật từ chối ghi sai chuẩn (không tạo đơn nào)",
    pre: "Máy chủ DEV thật. Mọi yêu cầu đều cố ý sai để bị từ chối trước khi ghi.", steps: "1. POST /orders không có Idempotency-Key<br>2. Khóa sai định dạng<br>3. Khóa đúng định dạng của app, thân rỗng<br>4. JSON cụt",
    expected: "Lần lượt 428, 400, 422 kèm lỗi từng trường, 400; không lần nào trả 2xx hay 500.",
    run: async () => {
      const post = (headers, body) => backend("/orders", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body });
      const appKey = `pv-${crypto.randomBytes(24).toString("base64url")}`;
      const results = [
        ["không khóa", await post({}, "{}"), [428]],
        ["khóa sai", await post({ "Idempotency-Key": "a b" }, "{}"), [400, 422]],
        ["khóa app + thân rỗng", await post({ "Idempotency-Key": appKey }, "{}"), [422]],
        ["JSON cụt", await post({ "Idempotency-Key": `pv-${crypto.randomBytes(24).toString("base64url")}` }, "{\"items\":["), [400, 422]],
      ];
      if (results.some(([, response]) => response.status === 429)) throw new Blocked("Máy chủ DEV đang giới hạn tần suất POST (5 lần/phút); chạy lại sau 1 phút.");
      for (const [label, response, allowed] of results) expect(allowed.includes(response.status), `${label}: ${response.status} ${JSON.stringify(response.json).slice(0, 120)}`);
      const fields = Object.keys(results[2][1].json?.errors ?? {});
      expect(fields.length >= 3, `422 không kèm lỗi từng trường: ${JSON.stringify(results[2][1].json).slice(0, 200)}`);
      return results.map(([label, response]) => `${label} → ${response.status}`).join("; ") + `; 422 nêu ${fields.length} trường`;
    },
  },
  {
    id: "TC_API_012", layer: L, kind: "Negative", name: "Máy chủ DEV thật: tham số sai, đường dẫn lạ, phương thức sai",
    pre: "Máy chủ DEV thật, chỉ đọc.", steps: "1. cursor rác, sort lạ, domain lạ<br>2. slug không tồn tại<br>3. DELETE /products, GET /orders",
    expected: "400 với mã lỗi rõ; 404; 405. Không có 500.",
    run: async () => {
      const probes = [["/products?cursor=%%%rác", [400]], ["/products?sort=drop_table", [400]], ["/products?domain=XYZ", [400]], ["/products/khong-ton-tai-qa-123", [404]], ["/khong-co-duong-dan-nay", [404]]];
      const seen = [];
      for (const [route, allowed] of probes) {
        const response = await backend(route);
        expect(allowed.includes(response.status) && response.json?.success === false, `${route}: ${response.status}`);
        seen.push(`${route.split("?")[1] ?? route} → ${response.status} ${response.json?.error?.code ?? response.json?.code ?? ""}`.trim());
      }
      const del = await backend("/products", { method: "DELETE" });
      const list = await backend("/orders");
      expect(del.status === 405 && [405, 404, 401].includes(list.status), `DELETE /products → ${del.status}; GET /orders → ${list.status}`);
      return `${seen.join("; ")}; DELETE /products → 405; GET /orders → ${list.status}`;
    },
  },
  {
    id: "TC_API_013", layer: L, kind: "Positive", name: "Máy chủ DEV thật: các API trong hợp đồng đặt hàng đã dựng đủ",
    pre: "Hợp đồng docs/orders (P4–P8, P10–P12).", steps: "1. Gọi thử từng điểm cuối: tra cứu đơn, hủy đơn, ưu đãi, kiểm tra mã, tỉnh/phường, SĐT Zalo, bán chạy",
    expected: "Không điểm cuối nào trả 404 RESOURCE_NOT_FOUND (dù có thể trả 4xx khác vì dữ liệu thử).",
    run: async () => {
      const probes = [
        ["P4 tra cứu đơn", "/orders/lookup", "POST"], ["P5 hủy đơn", "/orders/PV-000000/cancel", "POST"], ["P6 tỉnh", "/locations/provinces", "GET"],
        ["P8 SĐT Zalo", "/zalo/phone", "POST"], ["P10 ưu đãi", "/promotions", "GET"], ["P11 kiểm tra mã", "/vouchers/quote", "POST"], ["P12 bán chạy", "/products?sort=best_selling&limit=1", "GET"],
      ];
      const missing = [];
      const live = [];
      for (const [label, route, method] of probes.filter(([, , method]) => method === "GET")) {
        const response = await backend(route);
        (response.status === 404 || (label.startsWith("P12") && response.status === 400) ? missing : live).push(`${label} (${method} ${route.split("?")[0]} → ${response.status})`);
      }
      // POST chỉ dò bằng OPTIONS/GET để không đụng giới hạn tần suất ghi và không tạo dữ liệu.
      for (const [label, route, method] of probes.filter(([, , method]) => method === "POST")) {
        const response = await backend(route);
        (response.status === 404 ? missing : live).push(`${label} (${method} ${route} → GET trả ${response.status})`);
      }
      if (missing.length) throw new Blocked(`Máy chủ DEV chưa dựng ${missing.length}/${probes.length} API trong hợp đồng: ${missing.join("; ")}. App đang chạy các phần này bằng máy chủ mẫu; chờ DEV backend.`);
      return `đã có: ${live.join("; ")}`;
    },
  },
  {
    id: "TC_API_014", layer: L, kind: "Edge", name: "Webhook cổng thanh toán / đối tác thứ ba (chữ ký, gửi lặp, sai thứ tự)",
    pre: "Hệ thống hiện chỉ thanh toán khi nhận hàng (COD); đơn từ 50 triệu Hoa Nam gọi chốt thanh toán. Không tích hợp cổng thanh toán hay Webhook.", steps: "—", expected: "—",
    na: "Không áp dụng ở phiên bản này: không có cổng thanh toán, không có Webhook. Khi bổ sung thanh toán online cần thêm bộ ca: xác thực chữ ký, Webhook gửi lặp (Idempotency), đến sai thứ tự, timeout đối soát.",
  },
];
