/* Bộ chạy kiểm thử hệ thống. Xem hướng dẫn ở đầu scripts/qa/lib.cjs. */
"use strict";

const os = require("node:os");
const lib = require("./lib.cjs");
const { fs, path } = lib;

const args = Object.fromEntries(process.argv.slice(2).map((arg) => {
  const [key, value = "true"] = arg.replace(/^--/, "").split("=");
  return [key, value];
}));
const onlyLayers = args.only ? args.only.split(",").map((item) => item.toUpperCase()) : null;
const onlyIds = args.id ? args.id.split(",") : null;
const POOL = Number(args.pool ?? 4);
/** `--min-free=1000`: chờ máy còn trống chừng này MB rồi mới chạy ca kế tiếp (tối đa ba phút), dùng khi máy đang bận việc khác. */
const MIN_FREE_BYTES = Number(args["min-free"] ?? 0) * 1024 * 1024;
const waitForMemory = async () => {
  for (let left = 60; left && os.freemem() < MIN_FREE_BYTES; left -= 1) await lib.sleep(3000);
};
/** `--slow=2`: máy đang bận, cho mỗi ca gấp đôi thời gian. */
const SLOW = Number(args.slow ?? 1);
const CASE_TIMEOUT_MS = 120_000;

/**
 * `--resume`: lần chạy trước bị tắt ngang (máy hết bộ nhớ) thì chạy tiếp, giữ các ca đã ĐẠT.
 * Dấu vân tay là lần sửa gần nhất của mã app và mã ca: sửa bất cứ tệp nào thì chạy lại từ đầu.
 */
const PROGRESS_FILE = path.join(lib.ROOT, ".tmp", "qa-dang-chay.json");
const newestEdit = (dir) => fs.readdirSync(dir, { withFileTypes: true }).reduce((latest, entry) => {
  const target = path.join(dir, entry.name);
  return Math.max(latest, entry.isDirectory() ? newestEdit(target) : fs.statSync(target).mtimeMs);
}, 0);
const fingerprint = Math.max(...["src", "public", "scripts/qa"].map((dir) => newestEdit(path.join(lib.ROOT, dir))));
const readProgress = () => {
  if (!args.resume || !fs.existsSync(PROGRESS_FILE)) return {};
  const saved = JSON.parse(fs.readFileSync(PROGRESS_FILE, "utf8"));
  return saved.fingerprint === fingerprint ? saved.passed : {};
};

const LAYERS = [
  ["UI", "1. UI/UX & Frontend"],
  ["BL", "2. Business Logic & Workflow"],
  ["DB", "3. Data & Database"],
  ["CS", "4. Cache & State"],
  ["API", "5. API & Integration"],
  ["SEC", "6. Security"],
  ["PERF", "7. Performance"],
  ["INFRA", "8. Server & Infrastructure"],
  ["HA", "9. Load Balancing & HA"],
];

const allCases = ["ui", "input", "flow", "tester", "sweep", "request", "logic", "data", "api", "security", "perf", "server"].flatMap((name) => {
  const file = path.join(__dirname, `cases-${name}.cjs`);
  return fs.existsSync(file) ? require(file) : [];
});
const duplicate = allCases.map((item) => item.id).find((id, index, ids) => ids.indexOf(id) !== index);
if (duplicate) throw new Error(`Trùng Test ID: ${duplicate}`);

const selected = allCases.filter((item) => {
  const layer = item.id.split("_")[1];
  if (onlyIds) return onlyIds.includes(item.id);
  return !onlyLayers || onlyLayers.includes(String(layer).toUpperCase());
});

const CRASHED = /has been closed|Page crashed|Target closed|ERR_INSUFFICIENT_RESOURCES|ERR_CONNECTION_(REFUSED|RESET)|Máy chủ .* không sẵn sàng/;

const withTimeout = (promise, ms, label) => Promise.race([
  promise,
  new Promise((_, reject) => setTimeout(() => reject(new Error(`Quá ${ms / 1000}s: ${label}`)), ms)),
]);

