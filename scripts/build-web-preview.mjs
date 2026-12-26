// Builds the order preview as ONE self-contained HTML file (web-preview/index.html)
// to open on a phone outside Zalo: routes in memory, scripts, styles and the
// bundled pictures inlined, so the page makes no requests for its own files.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = mkdtempSync(join(tmpdir(), "web-preview-"));
execFileSync(process.execPath, [join(root, "node_modules", "vite", "bin", "vite.js"), "build", "--mode", "order-preview", "--outDir", out, "--emptyOutDir"], {
  cwd: root, stdio: "inherit", env: { ...process.env, VITE_MEMORY_ROUTER: "true" },
});

const read = (file) => readFileSync(join(out, file));
let html = read("index.html").toString();
const script = html.match(/<script type="module" crossorigin src="\.\/([^"]+)"><\/script>/);
const style = html.match(/<link rel="stylesheet" crossorigin href="\.\/([^"]+)">/);
if (!script || !style) throw new Error("index.html no longer has one script and one stylesheet");

const mime = { png: "image/png", webp: "image/webp" };
let js = read(script[1]).toString();
const machines = readdirSync(join(out, "machines")).map((file) => `machines/${file}`);
for (const asset of machines) {
  if (!js.includes(`"./${asset}"`)) throw new Error(`Bản xem thử không tìm thấy đường dẫn ảnh ${asset} trong mã đã build`);
  const dataUri = `data:${mime[asset.split(".").pop()]};base64,${read(asset).toString("base64")}`;
  js = js.split(`"./${asset}"`).join(JSON.stringify(dataUri));
}
// zmp-ui's icon font is served by Zalo, which the preview cannot load, and no
// screen of this app draws with it: drop the declaration instead of a blocked request.
const css = read(style[1]).toString().replace(/@font-face\{[^}]*ZMPIcons[^}]*\}/g, "");

html = html
  .replace(/\s*<meta\s+http-equiv="Content-Security-Policy"[^>]*>/, "")
  .replace(/<link rel="(?:preconnect|dns-prefetch)"[^>]*>\s*/g, "")
  .replace("</title>", () => `</title>\n    <meta name="claude:search" content="Bản xem thử ứng dụng bán dụng cụ Hoa Nam: trang chủ, danh mục máy công cụ, chi tiết sản phẩm, giỏ hàng và đặt hàng thử bằng dữ liệu mẫu. Mở bằng Chrome DevTools để xem ở khổ điện thoại và máy tính bảng. Nền trắng, banner xanh navy có ảnh máy DongCheng. Shop app preview, tool store.">`)
  .replace(/<link rel="icon"[^>]*>/, () => `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,${read("brand/hoanam-icon.svg").toString("base64")}">`)
  .replace(style[0], () => `<style>${css}</style>`)
  .replace(script[0], "")
  .replace("</body>", () => `<script type="module">${js.replace(/<\/script/gi, "<\\/script")}</script>\n</body>`);

const target = join(root, "web-preview");
mkdirSync(target, { recursive: true });
writeFileSync(join(target, "index.html"), html);
rmSync(out, { recursive: true, force: true });
console.log(`web-preview/index.html: ${(Buffer.byteLength(html) / 1024 / 1024).toFixed(2)} MB`);

// Bản có khung máy (Galaxy S25 Ultra, S25, Tab S9): trang khung nạp app.html đặt cạnh nó
// trong một iframe, nên app nhận đúng bề rộng màn hình của máy được chọn.
const frame = join(target, "frame");
mkdirSync(frame, { recursive: true });
// Báo cho khung máy biết màn đang mở có đầu trang tối hay không, để thanh giờ đổi màu như trong Zalo.
const reportTone = `<script>(()=>{let last;const tell=()=>{const dark=Boolean(document.querySelector(".hn-stage"));if(dark!==last){last=dark;parent.postMessage({hnHeaderTone:dark?"dark":"light"},"*")}};new MutationObserver(tell).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:["class"]});tell()})()</script>`;
writeFileSync(join(frame, "app.html"), html.replace("</body>", () => `${reportTone}\n</body>`));
writeFileSync(join(frame, "index.html"), readFileSync(join(root, "scripts", "web-preview-frame.html")));
console.log("web-preview/frame/: index.html (khung máy) + app.html");
