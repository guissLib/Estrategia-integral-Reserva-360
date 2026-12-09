const assert = require("node:assert/strict");
const { mkdirSync, writeFileSync } = require("node:fs");
const { startStack } = require("../tests/support/services.cjs");

async function validate() {
  const stack = await startStack();
  try {
    const read = async route => {
      const response = await fetch(stack.gateway.url + route, { signal: AbortSignal.timeout(5000) });
      assert.equal(response.status, 200, route);
      return response.json();
    };
    const { data: rooms } = await read("/api/inventory/rooms");
    assert.deepEqual(rooms.map(({ id, available }) => [id, available]), [
      ["R101", true], ["R102", true], ["R103", false]
    ]);
    assert.deepEqual((await read("/api/bookings/bookings")).data, []);
  } finally { await stack.stop(); }
}

(async () => {
  const report = { revision: process.env.GITHUB_SHA || null, node: process.version, at: new Date().toISOString() };
  try {
    await validate();
    report.status = "PASS";
  } catch (e) {
    report.status = "FAIL";
    report.error = e.message;
    process.exitCode = 1;
  } finally {
    mkdirSync("reports/validation", { recursive: true });
    writeFileSync("reports/validation/startup.json", JSON.stringify(report, null, 2) + "\n");
    console.log("Arranque y lectura por el Gateway:", report);
  }
})();
