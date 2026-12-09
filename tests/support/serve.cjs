// One process per service: require() gets fresh in-memory state for every test.
// Port 0 is assigned atomically by the OS, even with multiple Playwright workers.
const [entry, port] = process.argv.slice(2);
const app = require(entry);
const server = app.listen(Number(port), "127.0.0.1", () => {
  process.send({ port: server.address().port });
});
// If the test runner is interrupted, its IPC pipe closes. Never leave a fixture running.
process.on("disconnect", () => process.exit(0));
