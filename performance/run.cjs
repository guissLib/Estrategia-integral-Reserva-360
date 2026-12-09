const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { createHash } = require("node:crypto");
const { execFileSync, spawn } = require("node:child_process");
const { startStack } = require("../tests/support/services.cjs");
const { aggregate, validate, reconcileWrites, checkSummary } = require("./soporte/aggregate.cjs");
const profileName = process.argv[2];
if (process.argv.length !== 3 || !["smoke", "load", "endurance", "stress", "spike"].includes(profileName)) {
  console.error("Uso: npm run perf -- smoke|load|endurance|stress|spike");
  process.exit(2);
}
const entry = path.join(__dirname, "casos", `${profileName}.js`);
const config = path.join(__dirname, "soporte/k6-config.json");
const root = path.dirname(__dirname);
const stamp = new Date().toISOString();
const dir = path.join(root, "reports/performance", profileName, stamp.replace(/:/g, "-"));
fs.mkdirSync(dir, { recursive: true });
const filename = name => path.join(dir, name);
const persist = (name, data) => fs.writeFileSync(filename(name), JSON.stringify(data, null, 2) + "\n");
const signal = new AbortController();
for (const name of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(name, () => signal.abort(Error(name)));
const report = { risk: "R5", requirement: "§5.5", profile: profileName,
  startedAt: stamp, seedSize: 10_000, result: "BLOCKED", issues: [] };
const local = /^http:\/\/127\.0\.0\.1:\d+$/;
const k6 = fs.existsSync("/opt/homebrew/bin/k6") ? "/opt/homebrew/bin/k6" : "k6";

async function dataset(gateway) {
  async function get(route) {
    signal.signal.throwIfAborted();
    const r = await fetch(gateway + route, { redirect: "error", signal: AbortSignal.timeout(6000) });
    if (r.status !== 200) throw Error(`${route}: HTTP ${r.status}`);
    const { data } = await r.json();
    if (!Array.isArray(data)) throw Error(`${route}: no contiene una lista data`);
    return data;
  }
  const [rooms, bookings] = await Promise.all([get("/api/inventory/rooms"), get("/api/bookings/bookings")]);
  const ids = new Set(rooms.map(r => r.id));
  if (rooms.length !== 10_000 || ids.size !== 10_000 || rooms.some((r, i) =>
    !ids.has(`PERF-${i}`) || typeof r.available !== "boolean")) throw Error("Semilla distinta de PERF-0…9999");
  const held = new Set(rooms.filter(r => !r.available).map(r => r.id));
  const booked = new Set(bookings.map(b => b.roomId));
  const invalidBookings = bookings.filter(b => typeof b.id !== "string" || !b.id.trim() ||
    b.status !== "CONFIRMED" || !held.has(b.roomId) || b.customerName !== `QA ${b.roomId.slice(5)}` ||
    b.nights !== 2 || !Number.isFinite(Date.parse(b.createdAt))).length;
  // Booking añade cada confirmación al final de su lista. Conservar solo los extremos.
  const witness = b => ({ bookingId: b.id, roomId: b.roomId, createdAt: b.createdAt });
  return { rooms: rooms.length, available: rooms.length - held.size, held: held.size,
    bookings: bookings.length, uniqueBookingIds: new Set(bookings.map(b => b.id)).size,
    uniqueBookedRooms: booked.size, invalidBookings,
    confirmations: bookings.length ? { first: witness(bookings[0]), last: witness(bookings.at(-1)) } : null };
}
async function measure(gateway, seconds) {
  const args = ["run", "--quiet", "--no-color", "--no-usage-report", "--config", config,
    "--out", `json=${filename("points.ndjson.gz")}`, "--summary-export", filename("k6-summary.json"),
    "-e", `LOCAL_GATEWAY=${gateway}`, entry];
  const fd = fs.openSync(filename("k6.log"), "w");
  const child = spawn(k6, args, { stdio: ["ignore", fd, fd], cwd: root,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, NO_PROXY: "*", GODEBUG: "netdns=go" } });
  fs.closeSync(fd);
  let escalation;
  function terminate() {
    if (child.exitCode !== null || child.signalCode !== null || escalation) return;
    child.kill("SIGINT");
    escalation = setTimeout(() => child.kill("SIGKILL"), 6000);
  }
  const deadline = setTimeout(() => signal.abort(Error("Timeout del generador")), (seconds + 45) * 1000);
  signal.signal.addEventListener("abort", terminate);
  if (signal.signal.aborted) terminate();
  try {
    return await new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("close", (code, sig) => resolve({ code, signal: sig }));
    });
  } finally {
    clearTimeout(deadline); clearTimeout(escalation);
    signal.signal.removeEventListener("abort", terminate);
  }
}
async function run() {
  const { casos, planDe } = await import("./soporte/plan.mjs");
  report.test = casos[profileName].id;
  let stack;
  console.log(`${report.test} ${profileName}: ${path.relative(root, dir)}`);
  try {
    // El archivo JS del caso es la única fuente de duración, VU y umbrales.
    const inspected = execFileSync(k6, ["inspect", "--config", config, entry],
      { encoding: "utf8", timeout: 10000, env: { PATH: process.env.PATH, HOME: process.env.HOME } });
    const profile = report.workload = planDe(profileName, JSON.parse(inspected));
    const cpus = os.cpus();
    report.executor = { k6: execFileSync(k6, ["version"], { encoding: "utf8", timeout: 5000 }).trim(),
      node: process.version, os: `${os.type()} ${os.release()} ${os.arch()}`,
      cpu: cpus[0]?.model, logicalCpus: cpus.length, ramGiB: +(os.totalmem() / 2 ** 30).toFixed(2) };
    const files = ["src/inventory.js", "src/gateway.js", "src/booking.js", "tests/support/services.cjs",
      "tests/support/serve.cjs", `performance/casos/${profileName}.js`, "performance/casos/common.js",
      "performance/soporte/plan.mjs", "performance/soporte/aggregate.cjs", "performance/soporte/inventory.cjs",
      "performance/run.cjs", "performance/soporte/k6-config.json", "package-lock.json"];
    report.sha256 = Object.fromEntries(files.map(f => [f, createHash("sha256").update(fs.readFileSync(path.join(root, f))).digest("hex")]));
    stack = await startStack({ inventoryEntry: path.join(__dirname, "soporte/inventory.cjs") });
    if (![stack.inventory, stack.booking, stack.gateway].every(s => local.test(s.url))) throw Error("Se requiere loopback privado");
    report.preflight = await dataset(stack.gateway.url);
    if (report.preflight.available !== 10_000 || report.preflight.bookings !== 0) throw Error("Estado inicial no aislado");
    signal.signal.throwIfAborted();
    report.measurementStart = new Date().toISOString();
    persist("result.json", report);
    report.k6Exit = await measure(stack.gateway.url, profile.phases.reduce((s, p) => s + p.seconds, 0));
    report.measurementEnd = new Date().toISOString();
    report.result = "FAIL";
    if (report.k6Exit.code !== 0) report.issues.push(`k6 salió con ${report.k6Exit.code ?? report.k6Exit.signal}: ver k6.log`);
    signal.signal.throwIfAborted();
    report.postflight = await dataset(stack.gateway.url);
    await stack.stop(); stack = undefined;
    report.metrics = await aggregate(filename("points.ndjson.gz"), profile);
    report.issues.push(...validate(report.metrics, profile));
    report.issues.push(...reconcileWrites(report.metrics.total.reserva, report.postflight));
    const raw = JSON.parse(fs.readFileSync(filename("k6-summary.json"), "utf8"));
    report.issues.push(...checkSummary(report.metrics, raw.metrics, profile, report.k6Exit.code === 0));
    report.result = report.issues.length ? "FAIL" : "PASS";
  } catch (e) {
    report.issues.push(e.message);
    if (report.measurementStart) report.result = "FAIL";
  } finally {
    if (stack) try { await stack.stop(); } catch (e) { report.result = "FAIL"; report.issues.push(`Cleanup: ${e.message}`); }
    if (signal.signal.aborted) { report.issues.push(signal.signal.reason.message); report.result = "FAIL"; }
    report.finishedAt = new Date().toISOString();
    persist("result.json", report);
    console.log(`${report.test} ${report.result}`, ...report.issues);
    process.exitCode = report.result === "PASS" ? 0 : 1;
  }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
