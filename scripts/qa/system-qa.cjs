/* Bộ chạy kiểm thử hệ thống. Xem hướng dẫn ở đầu scripts/qa/lib.cjs. */
"use strict";

const lib = require("./lib.cjs");
const { fs, path } = lib;

const args = Object.fromEntries(process.argv.slice(2).map((arg) => {
  const [key, value = "true"] = arg.replace(/^--/, "").split("=");
  return [key, value];
}));
const onlyLayers = args.only ? args.only.split(",").map((item) => item.toUpperCase()) : null;
const onlyIds = args.id ? args.id.split(",") : null;
const POOL = Number(args.pool ?? 4);
const CASE_TIMEOUT_MS = 120_000;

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

const allCases = ["ui", "input", "flow", "tester", "sweep", "logic", "data", "api", "security", "perf", "server"].flatMap((name) => {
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

const withTimeout = (promise, ms, label) => Promise.race([
  promise,
  new Promise((_, reject) => setTimeout(() => reject(new Error(`Quá ${ms / 1000}s: ${label}`)), ms)),
]);

const main = async () => {
  // `alsoEnv`: ca cần thêm một máy chủ nữa ngoài `env` (ví dụ đối chiếu bản bật và chưa bật đặt hàng).
  const needs = new Set(selected.filter((item) => item.run).flatMap((item) => [item.env, ...(item.alsoEnv ?? [])]));
  const servers = {};
  const started = Date.now();
  const boot = [];
  if (needs.has("mock")) boot.push(lib.startVite("order-preview", lib.PORTS.mock, { VITE_DEV_MOCK_LATENCY_MS: String(lib.MOCK_LATENCY_MS) }).then((server) => { servers.mock = server; }));
  if (needs.has("http")) boot.push(lib.startVite("backend-preview", lib.PORTS.http, { VITE_USE_DEV_MOCK: "false", VITE_ENABLE_ORDERS: "true" }).then((server) => { servers.http = server; }));
  if (needs.has("dist")) boot.push(lib.startDist(lib.PORTS.dist).then((server) => { servers.dist = server; }));
  if (needs.has("catalogue")) boot.push(lib.startVite("dev-preview", lib.PORTS.catalogue, {}).then((server) => { servers.catalogue = server; }));
  await Promise.all(boot);
  const browser = await lib.chromium.launch();
  console.log(`Máy chủ sẵn sàng sau ${Math.round((Date.now() - started) / 1000)}s. Chạy ${selected.length} test case…`);

  const results = new Map();
  const runCase = async (item) => {
    if (item.na) return { status: "N/A", evidence: item.na };
    if (item.blocked) return { status: "BLOCKED", evidence: item.blocked };
    const sessions = [];
    const t = {
      lib, servers, browser,
      open: async (options = {}) => {
        const server = servers[options.env ?? item.env];
        const session = await lib.openSession(browser, server, options);
        sessions.push(session);
        return session;
      },
    };
    const begun = Date.now();
    try {
      const outcome = await withTimeout(item.run(t), item.timeoutMs ?? CASE_TIMEOUT_MS, item.id);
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
    const mark = { PASS: "✔", FAIL: "✘", BLOCKED: "■", "N/A": "·" }[result.status];
    console.log(`${mark} ${item.id} ${result.status}${result.ms ? ` (${result.ms}ms)` : ""} ${result.status === "PASS" ? (result.waived ? `(có ${result.waived})` : "") : `— ${result.evidence}`}`.trimEnd());
  };

  const parallel = selected.filter((item) => !item.serial);
  const serial = selected.filter((item) => item.serial);
  let cursor = 0;
  await Promise.all(Array.from({ length: POOL }, async () => {
    while (cursor < parallel.length) {
      const item = parallel[cursor];
      cursor += 1;
      report(item, await runCase(item));
    }
  }));
  for (const item of serial) report(item, await runCase(item));

  // Ca trượt được chạy lại một lần, lần lượt từng ca (loại nhiễu do chạy song song). Ca đạt ở lần hai được ghi rõ.
  for (const item of selected.filter((entry) => results.get(entry.id)?.status === "FAIL" && !entry.owner)) {
    const first = results.get(item.id);
    const again = await runCase(item);
    if (again.status === "PASS") again.evidence = `${again.evidence} [đạt ở lần chạy lại; lần đầu trượt: ${first.evidence.slice(0, 160)}]`;
    console.log("↻ chạy lại:");
    report(item, again);
  }

  await browser.close();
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
