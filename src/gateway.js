const express = require("express");
const path = require("path");
const app = express();

const INVENTORY_URL = process.env.INVENTORY_URL || "http://localhost:4001";
const BOOKING_URL = process.env.BOOKING_URL || "http://localhost:4002";

app.use(express.static(path.join(__dirname, "..", "public")));

async function proxy(target, req, res) {
  try {
    const headers = { "content-type": req.headers["content-type"] || "application/json" };
    const options = { method: req.method, headers };
    if (!["GET", "HEAD"].includes(req.method)) options.body = JSON.stringify(req.body || {});
    const upstream = await fetch(`${target}${req.path}${req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : ""}`, options);
    const body = await upstream.text();
    res.status(upstream.status).type(upstream.headers.get("content-type") || "application/json").send(body);
  } catch (_error) {
    res.status(503).json({ error: { code: "UPSTREAM_UNAVAILABLE", message: "Servicio temporalmente no disponible" } });
  }
}
app.use(express.json());
app.use("/api/inventory", (req, res) => {
  req.path = req.path === "/" ? "/rooms" : req.path.replace(/^\/rooms/, "/rooms");
  proxy(INVENTORY_URL, req, res);
});
app.use("/api/bookings", (req, res) => {
  req.path = req.path === "/" ? "/bookings" : req.path.replace(/^\/bookings/, "/bookings");
  proxy(BOOKING_URL, req, res);
});
app.get("/api/health", (_req, res) => res.json({ service: "reserva360-gateway", status: "UP" }));

module.exports = app;
if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  app.listen(port, () => console.log(`Reserva360 UI/Gateway listening on ${port}`));
}
