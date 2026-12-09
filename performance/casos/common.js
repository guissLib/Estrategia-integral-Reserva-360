import http from "k6/http";
import exec from "k6/execution";
import { check, sleep } from "k6";
import { Counter } from "k6/metrics";
import { planDe } from "../soporte/plan.mjs";
export { sampleThresholds } from "../soporte/plan.mjs";

// Todos los checks pasan y menos del 1 % de peticiones falla.
export const FUNCTIONAL_THRESHOLDS = { checks: ["rate==1"], http_req_failed: ["rate<0.01"] };
export const STANDARD_THRESHOLDS = {
  ...FUNCTIONAL_THRESHOLDS,
  "http_req_duration{op:consulta}": ["p(95)<800"],
  "http_req_duration{op:reserva}": ["p(95)<1500"],
};
export const BASE_OPTIONS = {
  maxRedirects: 0,
  systemTags: ["status", "name", "method", "check", "scenario", "expected_response", "error_code"],
  summaryTrendStats: ["avg", "min", "med", "max", "p(90)", "p(95)", "p(99)", "count"],
};

const resultados = new Counter("resultados_api");
const okGet = http.expectedStatuses(200), okPost = http.expectedStatuses(201);
const fechaValida = valor => typeof valor === "string" && Number.isFinite(Date.parse(valor));
let fases;
function faseActual(inicio) {
  fases ??= planDe(exec.scenario.name, exec.test.options).phases;
  let ms = inicio - exec.scenario.startTime;
  for (const fase of fases) {
    ms -= fase.seconds * 1000;
    if (ms < 0) return fase.name;
  }
  return fases[fases.length - 1].name;
}

function comprobar(res, tags, nombre, cumple) {
  let body;
  try { body = res.json(); } catch (_) { /* Un timeout o un cuerpo no JSON falla el check. */ }
  const valido = check(res, { [nombre]: () => !!body && cumple(body) }, tags);
  const fallo = !res.status && res.error_code ? `TRANSPORT_${res.error_code}` : "INVALID_RESPONSE";
  resultados.add(1, { ...tags, status: String(res.status), code: body?.error?.code || (valido ? "OK" : fallo) });
}

export function executeUserFlow() {
  const gateway = __ENV.LOCAL_GATEWAY;
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(gateway)) exec.test.abort("Se requiere el Gateway de laboratorio en loopback");
  const inicio = Date.now(), phase = faseActual(inicio);
  const turno = exec.scenario.iterationInTest;
  if (turno >= 10_000) exec.test.abort("Semilla agotada: invalidar esta medición");
  const roomId = `PERF-${turno}`;
  const reserva = { roomId, customerName: `QA ${turno}`, nights: 2 };

  // Consultar y después reservar la misma habitación. Cada iteración usa un ID distinto.
  const lectura = { op: "consulta", phase, name: "GET availability" };
  const get = http.get(`${gateway}/api/inventory/rooms/${roomId}/availability`,
    { tags: lectura, timeout: "5s", responseCallback: okGet });
  comprobar(get, lectura, "200: habitación solicitada y disponible", b => get.status === 200 &&
    b.roomId === roomId && b.available === true && fechaValida(b.checkedAt));

  const escritura = { op: "reserva", phase, name: "POST bookings" };
  const post = http.post(`${gateway}/api/bookings/bookings`, JSON.stringify(reserva),
    { tags: escritura, timeout: "5s", responseCallback: okPost, headers: { "Content-Type": "application/json" } });
  comprobar(post, escritura, "201: reserva e identidad confirmadas", ({ data }) => post.status === 201 &&
    typeof data?.id === "string" && data.id.trim() !== "" && data.status === "CONFIRMED" &&
    data.roomId === roomId && data.customerName === reserva.customerName &&
    data.nights === reserva.nights && fechaValida(data.createdAt));
  sleep(Math.max(0, 2000 - (Date.now() - inicio)) / 1000);
}

export function buildSummary(nombre, data) {
  const lineas = [`${nombre.toUpperCase()} · ${data.metrics.http_reqs?.values.count ?? 0} solicitudes`];
  for (const [metrica, info] of Object.entries(data.metrics)) {
    for (const [umbral, estado] of Object.entries(info.thresholds || {})) {
      lineas.push(`${estado.ok ? "OK" : "FALLO"}  ${metrica}: ${umbral}`);
    }
  }
  return { stdout: lineas.join("\n") + "\n" };
}
