/* Lớp 8: Server & Infrastructure; lớp 9: Load Balancing & High Availability. */
"use strict";

const { expect, flows, backend } = require("./lib.cjs");

const INFRA = "Infrastructure";
const HA = "Load Balancing/HA";

module.exports = [
  {
    id: "TC_INFRA_001", layer: INFRA, kind: "Positive", name: "Máy chủ DEV thật: điểm kiểm tra sức khỏe ổn định",
    pre: "Máy chủ DEV thật.", steps: "1. Gọi /health/version 5 lần liên tiếp",
    expected: "Cả 5 lần trả 200, status OK, có contract_version, không ở chế độ bảo trì.",
    run: async () => {
      const versions = new Set();
      for (let index = 0; index < 5; index += 1) {
        const response = await backend("/health/version");
        expect(response.status === 200 && response.json?.data?.status === "OK", `Lần ${index + 1}: ${response.status} ${JSON.stringify(response.json?.data).slice(0, 100)}`);
        expect(response.json.data.maintenance?.enabled === false, "Máy chủ đang bật bảo trì");
        versions.add(response.json.data.contract_version);
      }
      return `5/5 lần OK; contract_version ${[...versions].join(", ")}`;
    },
  },
  {
    id: "TC_INFRA_002", layer: INFRA, kind: "Negative", env: "http", name: "Máy chủ sập hoàn toàn (503): app báo lỗi tử tế và tự phục hồi",
    pre: "Mọi API trả 503 kèm trang HTML của gateway.", steps: "1. Mở app khi máy chủ sập<br>2. Máy chủ hoạt động lại, bấm Thử lại",
    expected: "Không trắng trang: có khung app, thông báo dễ hiểu, nút Thử lại; sau khi phục hồi bấm Thử lại là dùng được, không cần tải lại app.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true });
      let down = true;
      session.api.on(() => down, () => ({ status: 503, body: "<html><h1>503 Service Temporarily Unavailable</h1></html>", contentType: "text/html", headers: { "Retry-After": "20" } }));
      await session.go("/home", 1500);
      expect(await session.page.locator(".hn-shell").count() === 1, "Trắng trang khi máy chủ sập");
      const retry = session.page.getByRole("button", { name: /Thử lại/ }).first();
      await retry.waitFor({ timeout: 15_000 });
      const text = await session.text(".hn-content");
      expect(!/503|<html|Service Temporarily|undefined/.test(text), `Lộ chi tiết kỹ thuật: ${text.slice(0, 140)}`);
      down = false;
      await retry.click();
      await session.page.waitForSelector(".product-card, .hero-carousel", { timeout: 15_000 });
      expect(!session.pageErrors.length, `Lỗi JavaScript: ${session.pageErrors[0]}`);
      return `sập: "${text.split("\n").filter(Boolean)[0]}" + nút Thử lại; phục hồi: nội dung hiện lại không cần tải lại app`;
    },
  },
  {
    id: "TC_INFRA_003", layer: INFRA, kind: "Negative", env: "http", name: "Máy chủ bật bảo trì / tắt tính năng đặt hàng giữa phiên",
    pre: "Khách đang ở bước Xác nhận thì máy chủ trả 503 FEATURE_DISABLED cho POST /orders.", steps: "1. Bấm Đặt hàng<br>2. Đọc thông báo và lối đi tiếp",
    expected: "Báo đặt hàng trực tuyến tạm dừng, đưa nút Gửi yêu cầu tư vấn; giỏ giữ nguyên; không tạo đơn.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true });
      session.api.on((call) => call.method === "POST" && call.route === "/orders", () => ({ status: 503, json: session.api.failure("FEATURE_DISABLED") }));
      await flows.addFirstInStock(session);
      await flows.openCheckout(session);
      await flows.fillRecipient(session);
      await flows.review(session);
      await flows.placeOrder(session, { expectSuccess: false });
      await session.page.waitForSelector(".order-failure", { timeout: 25_000 });
      const text = await session.text(".order-failure");
      expect(/tạm dừng/i.test(text) && await session.page.locator(".order-failure button", { hasText: "Gửi yêu cầu tư vấn" }).count() === 1, `Thông báo: ${text}`);
      expect((await session.cartLines()).length === 1 && session.api.state.created === 0, "Giỏ bị dọn hoặc đơn vẫn được tạo");
      return `"${text.split("\n")[0]}" + nút Gửi yêu cầu tư vấn; giỏ còn nguyên`;
    },
  },
  {
    id: "TC_INFRA_004", layer: INFRA, kind: "Edge", name: "Tài nguyên máy chủ: CPU/RAM/ổ đĩa, log rotation, sao lưu, cron, giám sát",
    pre: "Cần quyền SSH/giám sát máy chủ.", steps: "1. Làm đầy ổ đĩa log → dịch vụ còn chạy?<br>2. Giết tiến trình API → tự khởi động lại?<br>3. Khôi phục bản sao lưu đêm qua<br>4. Kiểm tra cảnh báo khi CPU > 85%, 5xx > 1%",
    expected: "Dịch vụ tự hồi, log được xoay vòng, sao lưu khôi phục được, có cảnh báo.",
    blocked: "Không có quyền SSH/giám sát máy chủ DEV từ môi trường này. Bàn giao DEV/vận hành chạy.",
  },

  {
    id: "TC_HA_001", layer: HA, kind: "Positive", env: "http", name: "App không giữ phiên phía máy chủ (không cần Sticky Session)",
    pre: "Đi hết luồng đặt hàng qua bộ nối HTTP thật.", steps: "1. Đặt một đơn<br>2. Quét cookie của trang và header Cookie/Authorization của mọi yêu cầu API<br>3. Kiểm tra máy chủ thật có Set-Cookie không",
    expected: "Không cookie, không token phiên: mọi yêu cầu độc lập, nút nào của cụm máy chủ cũng xử lý được.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true });
      await flows.addFirstInStock(session);
      await flows.openCheckout(session);
      await flows.fillRecipient(session);
      await flows.review(session);
      await flows.placeOrder(session);
      const cookies = await session.context.cookies();
      const withState = session.api.calls.filter((call) => call.headers.cookie || call.headers.authorization);
      expect(!cookies.length && !withState.length, `${cookies.length} cookie; ${withState.length} yêu cầu mang cookie/authorization`);
      const real = await backend("/config");
      expect(!real.headers["set-cookie"], `Máy chủ thật đặt cookie: ${real.headers["set-cookie"]}`);
      return `${session.api.calls.length} yêu cầu API: 0 cookie, 0 token phiên; máy chủ thật không Set-Cookie`;
    },
  },
  {
    id: "TC_HA_002", layer: HA, kind: "Negative", env: "http", name: "Failover giữa chừng: nút A đã tạo đơn nhưng mất phản hồi, thử lại sang nút B",
    pre: "POST /orders lần đầu: máy chủ tạo đơn xong thì gateway trả 502. Lần hai tới nút khác, cùng Idempotency-Key.", steps: "1. Bấm Đặt hàng (nhận 502)<br>2. Bấm Thử lại",
    expected: "Lần hai nhận bản phát lại (idempotent replay) của đúng đơn đó: app báo thành công một lần, máy chủ chỉ có 1 đơn.",
    run: async (t) => {
      const session = await t.open({ fakeApi: true });
      let first = true;
      let createdCode = null;
      session.api.on((call) => call.method === "POST" && call.route === "/orders" && first, (call, defaults) => {
        first = false;
        createdCode = defaults(call).json.data.code; // nút A ghi đơn vào CSDL
        return { status: 502, body: "<html><h1>502 Bad Gateway</h1></html>", contentType: "text/html" };
      });
      await flows.addFirstInStock(session);
      await flows.openCheckout(session);
      await flows.fillRecipient(session);
      await flows.review(session);
      await flows.placeOrder(session, { expectSuccess: false });
      await session.page.waitForSelector(".order-failure", { timeout: 25_000 });
      await session.page.locator(".order-failure button", { hasText: "Thử lại" }).click();
      await session.page.waitForFunction(() => /PV-/.test(document.querySelector(".order-success")?.innerText ?? ""), null, { timeout: 25_000 });
      const shown = (await session.text(".order-success")).match(/PV-[A-Z0-9-]+/)[0];
      expect(shown === createdCode && session.api.state.created === 1, `Hiện ${shown}, nút A tạo ${createdCode}, tổng ${session.api.state.created} đơn`);
      expect((await session.history()).length === 1, "Lịch sử ghi sai số đơn");
      return `502 sau khi đã ghi → thử lại nhận phát lại ${shown}; 1 đơn duy nhất`;
    },
  },
  {
    id: "TC_HA_003", layer: HA, kind: "Positive", name: "Máy chủ DEV thật: các lần gọi liên tiếp trả dữ liệu nhất quán (không lệch phiên bản giữa các nút)",
    pre: "Máy chủ DEV thật, chỉ đọc.", steps: "1. Gọi /health/version và /products?limit=5 sáu lần liên tiếp<br>2. So contract_version, tổng số sản phẩm và thứ tự",
    expected: "Sáu lần giống hệt nhau.",
    run: async () => {
      const seen = new Set();
      for (let index = 0; index < 6; index += 1) {
        const health = await backend("/health/version");
        const list = await backend("/products?limit=5");
        expect(health.status === 200 && list.status === 200, `Lần ${index + 1}: ${health.status}/${list.status}`);
        seen.add(JSON.stringify([health.json.data.contract_version, list.json.data.page_info.total, list.json.data.items.map((item) => item.id)]));
      }
      expect(seen.size === 1, `Có ${seen.size} kết quả khác nhau giữa các lần gọi`);
      const [version, total] = JSON.parse([...seen][0]);
      return `6/6 lần giống nhau: contract_version ${version}, ${total} sản phẩm, cùng thứ tự`;
    },
  },
  {
    id: "TC_HA_004", layer: HA, kind: "Edge", name: "Cân bằng tải và dự phòng: tắt một nút, Sticky Session, failover CSDL, phát hành không gián đoạn",
    pre: "Cần quyền điều khiển Load Balancer và cụm máy chủ.", steps: "1. Tắt 1 trong N nút khi đang có tải → tỉ lệ lỗi?<br>2. Health check loại nút lỗi trong bao lâu?<br>3. Chuyển CSDL sang bản dự phòng → mất bao nhiêu giao dịch?<br>4. Phát hành cuốn chiếu khi đang có đơn đang gửi",
    expected: "Lỗi dưới 1% khi mất một nút; nút lỗi bị loại trong 10 giây; không mất đơn; phát hành không làm rớt yêu cầu đang xử lý.",
    blocked: "Không có quyền vào Load Balancer/cụm máy chủ. Phía app đã chứng minh chịu được failover (TC_HA_001, TC_HA_002, TC_API_002). Bàn giao DEV/vận hành diễn tập.",
  },
];
