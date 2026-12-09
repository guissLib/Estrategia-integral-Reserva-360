const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { startService } = require("../support/services.cjs");

const limits = { timeout: 45_000 };
const requestTimeout = 5_000;

async function service(t, name, options) {
  const instance = await startService(name, options);
  t.after(instance.stop);
  return instance;
}

function bookingFor(t, inventory) {
  return service(t, "booking", { env: { INVENTORY_URL: inventory.url } });
}

async function json(url, options = {}) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(requestTimeout) });
  assert.match(response.headers.get("content-type") || "", /application\/json/i);
  return { status: response.status, body: await response.json() };
}

async function list(booking) {
  const { status, body } = await json(`${booking.url}/bookings`);
  assert.equal(status, 200);
  assert.ok(Array.isArray(body.data), "GET /bookings debe devolver una lista");
  return body.data;
}

function post(booking, payload) {
  return json(`${booking.url}/bookings`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

function guest(label, roomId = "R101", nights = 2) {
  return { customerName: `Huésped QA ${label}`, roomId, nights };
}

async function availability(inventory, roomId, expected) {
  const { status, body } = await json(`${inventory.url}/rooms/${roomId}/availability`);
  assert.equal(status, 200);
  assert.equal(body.roomId, roomId);
  assert.equal(body.available, expected);
}

function errorIs(result, status, code) {
  assert.equal(result.status, status);
  assert.equal(result.body.error?.code, code);
  assert.equal(typeof result.body.error.message, "string");
  assert.ok(result.body.error.message.trim(), "El error debe tener un mensaje");
}

function confirmed(result, input) {
  assert.equal(result.status, 201);
  const record = result.body.data;
  assert.equal(typeof record.id, "string");
  assert.ok(record.id.trim(), "La reserva debe tener un ID");
  assert.equal(record.customerName, input.customerName);
  assert.equal(record.roomId, input.roomId);
  assert.equal(record.nights, input.nights);
  assert.equal(record.status, "CONFIRMED");
  return record;
}

// Registro independiente de las consultas de la propia prueba, que van directo a Inventory.
async function listen(t, handler) {
  const server = http.createServer(handler);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close(err => err ? reject(err) : resolve());
    server.closeAllConnections();
  }));
  return { url: `http://127.0.0.1:${server.address().port}` };
}

test("I1 | confirma y registra una reserva; Inventory deja de ofrecer R101", limits, async t => {
  const inventory = await service(t, "inventory");
  const booking = await bookingFor(t, inventory);
  const input = guest("I1");
  assert.deepEqual(await list(booking), []);
  await availability(inventory, input.roomId, true);

  const record = confirmed(await post(booking, input), input);
  assert.deepEqual(await list(booking), [record]);
  await availability(inventory, input.roomId, false);
  t.diagnostic(`201 ${record.id} CONFIRMED; listado 0 → 1; R101 disponible true → false`);
});

test("I2 | rechaza R103 tras consultar Inventory real, sin solicitar retención", limits, async t => {
  const inventory = await service(t, "inventory");
  const calls = [];
  const proxy = await listen(t, (req, res) => {
    const call = { method: req.method, path: req.url };
    calls.push(call);
    const upstream = http.request(`${inventory.url}${req.url}`, { method: req.method }, response => {
      call.status = response.statusCode;
      res.writeHead(response.statusCode, response.headers);
      response.pipe(res);
    });
    upstream.setTimeout(requestTimeout, () => upstream.destroy(new Error("Inventory no respondió")));
    upstream.on("error", () => { res.writeHead(502); res.end(); });
    req.pipe(upstream);
  });
  const booking = await bookingFor(t, proxy);
  const input = guest("I2", "R103");
  const before = await list(booking);
  assert.deepEqual(before, []);
  await availability(inventory, input.roomId, false);

  errorIs(await post(booking, input), 409, "ROOM_UNAVAILABLE");
  assert.deepEqual(await list(booking), before);
  await availability(inventory, input.roomId, false);
  assert.deepEqual(calls, [{ method: "GET", path: "/rooms/R103/availability", status: 200 }]);
  t.diagnostic("Inventory: 1 GET 200, 0 retenciones; Booking: 409 ROOM_UNAVAILABLE; listado 0; R103 ocupada");
});

