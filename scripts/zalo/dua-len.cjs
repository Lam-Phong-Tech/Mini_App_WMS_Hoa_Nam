/**
 * Đưa bản thử (Testing) lên Zalo rồi mở thử trên máy chủ Zalo. Cần đăng nhập trước (dang-nhap.cjs).
 * Dùng: NODE_PATH=<nơi có playwright> node scripts/zalo/dua-len.cjs "mo ta ngan"
 * Tester dùng QR cố định docs/tester/qr-zalo.png, không gửi QR mới.
 */
const { spawnSync } = require("child_process"), fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "../.."), note = process.argv[2] ?? "ban thu";
const read = (name) => new RegExp(`^${name}="?([^"\\r\\n]*)`, "m").exec(fs.existsSync(path.join(ROOT, ".env")) ? fs.readFileSync(path.join(ROOT, ".env"), "utf8") : "")?.[1];
const token = read("ZMP_TOKEN");
if (!token) { console.error("Chưa đăng nhập Zalo: chạy node scripts/zalo/dang-nhap.cjs"); process.exit(1); }

const run = spawnSync(process.execPath, [path.join(ROOT, "node_modules/zmp-cli/index.js"), "deploy", "--testing", "--passive", "--mode", "order-preview", "--desc", note], { cwd: ROOT, encoding: "utf8", timeout: 240_000, env: { ...process.env, FORCE_COLOR: "0" } });
const log = `${run.stdout ?? ""}\n${run.stderr ?? ""}`.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").split(token).join("<ẩn>");
const version = [...log.matchAll(/Version: (\d+)\s/g)].pop()?.[1];
if (!version) { console.error(`Chưa lên được (mã ${run.status}):\n${log.split(/[\r\n]+/).filter((line) => line.trim()).slice(-12).join("\n")}`); process.exit(1); }

const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? files(path.join(dir, entry.name)) : [path.join(dir, entry.name)]));
if (files(path.join(ROOT, "www")).some((file) => fs.readFileSync(file).includes(token))) { console.error(`DỪNG: gói của bản ${version} có chứa mã đăng nhập, phải thu hồi bản này.`); process.exit(2); }
console.log(`Đã lên bản ${version}`);
const check = spawnSync(process.execPath, [path.join(__dirname, "kiem-ban-thu.cjs"), version], { cwd: ROOT, stdio: "inherit", timeout: 170_000 });
process.exit(check.status ?? 1);
