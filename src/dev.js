const { spawn } = require("child_process");
const path = require("path");
const children = [];
const services = [
  ["inventory", { INVENTORY_PORT: "4001" }],
  ["booking", { BOOKING_PORT: "4002", INVENTORY_URL: "http://localhost:4001" }],
  ["gateway", { PORT: "3000", INVENTORY_URL: "http://localhost:4001", BOOKING_URL: "http://localhost:4002" }]
];

for (const [file, env] of services) {
  const child = spawn(process.execPath, [path.join(__dirname, `${file}.js`)], {
    stdio: "inherit", env: { ...process.env, ...env }
  });
  children.push(child);
}
function shutdown() {
  children.forEach(child => child.kill("SIGTERM"));
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
