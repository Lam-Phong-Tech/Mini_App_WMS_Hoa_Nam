// Kịch bản thử tải cho đội backend (TC_PERF_009). Chỉ gọi API ĐỌC của catalogue.
// Chạy trên môi trường staging riêng, KHÔNG chạy trên môi trường dùng chung khi chưa báo trước:
//   k6 run -e BASE=https://<staging>/api/v1/public scripts/qa/load/k6-catalogue.js
//   k6 run -e BASE=... -e MODE=spike scripts/qa/load/k6-catalogue.js
import http from "k6/http";
import { check, sleep } from "k6";

const BASE = __ENV.BASE;
const spike = __ENV.MODE === "spike";

export const options = {
  stages: spike
    ? [{ duration: "10s", target: 500 }, { duration: "1m", target: 500 }, { duration: "10s", target: 0 }, { duration: "2m", target: 20 }]
    : [{ duration: "2m", target: 100 }, { duration: "3m", target: 300 }, { duration: "3m", target: 500 }, { duration: "2m", target: 0 }],
  thresholds: { http_req_failed: ["rate<0.01"], http_req_duration: ["p(95)<800"] },
};

export default function browse() {
  const home = http.get(`${BASE}/home`);
  check(home, { "home 200": (response) => response.status === 200 });
  const list = http.get(`${BASE}/products?limit=20`);
  check(list, { "products 200": (response) => response.status === 200 });
  const items = list.status === 200 ? list.json("data.items") : [];
  if (items.length) {
    const slug = items[Math.floor(Math.random() * items.length)].slug;
    check(http.get(`${BASE}/products/${slug}`), { "detail 200": (response) => response.status === 200 });
  }
  check(http.get(`${BASE}/products?limit=20&q=khoan`), { "search 200": (response) => response.status === 200 });
  sleep(1 + Math.random() * 2);
}
