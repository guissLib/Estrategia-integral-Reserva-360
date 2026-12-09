const { spawnSync } = require("node:child_process");
const { mkdirSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { verifyReport, verifyProvider } = require("./quality-gate.cjs");

const level = process.argv[2];
const entries = {
  integration: "tests/integration/booking.test.cjs",
  contract: "tests/contract/booking-inventory.test.cjs",
  ui: "playwright.config.cjs"
};
if (!Object.hasOwn(entries, level)) throw new Error("Suite desconocida: " + level);
const dir = `reports/${level}`;
const file = `${dir}/${level === "ui" ? "results.json" : "results.xml"}`;
mkdirSync(dir, { recursive: true });
rmSync(file, { force: true });
if (level === "contract") rmSync(`${dir}/provider.json`, { force: true });
const nodeArgs = level === "ui" ?
  [require.resolve("@playwright/test/cli"), "test", "--config", entries.ui] :
  ["--test", "--test-reporter=spec", "--test-reporter-destination=stdout",
    "--test-reporter=junit", `--test-reporter-destination=${file}`, entries[level]];
const result = spawnSync(process.execPath, nodeArgs, { stdio: "inherit" });
const gate = { level, at: new Date().toISOString(), revision: process.env.GITHUB_SHA || null, node: process.version };
try {
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`El ejecutor terminó con ${result.status ?? result.signal}`);
  gate.cases = verifyReport(level, file);
  if (level === "contract") gate.provider = verifyProvider(JSON.parse(readFileSync(`${dir}/provider.json`, "utf8")));
  gate.status = "PASS";
} catch (error) {
  gate.status = "FAIL";
  gate.reason = error.message;
  process.exitCode = 1;
} finally {
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/gate.json`, JSON.stringify(gate, null, 2) + "\n");
  console.log("Quality gate:", gate);
}
