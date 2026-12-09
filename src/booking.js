const express = require("express");
const app = express();
app.use(express.json());

const INVENTORY_URL = process.env.INVENTORY_URL || "http://localhost:4001";
const bookings = [];
let nextId = 1;

app.get("/health", (_req, res) => res.json({ service: "booking-api", status: "UP" }));
app.get("/bookings", (_req, res) => res.json({ data: bookings }));
app.post("/bookings", async (req, res) => {
  const { customerName, roomId, nights } = req.body || {};
  if (typeof customerName !== "string" || !customerName.trim() ||
      typeof roomId !== "string" || !Number.isInteger(nights) || nights < 1 || nights > 30) {
    return res.status(400).json({
      error: { code: "VALIDATION_ERROR", message: "customerName, roomId y nights (1-30) son obligatorios" }
    });
  }

  try {
    const availabilityResponse = await fetch(`${INVENTORY_URL}/rooms/${encodeURIComponent(roomId)}/availability`);
    const availability = await availabilityResponse.json();
    if (!availabilityResponse.ok) return res.status(availabilityResponse.status).json(availability);
    if (!availability.available) {
      return res.status(409).json({ error: { code: "ROOM_UNAVAILABLE", message: "La habitación no está disponible" } });
    }

    const reserveResponse = await fetch(`${INVENTORY_URL}/rooms/${encodeURIComponent(roomId)}/reserve`, { method: "POST" });
    const reserveResult = await reserveResponse.json();
    if (!reserveResponse.ok) return res.status(reserveResponse.status).json(reserveResult);

    const booking = {
      id: `B${String(nextId++).padStart(4, "0")}`,
      customerName: customerName.trim(),
      roomId,
      nights,
      status: "CONFIRMED",
      createdAt: new Date().toISOString()
    };
    bookings.push(booking);
    res.status(201).json({ data: booking });
  } catch (_error) {
    res.status(503).json({ error: { code: "INVENTORY_SERVICE_UNAVAILABLE", message: "No fue posible comunicarse con Inventario" } });
  }
});

module.exports = app;
if (require.main === module) {
  const port = Number(process.env.BOOKING_PORT || 4002);
  app.listen(port, () => console.log(`Booking API listening on ${port}; inventory=${INVENTORY_URL}`));
}
