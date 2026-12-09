// Regresiones del analizador, sin procesos HTTP ni carga adicional.
const test = require("node:test");
const assert = require("node:assert/strict");
const { validate, reconcileWrites } = require("./aggregate.cjs");
const { smoke } = require("./profiles.json");
const operation = status => ({ requests: 1, durationSamples: 1, checks: 1, errorSamples: 1,
  api: { OK: 1 }, http: { [status]: 1 }, checksFailed: 0, errors: 0 });
function sample() {
  const base = { consulta: operation(200), reserva: operation(201) };
  return { phases: { base }, total: base, diagnostics: { maxObservedVUs: 1, iterations: 1, droppedIterations: 0 } };
}
test("una muestra íntegra es válida", () => assert.deepEqual(validate(sample(), smoke), []));
for (const [name, change] of [
  ["201 con cuerpo inválido", d => Object.assign(d.phases.base.reserva, { checksFailed: 1, api: { INVALID_RESPONSE: 1 } })],
  ["409 por habitación ocupada", d => Object.assign(d.phases.base.reserva, { http: { 409: 1 }, api: { ROOM_UNAVAILABLE: 1 }, errors: 1 })],
  ["fallo de transporte", d => Object.assign(d.phases.base.consulta, { http: { 0: 1 }, api: { TRANSPORT_1050: 1 }, errors: 1 })],
  ["sin muestras de duración", d => { d.phases.base.consulta.durationSamples = 0; }],
  ["GET sin su POST", d => { d.phases.base.reserva.requests = 0; }],
  ["generador no alcanzó el perfil", d => { d.diagnostics.maxObservedVUs = 0; }]
]) test(`no acepta ${name}`, () => { const data = sample(); change(data); assert.ok(validate(data, smoke).length > 0); });

test("un 409 sin reserva falla funcionalmente pero no implica corrupción del listado", () => {
  const writes = { http: { 201: 9, 409: 1 }, api: { OK: 9, ROOM_UNAVAILABLE: 1 } };
  const state = { uniqueBookingIds: 9, uniqueBookedRooms: 9, held: 9, bookings: 9, invalidBookings: 0 };
  assert.deepEqual(reconcileWrites(writes, state), []);
  assert.ok(reconcileWrites(writes, { ...state, held: 10 }).length);
});
test("una escritura sin respuesta no permite deducir si quedó registrada", () => {
  const writes = { http: { 0: 1, 201: 9 }, api: { OK: 9, TRANSPORT_1050: 1 } };
  for (const n of [9, 10]) {
    const state = { uniqueBookingIds: n, uniqueBookedRooms: n, held: n, bookings: n, invalidBookings: 0 };
    assert.deepEqual(reconcileWrites(writes, state), ["1 escrituras con resultado incierto: no se reintentan ni se suponen rechazadas"]);
  }
});
