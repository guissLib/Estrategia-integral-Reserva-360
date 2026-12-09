const { fork } = require("node:child_process");
const path = require("node:path");

async function startService(name, { env = {}, port = 0, entry } = {}) {
  const file = entry || path.resolve(__dirname, `../../src/${name}.js`);
  const child = fork(path.join(__dirname, "serve.cjs"), [file, String(port)], {
    env: { ...process.env, ...env }, stdio: ["ignore", "ignore", "pipe", "ipc"], execArgv: []
  });
  let diagnostics = "";
  child.stderr.setEncoding("utf8").on("data", chunk => {
    diagnostics = (diagnostics + chunk).slice(-4096);
  });
  const closed = new Promise(resolve => child.once("close", resolve));
  async function stop() {
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGTERM");
    const timer = setTimeout(() => child.kill("SIGKILL"), 2000).unref();
    try { await closed; } finally { clearTimeout(timer); }
  }
  let timer;
  try {
    const address = await new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("exit", (code, signal) =>
        reject(new Error(`${name}: terminó (${code ?? signal}) antes de escuchar. ${diagnostics}`)));
      timer = setTimeout(() => reject(new Error(`${name}: no arrancó. ${diagnostics}`)), 10000);
      child.once("message", resolve);
    });
    const url = `http://127.0.0.1:${address.port}`;
    const health = await fetch(url + (name === "gateway" ? "/api/health" : "/health"), {
      signal: AbortSignal.timeout(3000)
    });
    if (!health.ok || (await health.json()).status !== "UP") throw new Error(`${name}: health inválido`);
    return { url, port: address.port, stop };
  } catch (error) {
    await stop();
    throw error;
  } finally { clearTimeout(timer); }
}

async function startStack({ inventoryEntry } = {}) {
  const started = [];
  async function stop() {
    for (const service of [...started].reverse()) await service.stop();
  }
  try {
    const inventory = await startService("inventory", { entry: inventoryEntry });
    started.push(inventory);
    const booking = await startService("booking", { env: { INVENTORY_URL: inventory.url } });
    started.push(booking);
    const gateway = await startService("gateway", { env: { INVENTORY_URL: inventory.url, BOOKING_URL: booking.url } });
    started.push(gateway);
    return { inventory, booking, gateway, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}
module.exports = { startService, startStack };