test("I3 | propaga el error real de Inventory para R999 sin registrar reserva", limits, async t => {
  const inventory = await service(t, "inventory");
  const booking = await bookingFor(t, inventory);
  const input = guest("I3", "R999");
  const before = await list(booking);
  assert.deepEqual(before, []);
  const upstream = await json(`${inventory.url}/rooms/${input.roomId}/availability`);
  errorIs(upstream, 404, "ROOM_NOT_FOUND");

  const rejected = await post(booking, input);
  errorIs(rejected, 404, "ROOM_NOT_FOUND");
  assert.deepEqual(rejected.body, upstream.body);
  assert.deepEqual(await list(booking), before);
  t.diagnostic("Inventory y Booking: mismo 404 ROOM_NOT_FOUND y mismo cuerpo de error; listado 0");
});

test("I4 | nights: 0 devuelve 400 sin una sola llamada al espía de Inventory", limits, async t => {
  const calls = [];
  const spy = await listen(t, (req, res) => {
    calls.push(`${req.method} ${req.url}`);
    res.writeHead(500, { "content-type": "application/json" });
    res.end('{"error":{"code":"UNEXPECTED_CALL"}}');
  });
  const booking = await bookingFor(t, spy);
  const before = await list(booking);
  assert.deepEqual(before, []);

  errorIs(await post(booking, guest("I4", "R101", 0)), 400, "VALIDATION_ERROR");
  assert.deepEqual(await list(booking), before);
  assert.deepEqual(calls, [], "El payload inválido no debe alcanzar Inventory");
  t.diagnostic("400 VALIDATION_ERROR; llamadas al espía: 0; listado 0");
});

test("I5 | Inventory detenido: 503 saneado; recuperación en el mismo puerto sin reiniciar Booking", limits, async t => {
  let inventory = await startService("inventory");
  // El cierre también se ejecuta ante una aserción fallida en cualquier fase.
  t.after(async () => { if (inventory) await inventory.stop(); });
  const { url, port } = inventory;
  const booking = await bookingFor(t, inventory);
  const before = await list(booking);
  assert.deepEqual(before, []);
  await availability(inventory, "R101", true);
  await inventory.stop();
  inventory = undefined;
  await assert.rejects(fetch(`${url}/health`, { signal: AbortSignal.timeout(requestTimeout) }),
    { name: "TypeError" }, "El puerto de Inventory ya no debe aceptar conexiones");

  const rejected = await post(booking, guest("I5 caída"));
  errorIs(rejected, 503, "INVENTORY_SERVICE_UNAVAILABLE");
  assert.deepEqual(Object.keys(rejected.body), ["error"]);
  assert.deepEqual(Object.keys(rejected.body.error).sort(), ["code", "message"]);
  assert.doesNotMatch(rejected.body.error.message,
    /https?:\/\/|127\.0\.0\.1|localhost|ECONN[A-Z]+|fetch failed|\n\s*at\s/i);
  assert.deepEqual(await list(booking), before);

  inventory = await startService("inventory", { port });
  assert.equal(inventory.url, url);
  await availability(inventory, "R101", true);
  assert.deepEqual(await list(booking), before);
  const fresh = guest("I5 recuperación");
  const record = confirmed(await post(booking, fresh), fresh);
  assert.deepEqual(await list(booking), [record]);
  await availability(inventory, "R101", false);
  t.diagnostic(`Caída: 503 INVENTORY_SERVICE_UNAVAILABLE, listado 0; mismo puerto ${port}, nueva solicitud 201 ${record.id}; R101 ocupada`);
});

test("I6 | dos clientes compiten por R101; el único registro pertenece al ganador", limits, async t => {
  const inventory = await service(t, "inventory");
  const booking = await bookingFor(t, inventory);
  assert.deepEqual(await list(booking), []);
  await availability(inventory, "R101", true);
  const inputs = [guest("I6 Alfa", "R101", 2), guest("I6 Beta", "R101", 3)];
  // Cada respuesta conserva la identidad de su solicitud, no el orden de llegada.
  const attempts = await Promise.all(inputs.map(async input => ({ input, result: await post(booking, input) })));
  assert.deepEqual(attempts.map(({ result }) => result.status).sort((a, b) => a - b), [201, 409]);
  const winner = attempts.find(({ result }) => result.status === 201);
  const loser = attempts.find(({ result }) => result.status === 409);
  const record = confirmed(winner.result, winner.input);
  errorIs(loser.result, 409, "ROOM_UNAVAILABLE");
  assert.deepEqual(await list(booking), [record]);
  await availability(inventory, "R101", false);
  t.diagnostic(`201 ${record.id} para ${winner.input.customerName}; 409 para ${loser.input.customerName}; 1 reserva confirmada; R101 ocupada`);
});
