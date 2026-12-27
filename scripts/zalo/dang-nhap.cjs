/**
 * Đăng nhập Zalo để đưa bản thử lên, chạy được trên Windows, macOS, Linux.
 * Mở http://localhost:3160 : trang luôn hiện mã còn hạn (mã Zalo chỉ sống 60 giây, hết hạn tự đổi mã khác).
 * Quét xong thì mã đăng nhập được ghi vào `.env` (không commit, không in ra) và lệnh kết thúc với mã 0.
 */
const http = require("http"), path = require("path"), fs = require("fs"), QRCode = require("qrcode");
const ROOT = path.join(__dirname, "../..");
process.chdir(ROOT);
if (!fs.existsSync(".env")) fs.writeFileSync(".env", "");
const cli = path.join(ROOT, "node_modules/zmp-cli");
const config = require(path.join(cli, "config")), env = require(path.join(cli, "utils/env")), zalo = require(path.join(cli, "login/utils/zalo-login"));

const APP_ID = "1760850009175431684", PORT = 3160, LIFE_S = 58, MINUTES = Number(process.argv[2] ?? 15);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const view = { state: "loading", svg: "", until: 0 };

const PAGE = `<!doctype html><html lang="vi"><meta charset="utf-8"><title>Đăng nhập Zalo để đưa bản thử lên</title><style>
body{margin:0;min-height:100vh;display:grid;place-content:center;justify-items:center;gap:14px;padding:24px;text-align:center;color:#0d1f29;background:#fff;font:18px/1.5 "Segoe UI",Arial,sans-serif}
h1{margin:0;font-size:26px;color:#0b4f6e}p{margin:0;max-width:34em}#qr{width:min(340px,80vw);aspect-ratio:1}#qr svg{width:100%;height:100%}#note{color:#4b5f6a;font-variant-numeric:tabular-nums}</style>
<h1 id="title">Quét mã để đăng nhập Zalo</h1><p id="lead">Mở Zalo trên điện thoại, chọn quét mã QR, quét mã dưới đây rồi bấm đồng ý. Dùng tài khoản quản trị của Mini App Hoa Nam.</p>
<div id="qr"></div><p id="note" role="status">Đang lấy mã…</p><script>
const $=(id)=>document.getElementById(id);let last="";
const tick=async()=>{let v;try{v=await(await fetch("/state")).json()}catch{if(last!=="success"){$("note").textContent="Phiên đăng nhập đã đóng."; $("qr").innerHTML=""}return}
if(v.state==="success"){last="success";$("title").textContent="Đã đăng nhập";$("lead").textContent="Bản mới đang được đưa lên Zalo. Bạn có thể đóng trang này.";$("qr").innerHTML="";$("note").textContent="";return}
if(v.svg!==last){last=v.svg;$("qr").innerHTML=v.svg}$("note").textContent=v.state==="waiting"?"Mã còn dùng được "+Math.max(0,Math.round((v.until-Date.now())/1000))+" giây, hết hạn sẽ tự đổi mã mới":"Đang lấy mã…";setTimeout(tick,1000)};tick()</script></html>`;

const server = http.createServer((request, response) => {
  if (request.url === "/state") { response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }); response.end(JSON.stringify(view)); return; }
  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }); response.end(PAGE);
});

const login = async () => {
  const end = Date.now() + MINUTES * 60_000;
  while (Date.now() < end) {
    const { data: asked } = await zalo.getQRCode(APP_ID);
    if (!asked || asked.err < 0 || !asked.data?.loginUrl || !asked.data.zmpsk) throw new Error(`Zalo không trả mã đăng nhập: ${asked?.msg ?? "không rõ lý do"}`);
    Object.assign(view, { state: "waiting", until: Date.now() + LIFE_S * 1000, svg: await QRCode.toString(asked.data.loginUrl, { type: "svg", errorCorrectionLevel: "M", margin: 2 }) });
    while (Date.now() < view.until) {
      await sleep(2000);
      const { data: checked } = await zalo.checkStatus(asked.data.zmpsk).catch(() => ({ data: null }));
      if (!checked) continue;
      if (checked.err === config.error_code.permission_denied) throw new Error("Tài khoản vừa quét không có quyền trên Mini App Hoa Nam.");
      if (checked.err === config.error_code.request_timeout) break;
      if (checked.err >= 0 && checked.data?.jwt) {
        env.setEnv(config.env.appId, APP_ID); env.setEnv(config.env.token, checked.data.jwt);
        view.state = "success"; view.svg = ""; return;
      }
    }
    Object.assign(view, { state: "loading", svg: "" });
  }
  throw new Error(`Hết ${MINUTES} phút mà chưa có ai quét.`);
};

server.on("error", (error) => { console.error(error.message); process.exit(1); });
server.listen(PORT, "127.0.0.1", () => {
  console.log(`Mở http://localhost:${PORT} để quét mã`);
  login().then(async () => { console.log("Đã đăng nhập"); await sleep(3000); process.exit(0); }, (error) => { console.error(error.message); process.exit(1); });
});
