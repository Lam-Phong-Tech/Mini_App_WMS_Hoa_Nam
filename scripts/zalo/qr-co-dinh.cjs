/**
 * Tạo bộ QR CỐ ĐỊNH gửi tester một lần, in vào docs/tester. Chỉ chạy lại khi muốn đổi thiết kế thẻ.
 * QR Zalo phải có "?env=TESTING": thiếu thì Zalo tìm bản phát hành và báo "đang trong giai đoạn phát triển". Không ghi số bản.
 * Chạy: NODE_PATH=<nơi có playwright> node scripts/zalo/qr-co-dinh.cjs
 */
const fs = require("fs"), path = require("path"), QRCode = require("qrcode"), { chromium } = require("playwright");

const OUT = path.join(__dirname, "../../docs/tester");
const LINKS = {
  zalo: "https://zalo.me/s/1760850009175431684/?env=TESTING",
  web: "https://claude.ai/artifact/TadFm5YyPsypYZ2kNmPfhZ",
};
const CELL = 20, QUIET = 4;

/** Đọc ngược ảnh đã vẽ (QR bản 4, mức sửa lỗi M) để chắc chắn mã chứa đúng đường dẫn. */
const decode = (grid) => {
  const n = grid.length; if (n !== 33) throw new Error(`Cỡ mã ${n}, bộ đọc này chỉ hiểu 33`);
  const fmt = [0, 1, 2, 3, 4, 5, 7, 8].map((c) => grid[8][c]).concat([7, 5, 4, 3, 2, 1, 0].map((r) => grid[r][8]));
  const info = fmt.reduce((v, bit) => (v << 1) | bit, 0) ^ 0x5412;
  if ((info >> 13) !== 0) throw new Error("Không phải mức sửa lỗi M");
  const mask = (info >> 10) & 7;
  const masks = [(r, c) => (r + c) % 2, (r) => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2, (r, c) => ((r * c) % 2) + ((r * c) % 3), (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2];
  const fixed = (r, c) => r === 6 || c === 6 || (r < 9 && c < 9) || (r < 9 && c >= n - 8) || (r >= n - 8 && c < 9) || (Math.abs(r - 26) <= 2 && Math.abs(c - 26) <= 2);
  const bits = []; let up = true;
  for (let c = n - 1; c > 0; c -= 2) { if (c === 6) c -= 1; for (let i = 0; i < n; i++) { const r = up ? n - 1 - i : i; for (const x of [c, c - 1]) if (!fixed(r, x)) bits.push(grid[r][x] ^ (masks[mask](r, x) === 0 ? 1 : 0)); } up = !up; }
  const words = Array.from({ length: 100 }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8).join(""), 2));
  const data = [0, 1].flatMap((block) => Array.from({ length: 32 }, (_, i) => words[i * 2 + block])).map((w) => w.toString(2).padStart(8, "0")).join("");
  if (data.slice(0, 4) !== "0100") throw new Error("Không phải kiểu byte");
  return Array.from({ length: parseInt(data.slice(4, 12), 2) }, (_, i) => String.fromCharCode(parseInt(data.slice(12 + i * 8, 20 + i * 8), 2))).join("");
};

const svg = (url) => {
  const { modules } = QRCode.create([{ data: Buffer.from(url), mode: "byte" }], { errorCorrectionLevel: "M", version: 4 });
  const size = modules.size + QUIET * 2; let d = "";
  for (let r = 0; r < modules.size; r++) for (let c = 0; c < modules.size; c++) if (modules.get(r, c)) d += `M${c + QUIET} ${r + QUIET}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${size}v${size}H0z"/><path d="${d}"/></svg>`;
};

const logo = fs.readFileSync(path.join(__dirname, "../../docs/brand/hoanam-logo.svg"), "utf8");
const card = `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}body{width:1400px;padding:64px;background:#fff;color:#0d1f29;font:28px/1.45 "Segoe UI",Arial,sans-serif}
header{display:flex;align-items:center;justify-content:space-between;margin-bottom:44px}header svg{height:52px;width:auto}header p{color:#4b5f6a}
main{display:grid;grid-template-columns:1fr 1fr;gap:56px}h2{font-size:38px;line-height:1.25;color:#0b4f6e}main p{margin-top:6px;color:#4b5f6a}
.qr{width:100%;margin:22px 0 14px;border:2px solid #d5e0e5;border-radius:28px;padding:14px}.qr svg{display:block;width:100%}.link{font-size:23px;color:#0d1f29;word-break:break-all}
footer{margin-top:44px;padding-top:30px;border-top:2px solid #d5e0e5}b{color:#0b4f6e}</style>
<header>${logo}<p>Mã dùng cố định cho mọi lần cập nhật</p></header>
<main><section><h2>Điện thoại, trong Zalo</h2><p>Quét bằng Zalo đã được cấp quyền thử</p><div class="qr">${svg(LINKS.zalo)}</div><p class="link">${LINKS.zalo}</p></section>
<section><h2>Máy bảng, trên Chrome</h2><p>Mở link trên máy tính, bật chế độ thiết bị</p><div class="qr">${svg(LINKS.web)}</div><p class="link">${LINKS.web}</p></section></main>
<footer>Khi có bản mới: trong Zalo thì <b>đóng hẳn app rồi quét hoặc mở lại</b>, trên Chrome thì <b>tải lại trang</b>.</footer>`;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    for (const [name, url] of Object.entries(LINKS)) {
      const side = (33 + QUIET * 2) * CELL;
      await page.setViewportSize({ width: side, height: side });
      await page.setContent(`<body style="margin:0"><div style="width:${side}px">${svg(url)}</div>`);
      const png = await page.screenshot({ path: path.join(OUT, `qr-${name}.png`) });
      const grid = await page.evaluate(async ([src, cell, quiet]) => {
        const image = new Image(); image.src = src; await image.decode();
        const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height });
        const pen = canvas.getContext("2d"); pen.drawImage(image, 0, 0);
        return Array.from({ length: 33 }, (_, r) => Array.from({ length: 33 }, (_, c) => (pen.getImageData((c + quiet + 0.5) * cell, (r + quiet + 0.5) * cell, 1, 1).data[0] < 128 ? 1 : 0)));
      }, [`data:image/png;base64,${png.toString("base64")}`, CELL, QUIET]);
      const read = decode(grid);
      if (read !== url) throw new Error(`QR ${name} đọc ra "${read}"`);
      console.log(`qr-${name}.png đọc đúng: ${read}`);
    }
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.setContent(card);
    await page.screenshot({ path: path.join(OUT, "the-tester.png"), fullPage: true });
  } finally { await browser.close(); }
})().catch((error) => { console.error(error.message); process.exit(1); });
