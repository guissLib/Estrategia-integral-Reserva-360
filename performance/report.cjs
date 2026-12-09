const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { aggregate, validate, reconcileWrites } = require("./aggregate.cjs");
const profiles = require("./profiles.json");
const directory = path.resolve(__dirname, "../qa-deliverables/05-performance");
const argv = process.argv.slice(2);
const write = argv[0] === "--write";
if (write) argv.shift();
if (argv.length !== 4) throw Error("Uso: node performance/report.cjs [--write] P1/result.json P2/result.json P3/result.json P4/result.json");
const read = f => JSON.parse(fs.readFileSync(f, "utf8"));
const records = argv.map(read);
const frames = Object.keys(profiles);
const out = [];
const line = (s = "") => out.push(s);
const fmt = x => Number.isFinite(x) ? x.toFixed(2) : "n/d";
const pct = n => `${fmt(n === null ? null : 100 * n)} %`;
const urls = argv.map(f => path.relative(directory, path.dirname(path.resolve(f))).split(path.sep).join("/"));
const codes = counts => Object.entries(counts).map(([k, v]) => `${k}×${v}`).join(", ") || "—";
const measurable = p => !!p && [p.consulta, p.reserva].every(b => b.requests > 0 &&
  b.durationSamples === b.requests && b.checks === b.requests && b.errorSamples === b.requests &&
  Number.isFinite(b.p95Ms) && Number.isFinite(b.errorRate));
const ref = p => measurable(p) && [p.consulta, p.reserva].every(b => b.errorRate < .01 && b.checksFailed === 0)
  && p.consulta.p95Ms < 800 && p.reserva.p95Ms < 1500;

function verifySummary(r, f) {
  const raw = read(path.join(path.dirname(f), "k6-summary.json")).metrics;
  const { consulta, reserva } = r.metrics.total;
  if (raw.http_reqs.count !== consulta.requests + reserva.requests ||
      raw.checks.passes !== consulta.checks + reserva.checks - consulta.checksFailed - reserva.checksFailed ||
      raw.checks.fails !== consulta.checksFailed + reserva.checksFailed ||
      Math.abs(raw.http_req_failed.value - (consulta.errors + reserva.errors) / raw.http_reqs.count) > 1e-10)
    throw Error(`${r.test}: los puntos no concuerdan con el resumen nativo`);
  for (const [phase, ops] of Object.entries(r.metrics.phases)) for (const [op, b] of Object.entries(ops)) {
    if (raw[`http_reqs{op:${op},phase:${phase}}`]?.count !== b.requests) throw Error(`${r.test}: muestra incorrecta en ${phase}/${op}`);
  }
  for (const [op, b] of Object.entries(r.metrics.total)) {
    const trend = raw[`http_req_duration{op:${op}}`];
    if (trend && (trend.count !== b.requests || Math.abs(trend["p(95)"] - b.p95Ms) > 1e-8))
      throw Error(`${r.test}: inconsistencia en p95 de ${op}`);
  }
}

