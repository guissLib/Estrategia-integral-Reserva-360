const fs = require("node:fs");
const { createGunzip } = require("node:zlib");
const readline = require("node:readline");
const { pipeline } = require("node:stream/promises");

const latencyLimits = { consulta: 800, reserva: 1500 };
// Los informes originales P1–P4 no guardaban options.thresholds.
function p95Targets(profile) {
  const targets = [];
  if (!profile.thresholds) {
    if (["P1", "P2"].includes(profile.id)) for (const [op, limit] of Object.entries(latencyLimits))
      targets.push({ op, limit, key: `http_req_duration{op:${op}}` });
    return targets;
  }
  for (const [key, rules] of Object.entries(profile.thresholds)) {
    const tag = /^http_req_duration\{op:(consulta|reserva)(?:,phase:(\w+))?\}$/.exec(key);
    if (!tag) continue;
    for (const rule of rules) {
      const limit = /^p\(95\)<(\d+(?:\.\d+)?)$/.exec(rule);
      if (limit) targets.push({ key, op: tag[1], phase: tag[2], limit: Number(limit[1]) });
    }
  }
  return targets;
}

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
  for (const { name: phase } of profile.phases) {
    const ops = data.phases[phase];
    for (const op of Object.keys(latencyLimits)) {
      const b = ops?.[op];
      if (!b?.requests || b.durationSamples !== b.requests || b.checks !== b.requests ||
          b.errorSamples !== b.requests || b.api.OK !== b.requests ||
          b.checksFailed || b.errors || b.http[op === "consulta" ? 200 : 201] !== b.requests) {
        issues.push(`${phase}/${op}: muestra incompleta, HTTP inesperado o datos incorrectos`);
      }
    }
    if (ops?.consulta?.requests !== ops?.reserva?.requests) issues.push(`${phase}: flujo incompleto`);
  }
  for (const op of Object.keys(latencyLimits)) {
    if (!Number.isFinite(data.total[op].p95Ms)) issues.push(`p95 ${op}: sin muestras`);
  }
  for (const { op, phase, limit } of p95Targets(profile)) {
    const p95 = (phase ? data.phases[phase] : data.total)?.[op]?.p95Ms;
    if (!Number.isFinite(p95) || p95 >= limit)
      issues.push(`p95 ${op}/${phase || "total"}: ${p95 ?? "sin muestras"} ms; se exige < ${limit} ms`);
  }
  if (data.diagnostics.iterations !== data.total.reserva.requests || data.diagnostics.droppedIterations)
    issues.push("Iteraciones incompletas/perdidas");
  if (data.diagnostics.maxObservedVUs !== Math.max(...profile.phases.map(p => p.target)))
    issues.push("No se observó el máximo de VU planificado");
  return issues;
}

// En --summary-export de k6, false significa que el threshold NO fue cruzado.
function checkSummary(data, raw, profile, requirePass) {
  const issues = [];
  const { consulta, reserva } = data.total;
  const n = consulta.requests + reserva.requests;
  const failures = consulta.checksFailed + reserva.checksFailed;
  const near = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 1e-8;
  if (raw.http_reqs?.count !== n || raw.checks?.fails !== failures ||
      raw.checks?.passes !== consulta.checks + reserva.checks - failures ||
      (n && !near(raw.http_req_failed?.value, (consulta.errors + reserva.errors) / n)))
    issues.push("Los puntos no concuerdan con el resumen nativo (volumen, checks o errores)");
  function threshold(key, expression) {
    if (requirePass && raw[key]?.thresholds?.[expression] !== false)
      issues.push(`Umbral nativo ausente o incumplido: ${key} ${expression}`);
  }
  const rules = profile.thresholds ?? { checks: ["rate==1"], http_req_failed: ["rate<0.01"] };
  for (const [key, expressions] of Object.entries(rules))
    for (const expression of expressions) threshold(key, expression);
  for (const op of Object.keys(latencyLimits)) {
    const countKey = `http_reqs{op:${op}}`;
    threshold(countKey, "count>0");
    if (raw[countKey]?.count !== data.total[op].requests) issues.push(`Volumen nativo distinto: ${op}`);
    for (const { name } of profile.phases) {
      const key = `http_reqs{op:${op},phase:${name}}`;
      threshold(key, "count>0");
      if (raw[key]?.count !== data.phases[name][op].requests) issues.push(`Volumen nativo distinto: ${name}/${op}`);
    }
  }
  for (const { key, op, phase, limit } of p95Targets(profile)) {
    threshold(key, `p(95)<${limit}`);
    const b = (phase ? data.phases[phase] : data.total)[op];
    if (b.requests && (raw[key]?.count !== b.durationSamples || !near(raw[key]?.["p(95)"], b.p95Ms)))
      issues.push(`p95 nativo ausente o distinto: ${key}`);
  }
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
module.exports = { aggregate, validate, reconcileWrites, checkSummary, latencyLimits };
