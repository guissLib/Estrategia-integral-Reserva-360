// Regresiones del analizador, sin procesos HTTP ni carga adicional.
const test = require("node:test");
const assert = require("node:assert/strict");
const { validate, reconcileWrites, checkSummary } = require("./aggregate.cjs");
// Fichas mínimas del formato histórico (sin thresholds); no se necesita instalar k6 para el job validate.
const smoke = { id: "P1", phases: [{ name: "base", target: 1 }] };
const operation = status => ({ requests: 1, durationSamples: 1, checks: 1, errorSamples: 1,
  api: { OK: 1 }, http: { [status]: 1 }, checksFailed: 0, errors: 0, p95Ms: 1 });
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
  ["sin la fase planificada", d => { delete d.phases.base; }],
  ["GET sin su POST", d => { d.phases.base.reserva.requests = 0; }],
  ["generador no alcanzó el perfil", d => { d.diagnostics.maxObservedVUs = 0; }]
]) test(`no acepta ${name}`, () => { const data = sample(); change(data); assert.ok(validate(data, smoke).length > 0); });

for (const id of ["P1", "P2", "P3", "P4"]) {
  test(`${id} histórico: p95 en el límite solo bloquea Smoke y Load`, () => {
    const profile = { id, phases: smoke.phases };
    const data = sample();
    data.phases = Object.fromEntries(profile.phases.map(p => [p.name, data.total]));
    data.diagnostics.maxObservedVUs = Math.max(...profile.phases.map(p => p.target));
    for (const [op, limit] of [["consulta", 800], ["reserva", 1500]]) {
      data.total[op].p95Ms = limit - 0.01;
      assert.deepEqual(validate(data, profile), []);
      data.total[op].p95Ms = limit;
      assert.equal(validate(data, profile).length, ["P1", "P2"].includes(id) ? 1 : 0);
      data.total[op].p95Ms = 1;
    }
  });
}

test("Endurance rechaza una reserva lenta al final aunque el p95 total cumpla", async () => {
  const { planDe } = await import("./plan.mjs");
  const profile = planDe("endurance", {
    scenarios: { endurance: { executor: "constant-vus", vus: 4, duration: "15m0s" } },
    thresholds: { "http_req_duration{op:reserva,phase:final}": ["p(95)<1500"] },
  });
  assert.deepEqual(profile.phases.map(p => p.seconds), [300, 300, 300]);
  const data = sample();
  data.diagnostics.maxObservedVUs = 4;
  data.phases = Object.fromEntries(profile.phases.map(p => [p.name, structuredClone(data.total)]));
  assert.deepEqual(validate(data, profile), []);
  data.phases.final.reserva.p95Ms = 1500;
  assert.match(validate(data, profile).join("\n"), /reserva\/final/);
});

test("el informe conserva la rampa de Load y no cuenta como fase los saltos de Spike", async () => {
  const { planDe } = await import("./plan.mjs");
  function plan(nombre, stages) {
    return planDe(nombre, { scenarios: { [nombre]: { executor: "ramping-vus", startVUs: 1, stages } } }).phases;
  }
  assert.deepEqual(plan("load", [{ duration: "1m0s", target: 20 }, { duration: "4m0s", target: 20 }]), [
    { name: "rampa", seconds: 60, target: 20, ramp: true },
    { name: "meseta", seconds: 240, target: 20 },
  ]);
  const salto = (duration, target) => ({ duration, target });
  const spike = plan("spike", [salto("1m", 1), salto("0s", 40), salto("1m", 40), salto("0s", 1), salto("1m", 1)]);
  assert.deepEqual(spike.map(p => [p.name, p.target, p.seconds]), [["antes", 1, 60], ["pico", 40, 60], ["despues", 1, 60]]);
  assert.ok(spike.every(p => !p.ramp));
});

test("PASS exige cotejar muestras, p95 y umbrales presentes y aprobados en el resumen nativo", () => {
  const data = sample();
  const raw = { http_reqs: { count: 2 }, checks: { passes: 2, fails: 0, thresholds: { "rate==1": false } },
    http_req_failed: { value: 0, thresholds: { "rate<0.01": false } } };
  for (const [op, limit] of [["consulta", 800], ["reserva", 1500]]) {
    raw[`http_reqs{op:${op}}`] = { count: 1, thresholds: { "count>0": false } };
    raw[`http_reqs{op:${op},phase:base}`] = raw[`http_reqs{op:${op}}`];
    raw[`http_req_duration{op:${op}}`] = { count: 1, "p(95)": 1, thresholds: { [`p(95)<${limit}`]: false } };
  }
  assert.deepEqual(checkSummary(data, raw, smoke, true), []);
  for (const change of [
    r => { delete r["http_req_duration{op:consulta}"]; },
    r => { delete r["http_req_duration{op:reserva}"]["p(95)"]; },
    r => { r["http_req_duration{op:reserva}"]["p(95)"] = 2; },
    r => { r["http_req_duration{op:consulta}"].thresholds["p(95)<800"] = true; },
    r => { delete r.http_req_failed.thresholds; },
    r => { r["http_reqs{op:reserva,phase:base}"].count = 0; }
  ]) {
    const broken = structuredClone(raw);
    change(broken);
    assert.ok(checkSummary(data, broken, smoke, true).length > 0);
  }
});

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
