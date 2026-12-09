const { createApp } = require("../../src/inventory.js");
module.exports = createApp(Array.from({ length: 10_000 }, (_, i) => ({
  id: `PERF-${i}`, name: `Laboratorio ${i}`, type: "Doble",
  pricePerNight: 85, capacity: 2, available: true
})));
