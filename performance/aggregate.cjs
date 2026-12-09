const fs = require("node:fs");
const { createGunzip } = require("node:zlib");
const readline = require("node:readline");
const { pipeline } = require("node:stream/promises");

function bucket() {
  return { requests: 0, errors: 0, errorSamples: 0, checks: 0, checksFailed: 0,
    http: {}, api: {}, durations: [] };
}
function incr(counts, key, n) { counts[key] = (counts[key] || 0) + n; }
function record(b, metric, value, tags) {
  switch (metric) {
    case "http_reqs": b.requests += value; incr(b.http, tags.status, value); break;
    case "http_req_duration": b.durations.push(value); break;
    case "http_req_failed": b.errors += value; b.errorSamples++; break;
    case "checks": b.checks++; b.checksFailed += 1 - value; break;
    case "resultados_api": incr(b.api, tags.code, value); break;
  }
}
function finish(b, seconds) {
  b.durations.sort((a, z) => a - z);
  const n = b.durations.length, i = (n - 1) * 0.95;
  // Percentil interpolado de k6 (no promedio de percentiles por fase).
  b.p95Ms = n ? b.durations[Math.floor(i)] + (i % 1) * (b.durations[Math.ceil(i)] - b.durations[Math.floor(i)]) : null;
  b.durationSamples = n;
  delete b.durations;
  b.opsPerSecond = b.requests / seconds;
  b.errorRate = b.errorSamples ? b.errors / b.errorSamples : null;
}
async function aggregate(path, profile) {
  const phases = {};
  const groups = () => ({ consulta: bucket(), reserva: bucket() });
  const total = groups();
  for (const phase of profile.phases) phases[phase.name] = groups();
  const input = createGunzip();
  const complete = pipeline(fs.createReadStream(path), input);
  // Observe both read and decompression errors even when readline closes early.
  complete.catch(() => {});
  const lines = readline.createInterface({ input, crlfDelay: Infinity });
  const diagnostics = { maxObservedVUs: 0, iterations: 0, droppedIterations: 0 };
  for await (const line of lines) {
    const sample = JSON.parse(line);
    if (sample.type !== "Point") continue;
    const { metric, data: { tags, value } } = sample;
    if (metric === "vus") diagnostics.maxObservedVUs = Math.max(diagnostics.maxObservedVUs, value);
    if (metric === "iterations") diagnostics.iterations += value;
    if (metric === "dropped_iterations") diagnostics.droppedIterations += value;
    if (!["http_reqs", "http_req_duration", "http_req_failed", "checks", "resultados_api"].includes(metric)) continue;
    const b = phases[tags.phase]?.[tags.op];
    if (!b) throw Error(`Métrica sin fase/operación: ${metric}`);
    record(b, metric, value, tags);
    record(total[tags.op], metric, value, tags);
  }
  await complete;
  const duration = profile.phases.reduce((s, p) => s + p.seconds, 0);
  for (const b of Object.values(total)) finish(b, duration);
  for (const phase of profile.phases) for (const b of Object.values(phases[phase.name])) finish(b, phase.seconds);
  return { diagnostics, phases, total };
}
function validate(data, profile) {
  const issues = [];
  for (const [phase, ops] of Object.entries(data.phases)) {
    for (const [op, b] of Object.entries(ops)) {
      if (!b.requests || b.durationSamples !== b.requests || b.checks !== b.requests ||
          b.errorSamples !== b.requests || b.api.OK !== b.requests ||
          b.checksFailed || b.errors || b.http[op === "consulta" ? 200 : 201] !== b.requests) {
        issues.push(`${phase}/${op}: muestra incompleta, HTTP inesperado o datos incorrectos`);
      }
    }
    if (ops.consulta.requests !== ops.reserva.requests) issues.push(`${phase}: flujo incompleto`);
  }
  if (data.diagnostics.iterations !== data.total.reserva.requests || data.diagnostics.droppedIterations)
    issues.push("Iteraciones incompletas/perdidas");
  if (data.diagnostics.maxObservedVUs !== Math.max(...profile.phases.map(p => p.target)))
    issues.push("No se observó el máximo de VU planificado");
  return issues;
}
// A rejected POST (notably 409) is a functional failure, not a missing booking.
// For a timeout/server error the write may have happened even without confirmation.
function reconcileWrites(writes, state) {
  const issues = [];
  const confirmed = writes.api.OK || 0;
  const ambiguous = Object.entries(writes.http).reduce((n, [status, count]) => {
    const s = Number(status);
    return n + (s === 0 || s >= 500 || (s >= 200 && s < 300) ? count : 0);
  }, 0) - confirmed;
  if ([state.uniqueBookingIds, state.uniqueBookedRooms, state.held].some(n => n !== state.bookings) || state.invalidBookings)
    issues.push("Inconsistencia entre el listado, los IDs y las habitaciones ocupadas");
  if (state.bookings < confirmed || state.bookings > confirmed + ambiguous)
    issues.push(`Estado final fuera de las escrituras posibles: ${confirmed} confirmadas, ${ambiguous} ambiguas, ${state.bookings} registradas`);
  if (ambiguous > 0) issues.push(`${ambiguous} escrituras con resultado incierto: no se reintentan ni se suponen rechazadas`);
  return issues;
}
module.exports = { aggregate, validate, reconcileWrites };