const main = async () => {
  const started = Date.now();
  const passed = readProgress();
  const kept = new Set(Object.keys(passed));
  // Máy chủ chỉ mở khi có ca cần, tắt khi không còn ca nào cần, và mở lại nếu bị hệ điều hành tắt vì hết bộ nhớ:
  // bốn máy chủ cùng mở với Chromium là quá sức máy 8 GB.
  const START = {
    mock: () => lib.startVite("order-preview", lib.PORTS.mock, { VITE_DEV_MOCK_LATENCY_MS: String(lib.MOCK_LATENCY_MS) }),
    http: () => lib.startVite("backend-preview", lib.PORTS.http, { VITE_USE_DEV_MOCK: "false", VITE_ENABLE_ORDERS: "true" }),
    dist: () => lib.startDist(lib.PORTS.dist),
    catalogue: () => lib.startVite("dev-preview", lib.PORTS.catalogue, {}),
  };
  const servers = {};
  const starting = {};
  // Vite dịch mã ở lần mở đầu: mở trước một lượt để ca đầu tiên không bị tính cả thời gian đó.
  const warmUp = async (server) => {
    const session = await lib.openSession(await getBrowser(), server, {});
    try {
      await session.page.goto(session.url("/home"), { timeout: 60_000 });
      await session.page.waitForSelector(".hn-shell", { timeout: 60_000 });
    } catch { /* ca chạy sau sẽ báo lỗi thật */ } finally { await session.close().catch(() => undefined); }
  };
  // `alsoEnv`: ca cần thêm một máy chủ nữa ngoài `env` (ví dụ đối chiếu bản bật và chưa bật đặt hàng).
  const envsOf = (item) => (item.run && !kept.has(item.id) ? [item.env, ...(item.alsoEnv ?? [])].filter((env) => env in START) : []);
  const ensureServer = async (env) => {
    if (servers[env]?.alive()) return;
    starting[env] ??= START[env]().then(async (server) => { await warmUp(server); servers[env] = server; }).finally(() => { delete starting[env]; });
    await starting[env];
  };
  const waiting = {};
  selected.forEach((item) => envsOf(item).forEach((env) => { waiting[env] = (waiting[env] ?? 0) + 1; }));
  const releaseServers = (item) => envsOf(item).forEach((env) => {
    waiting[env] -= 1;
    if (waiting[env] === 0) { servers[env]?.stop(); delete servers[env]; }
  });
  // Các ca dùng chung máy chủ chạy liền nhau; ca cần hai máy chủ đứng ở chỗ giao nhau.
  const rank = (item) => ({ catalogue: 0, mock: item.alsoEnv?.length ? 2 : 1, http: 3, dist: 4 })[item.env] ?? 5;
  // Máy hết bộ nhớ thì Chromium sập: mở lại cho ca sau, không để một lần sập kéo mọi ca còn lại trượt theo.
  let opening = null;
  let browser = null;
  const getBrowser = async () => {
    if (browser?.isConnected()) return browser;
    opening ??= lib.chromium.launch().then((next) => { browser = next; return next; }).finally(() => { opening = null; });
    return opening;
  };
  await getBrowser();
  console.log(`Chạy ${selected.length} test case…`);

  const results = new Map();
  const runCase = async (item) => {
    if (kept.has(item.id)) return passed[item.id];
    if (item.na) return { status: "N/A", evidence: item.na };
    if (item.blocked) return { status: "BLOCKED", evidence: item.blocked };
    const sessions = [];
    const t = {
      lib, servers,
      open: async (options = {}) => {
        const server = servers[options.env ?? item.env];
        const session = await lib.openSession(await getBrowser(), server, options);
        sessions.push(session);
        return session;
      },
    };
    let begun = Date.now();
    try {
      await waitForMemory();
      await Promise.all(envsOf(item).map(ensureServer));
      begun = Date.now();
      const outcome = await withTimeout(item.run(t), (item.timeoutMs ?? CASE_TIMEOUT_MS) * SLOW, item.id);
      // Ca có thể trả { evidence, waived }: đạt nhưng dựa trên ngoại lệ đã ghi nhận, phải hiện rõ trong báo cáo.
      const detailed = outcome !== null && typeof outcome === "object";
      const evidence = detailed ? outcome.evidence : outcome;
      return { status: "PASS", evidence: String(evidence ?? ""), ...(detailed && outcome.waived ? { waived: String(outcome.waived) } : {}), ms: Date.now() - begun };
    } catch (error) {
      if (error instanceof lib.Blocked) return { status: "BLOCKED", evidence: error.message, ms: Date.now() - begun };
      await Promise.all(sessions.map((session, index) => session.screenshot(path.join(lib.TMP, `${item.id}-${index}.png`))));
      return { status: "FAIL", evidence: String(error?.message ?? error).split("\n").slice(0, 6).join(" ⏎ "), ms: Date.now() - begun };
    } finally {
      await Promise.all(sessions.map((session) => session.close().catch(() => undefined)));
    }
  };

  const report = (item, result) => {
    results.set(item.id, result);
    // Chạy lẻ vài ca (không có --resume) thì không đụng tới tiến độ của lần chạy đầy đủ.
    if (result.status === "PASS" && (args.resume || (!onlyIds && !onlyLayers))) {
      passed[item.id] = result;
      fs.mkdirSync(path.dirname(PROGRESS_FILE), { recursive: true });
      fs.writeFileSync(PROGRESS_FILE, JSON.stringify({ fingerprint, passed }));
    }
    const mark = { PASS: "✔", FAIL: "✘", BLOCKED: "■", "N/A": "·" }[result.status];
    console.log(`${mark} ${item.id} ${result.status}${result.ms ? ` (${result.ms}ms)` : ""} ${result.status === "PASS" ? (result.waived ? `(có ${result.waived})` : "") : `— ${result.evidence}`}`.trimEnd());
  };

  const parallel = selected.filter((item) => !item.serial).sort((a, b) => rank(a) - rank(b));
  const serial = selected.filter((item) => item.serial).sort((a, b) => rank(a) - rank(b));
  let cursor = 0;
  if (kept.size) console.log(`Chạy tiếp: giữ ${kept.size} ca đã đạt.`);
  await Promise.all(Array.from({ length: POOL }, async () => {
    while (cursor < parallel.length) {
      const item = parallel[cursor];
      cursor += 1;
      report(item, await runCase(item));
      releaseServers(item);
    }
  }));
  for (const item of serial) {
    report(item, await runCase(item));
    releaseServers(item);
  }

  // Ca trượt được chạy lại một lần, lần lượt từng ca (loại nhiễu do chạy song song). Ca đạt ở lần hai được ghi rõ.
  for (const item of selected.filter((entry) => results.get(entry.id)?.status === "FAIL" && !entry.owner)) {
    const first = results.get(item.id);
    let again = await runCase(item);
    // Trình duyệt sập không phải kết quả của ca: thử tiếp, tối đa hai lần nữa.
    for (let left = 2; left && again.status === "FAIL" && CRASHED.test(again.evidence); left -= 1) again = await runCase(item);
    if (again.status === "PASS") again.evidence = `${again.evidence} [đạt ở lần chạy lại; lần đầu trượt: ${first.evidence.slice(0, 160)}]`;
    console.log("↻ chạy lại:");
    report(item, again);
  }

  await browser?.close();
  Object.values(servers).forEach((server) => server.stop());

  const count = (status, layer) => selected.filter((item) => (!layer || item.id.split("_")[1] === layer) && results.get(item.id)?.status === status).length;
  const waivedCount = selected.filter((item) => results.get(item.id)?.waived).length;
  console.log(`\nTổng: ${selected.length} | PASS ${count("PASS")}${waivedCount ? ` (${waivedCount} ca có ngoại lệ)` : ""} | FAIL ${count("FAIL")} | BLOCKED ${count("BLOCKED")} | N/A ${count("N/A")} | ${Math.round((Date.now() - started) / 1000)}s`);

  if (!onlyLayers && !onlyIds && args.report !== "false") {
    const outDir = path.join(lib.ROOT, "docs", "qa");
    fs.mkdirSync(outDir, { recursive: true });
    const rows = selected.map((item) => ({ owner: item.owner, id: item.id, layer: item.layer, kind: item.kind, name: item.name, pre: item.pre, steps: item.steps, expected: item.expected, ...results.get(item.id) }));
    fs.writeFileSync(path.join(outDir, "ket-qua-kiem-thu.json"), `${JSON.stringify({ generated_at: new Date().toISOString(), backend: lib.BACKEND_ORIGIN, results: rows.map(({ id, status, evidence, waived, ms }) => ({ id, status, ...(waived ? { waived } : {}), evidence, ms })) }, null, 2)}\n`);
    const cell = (value) => String(value ?? "").replace(/\|/g, "\\|").replace(/\n/g, "<br>");
    const statusCell = (status, owner, waived) => ({ PASS: waived ? `\`[x] PASS\` (có ${waived})` : "`[x] PASS`", FAIL: owner ? `\`[ ] FAIL\` (chờ ${owner})` : "`[ ] FAIL`", BLOCKED: "`[ ] BLOCKED`", "N/A": "`N/A`" }[status]);
    const lines = [];
    lines.push("| Lớp | Tổng | PASS | FAIL | BLOCKED | N/A |", "| :--- | ---: | ---: | ---: | ---: | ---: |");
    LAYERS.forEach(([code, title]) => {
      const total = selected.filter((item) => item.id.split("_")[1] === code).length;
      lines.push(`| ${title} | ${total} | ${count("PASS", code)} | ${count("FAIL", code)} | ${count("BLOCKED", code)} | ${count("N/A", code)} |`);
    });
    lines.push(`| **Tổng** | **${selected.length}** | **${count("PASS")}** | **${count("FAIL")}** | **${count("BLOCKED")}** | **${count("N/A")}** |`, "");
    if (waivedCount) lines.push(`Trong số PASS có ${waivedCount} ca đạt kèm ngoại lệ đã ghi nhận: ${rows.filter((row) => row.waived).map((row) => row.id).join(", ")}.`, "");
    LAYERS.forEach(([code, title]) => {
      const layerRows = rows.filter((row) => row.id.split("_")[1] === code);
      if (!layerRows.length) return;
      lines.push(`### ${title}`, "", "| Test ID | Tầng hệ thống | Phân loại | Tên kịch bản | Điều kiện & Dữ liệu mẫu | Các bước thực hiện | Kết quả mong đợi | Trạng thái |", "| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |");
      layerRows.forEach((row) => lines.push(`| ${row.id} | ${cell(row.layer)} | ${cell(row.kind)} | ${cell(row.name)} | ${cell(row.pre)} | ${cell(row.steps)} | ${cell(row.expected)} | ${statusCell(row.status, row.owner, row.waived)} |`));
      lines.push("", "<details><summary>Bằng chứng / số đo của lớp này</summary>", "");
      layerRows.forEach((row) => lines.push(`- **${row.id}** (${row.status}): ${cell(row.evidence) || "—"}`));
      lines.push("", "</details>", "");
    });
    const reportFile = path.join(outDir, "BAO_CAO_KIEM_THU.md");
    const marker = "<!-- KET-QUA-TU-DONG -->";
    const head = fs.existsSync(reportFile) ? fs.readFileSync(reportFile, "utf8").split(marker)[0] : "# Báo cáo kiểm thử hệ thống\n\n";
    fs.writeFileSync(reportFile, `${head}${marker}\n\n_Lần chạy: ${new Date().toISOString()} · máy chủ DEV: ${lib.BACKEND_ORIGIN}_\n\n${lines.join("\n")}\n`);
    console.log(`Đã ghi ${path.relative(lib.ROOT, reportFile)}`);
  }
  process.exit(count("FAIL") ? 1 : 0);
};

main().catch((error) => { console.error(error); process.exit(2); });
