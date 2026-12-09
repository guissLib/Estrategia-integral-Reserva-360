const express = require("express");

const initialRooms = [
  { id: "R101", name: "Suite Andina", type: "Suite", pricePerNight: 120, capacity: 2, available: true },
  { id: "R102", name: "Habitación Ejecutiva", type: "Doble", pricePerNight: 85, capacity: 2, available: true },
  { id: "R103", name: "Habitación Familiar", type: "Familiar", pricePerNight: 150, capacity: 4, available: false }
];

function createApp(seed = initialRooms) {
  const rooms = seed.map(room => ({ ...room }));
  const app = express();
  app.use(express.json());
  app.get("/health", (_req, res) => res.json({ service: "inventory-api", status: "UP" }));
  app.get("/rooms", (_req, res) => res.json({ data: rooms }));
  app.get("/rooms/:id", (req, res) => {
    const room = rooms.find(r => r.id === req.params.id);
    if (!room) return res.status(404).json({ error: { code: "ROOM_NOT_FOUND", message: "Habitación no encontrada" } });
    res.json({ data: room });
  });
  app.get("/rooms/:id/availability", (req, res) => {
    const room = rooms.find(r => r.id === req.params.id);
    if (!room) return res.status(404).json({ error: { code: "ROOM_NOT_FOUND", message: "Habitación no encontrada" } });
    res.json({ roomId: room.id, available: room.available, checkedAt: new Date().toISOString() });
  });
  app.post("/rooms/:id/reserve", (req, res) => {
    const room = rooms.find(r => r.id === req.params.id);
    if (!room) return res.status(404).json({ error: { code: "ROOM_NOT_FOUND", message: "Habitación no encontrada" } });
    if (!room.available) return res.status(409).json({ error: { code: "ROOM_UNAVAILABLE", message: "La habitación no está disponible" } });
    room.available = false;
    res.status(200).json({ roomId: room.id, reserved: true, status: "HELD" });
  });
  return app;
}

const app = createApp();
module.exports = app;
module.exports.createApp = createApp;
if (require.main === module) {
  const port = Number(process.env.INVENTORY_PORT || 4001);
  app.listen(port, () => console.log(`Inventory API listening on ${port}`));
}
