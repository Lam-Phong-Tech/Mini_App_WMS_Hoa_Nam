// Builds the order preview as ONE self-contained HTML file (web-preview/index.html)
// to open on a phone outside Zalo: routes in memory, scripts, styles and the
// bundled pictures inlined, so the page makes no requests for its own files.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const out = mkdtempSync(join(tmpdir(), "web-preview-"));
execFileSync("npx", ["vite", "build", "--mode", "order-preview", "--outDir", out, "--emptyOutDir"], {
  cwd: root, stdio: "inherit", env: { ...process.env, VITE_MEMORY_ROUTER: "true" },
});

const read = (file) => readFileSync(join(out, file));
let html = read("index.html").toString();
const script = html.match(/<script type="module" crossorigin src="\.\/([^"]+)"><\/script>/);
const style = html.match(/<link rel="stylesheet" crossorigin href="\.\/([^"]+)">/);
if (!script || !style) throw new Error("index.html no longer has one script and one stylesheet");

const mime = { png: "image/png", webp: "image/webp" };
let js = read(script[1]).toString();
for (const asset of ["hero-drill-720.webp", "hero-drill-cutout.webp"]) {
  const dataUri = `data:${mime[asset.split(".").pop()]};base64,${read(asset).toString("base64")}`;
  js = js.split(`"./${asset}"`).join(JSON.stringify(dataUri));
}
// zmp-ui's icon font is served by Zalo, which the preview cannot load, and no
// screen of this app draws with it: drop the declaration instead of a blocked request.
const css = read(style[1]).toString().replace(/@font-face\{[^}]*ZMPIcons[^}]*\}/g, "");

html = html
  .replace(/\s*<meta\s+http-equiv="Content-Security-Policy"[^>]*>/, "")
  .replace(/<link rel="(?:preconnect|dns-prefetch)"[^>]*>\s*/g, "")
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
writeFileSync(join(frame, "app.html"), html);
writeFileSync(join(frame, "index.html"), readFileSync(join(root, "scripts", "web-preview-frame.html")));
console.log("web-preview/frame/: index.html (khung máy) + app.html");