async function verifyFiles() {
  for (const [i, r] of records.entries()) {
    if (r.profile !== frames[i] || !r.finishedAt || (i && records[i - 1].finishedAt > r.startedAt))
      throw Error("Se requieren cuatro intentos completos y secuenciales en orden P1–P4");
    if (r.result === "PASS" || r.metrics) {
      const points = await aggregate(path.join(path.dirname(argv[i]), "points.ndjson.gz"), r.workload);
      assert.deepEqual(points, r.metrics, `${r.test}: métricas distintas de los puntos originales`);
      if (r.result === "PASS") {
        assert.deepEqual([...validate(points, r.workload), ...reconcileWrites(points.total.reserva, r.postflight)], [], `${r.test}: evidencia inválida`);
      }
      if (r.result === "PASS" || fs.existsSync(path.join(path.dirname(argv[i]), "k6-summary.json"))) verifySummary(r, argv[i]);
    }
  }
}
function render() {
line("# Resultados locales · P1–P4 · §5.5 / R5");
line();
const done = records.filter(r => r.result === "PASS").length;
line(`**${done}/4 PASS.** Ventana UTC: ${records[0].startedAt} → ${records[3].finishedAt}. Cada perfil usó su propio Gateway, Booking e Inventory local y terminó antes del siguiente. [Método, umbrales y reproducción](README.md).`);
line();
const env = records[0].executor;
if (env) line(`Ejecutor de P1: ${env.os}, Node ${env.node}, ${env.k6}, ${env.ramGiB} GiB RAM. CPU: ${env.cpu || "modelo no expuesto"}; ${env.logicalCpus || "número de CPU lógicas no expuesto por os.cpus()"}. La ficha individual de cada ejecución incluye su entorno y los hashes SHA‑256 de las fuentes, helper, carga y lockfile. No se asigna un SHA de Git inexistente.`);
if (records.every(r => r.sha256)) {
  const varied = Object.keys(records[0].sha256).filter(f => new Set(records.map(r => r.sha256[f])).size > 1);
  if (varied.length) {
    line();
    line(`Comparabilidad: los hashes registrados al arrancar no fueron idénticos para ${varied.map(f => "`" + f + "`").join(", ")}. Los perfiles no representan cuatro copias idénticas del checkout; no atribuir pequeñas diferencias entre perfiles únicamente a los VU. Cada comparación por fases corresponde a una sola ejecución. Los resultados aprobados se verificaron de nuevo a partir de sus puntos originales.`);
  }
}
line();
line("| Caso | Resultado | VU máximo observado | GET 200 / GET | POST 201 / POST | Checks válidos / total | p95 GET / POST (ms) |");
line("|---|---|---:|---:|---:|---:|---:|");
for (const r of records) {
  if (!r.metrics) { line(`| ${r.test} ${r.profile} | ${r.result} | — | — | — | — | — |`); continue; }
  const { consulta: g, reserva: p } = r.metrics.total;
  line(`| ${r.test} ${r.profile} | ${r.result} | ${r.metrics.diagnostics.maxObservedVUs} | ${g.http[200] || 0}/${g.requests} | ${p.http[201] || 0}/${p.requests} | ${g.checks + p.checks - g.checksFailed - p.checksFailed}/${g.checks + p.checks} | ${fmt(g.p95Ms)} / ${fmt(p.p95Ms)} |`);
}
line();
line("## Mediciones por fase");
line();
line("`n` es el número de muestras de duración HTTP de esa operación. Errores es `http_req_failed`; los checks evalúan además el cuerpo. Los ritmos son operaciones/segundo sobre el tiempo nominal; el percentil se calcula sobre los puntos individuales, en milisegundos.");
line();
line("| Caso/fase | VU objetivo | s | Operación | n | p95 ms | op/s | Error HTTP | Checks fallidos / total | HTTP × frecuencia | Código API × frecuencia |");
line("|---|---:|---:|---|---:|---:|---:|---:|---:|---|---|");
for (const r of records) if (r.metrics) {
  for (const phase of r.workload.phases) for (const [op, b] of Object.entries(r.metrics.phases[phase.name])) {
    line(`| ${r.test}/${phase.name} | ${phase.ramp ? r.workload.start + "→" : ""}${phase.target} | ${phase.seconds} | ${op} | ${b.durationSamples} | ${fmt(b.p95Ms)} | ${fmt(b.opsPerSecond)} | ${pct(b.errorRate)} | ${b.checksFailed}/${b.checks} | ${codes(b.http)} | ${codes(b.api)} |`);
  }
}
line();
line("## Interpretación y decisiones");
line();
const [p1, p2, p3, p4] = records;
function failure(r) { line(`- **${r.test} ${r.result}:** ${r.issues.join("; ") || "sin conclusión válida"}. No usar para afirmar capacidad.`); }
if (p1.result !== "PASS") failure(p1); else line(`- **P1:** ${p1.metrics.total.reserva.requests} reservas constituyen un control funcional y de latencia, no una estimación estable de la cola de la distribución. Usar Smoke como gate rápido, no para dimensionamiento.`);
if (p2.result !== "PASS") failure(p2); else {
  const a = p2.metrics.phases.rampa, b = p2.metrics.phases.meseta;
  line(`- **P2:** al pasar de rampa a meseta, las reservas pasaron de ${fmt(a.reserva.opsPerSecond)} a ${fmt(b.reserva.opsPerSecond)} op/s; su p95 pasó de ${fmt(a.reserva.p95Ms)} a ${fmt(b.reserva.p95Ms)} ms. El gate de Load se cumple para el perfil completo. Conservar este perfil en CI y comparar regresiones en el mismo tipo de ejecutor; no mezclar con las muestras de Smoke.`);
}
if (p3.result !== "PASS") failure(p3);
if (p3.metrics && p3.workload.phases.every(f => measurable(p3.metrics.phases[f.name]))) {
  const first = p3.workload.phases.find(f => !ref(p3.metrics.phases[f.name]));
  const top = p3.metrics.phases.vu40;
  line(`- **P3:** ${first ? `el primer escalón que incumple la referencia es ${first.name}` : "ningún escalón medido incumplió la referencia de Load"}. En el escalón objetivo de 40 VU se midieron ${fmt(top.consulta.opsPerSecond + top.reserva.opsPerSecond)} operaciones/s y p95 GET/POST ${fmt(top.consulta.p95Ms)}/${fmt(top.reserva.p95Ms)} ms. ${first ? "Revisar códigos funcionales, datos y generador antes de atribuirlo a saturación." : "El límite no se alcanzó: no deducir una capacidad superior de este ensayo cerrado."}`);
} else if (p3.metrics) {
  line("- **P3:** muestreo incompleto; ver las fases medidas. No se puede determinar el primer escalón de degradación.");
}
if (p4.result !== "PASS") failure(p4);
if (p4.metrics && p4.workload.phases.every(f => measurable(p4.metrics.phases[f.name]))) {
  const { antes, pico, despues } = p4.metrics.phases;
  const recovered = ref(despues) && despues.reserva.http[201] > 0;
  line(`- **P4:** p95 POST antes/durante/después: ${fmt(antes.reserva.p95Ms)} / ${fmt(pico.reserva.p95Ms)} / ${fmt(despues.reserva.p95Ms)} ms. Después del pico hubo ${despues.reserva.http[201] || 0} respuestas 201 y ${pct(despues.reserva.errorRate)} de error en reservas. ${recovered ? (ref(pico) ? "Los objetivos se mantuvieron durante el pico y se cumplieron de nuevo después; no hubo un incumplimiento del que medir tiempo de recuperación." : "Se observó recuperación dentro del último minuto; estos datos agregados no dan un instante de recuperación.") : "No se observó recuperación de los objetivos en el último minuto."} No comparar estos percentiles como si las tres fases tuvieran igual tamaño de muestra.`);
} else if (p4.metrics) {
  line("- **P4:** faltan muestras comparables en alguna fase; la recuperación no es concluyente.");
}
line("- **Límite del diagnóstico:** las duraciones agrupan los saltos internos; procesos y generador comparten una máquina. No se muestrearon CPU, colas ni trazas por servicio. Para investigar una regresión, repetir la fase afectada y correlacionar el intervalo con métricas de proceso/event loop de cada servicio y del generador antes de proponer un cambio de código. La semilla de 10 000 filas y las búsquedas lineales son parte del ensayo, no una medición de costo aislada.");
line();
line("## Estado y fuentes primarias");
line();
for (const [i, r] of records.entries()) {
  const here = urls[i], artifactDir = path.resolve(path.dirname(argv[i]));
  const links = [["result.json", "ficha y hashes"], ["k6.log", "log/thresholds"], ["k6-summary.json", "resumen nativo"], ["points.ndjson.gz", "muestras k6"]]
    .filter(([f]) => fs.existsSync(path.join(artifactDir, f))).map(([f, label]) => `[${label}](${here}/${f})`).join(" · ");
  const d = r.postflight;
  line(`- ${r.test} (${r.profile}): ${r.preflight ? `inició con ${r.preflight.available} libres y ${r.preflight.bookings} reservas` : "sin preflight válido"}; ${d ? `finalizó con ${d.held} ocupadas, ${d.bookings} reservas, ${d.uniqueBookedRooms} habitaciones distintas reservadas y ${d.invalidBookings} reservas inválidas` : "sin postflight válido"}. ${links}.`);
}
line();
line("Regenerar y verificar este informe desde la raíz:");
line();
line("```sh");
line("node performance/report.cjs --write \\");
for (const [i, f] of argv.entries()) line(`  '${path.relative(path.resolve(__dirname, ".."), path.resolve(f))}'${i === 3 ? "" : " \\"}`);
line("```");
line();
if (write) fs.writeFileSync(path.join(directory, "resultados.md"), out.join("\n")); else process.stdout.write(out.join("\n"));
}
verifyFiles().then(render).catch(error => { console.error(error); process.exitCode = 1; });
