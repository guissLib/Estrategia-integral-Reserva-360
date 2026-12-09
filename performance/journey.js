import http from "k6/http";
import exec from "k6/execution";
import { check, sleep } from "k6";
import { Counter } from "k6/metrics";

const profile = JSON.parse(open("./profiles.json"))[__ENV.PROFILE];
const gateway = __ENV.LOCAL_GATEWAY;
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(gateway)) throw Error("Falta el Gateway local del runner");
const results = new Counter("resultados_api");
const stages = [];
let target = profile.start;
for (const phase of profile.phases) {
  if (!phase.ramp && target !== phase.target) stages.push({ duration: "0s", target: phase.target });
  stages.push({ duration: `${phase.seconds}s`, target: phase.target });
  target = phase.target;
}

const thresholds = { checks: ["rate==1"], http_req_failed: ["rate<0.01"] };
for (const op of ["consulta", "reserva"]) {
  thresholds[`http_reqs{op:${op}}`] = ["count>0"];
  if (["smoke", "load"].includes(__ENV.PROFILE)) {
    thresholds[`http_req_duration{op:${op}}`] = [`p(95)<${op === "consulta" ? 800 : 1500}`];
  }
  for (const phase of profile.phases) thresholds[`http_reqs{op:${op},phase:${phase.name}}`] = ["count>0"];
}
export const options = {
  scenarios: { journey: { executor: "ramping-vus", startVUs: profile.start, stages,
    gracefulRampDown: "12s", gracefulStop: "12s" } },
  thresholds, maxRedirects: 0,
  systemTags: ["status", "name", "method", "check", "scenario", "expected_response", "error_code"],
  summaryTrendStats: ["avg", "min", "med", "max", "p(90)", "p(95)", "p(99)", "count"]
};

function phaseAt(elapsedMs) {
  let end = 0;
  for (const phase of profile.phases) {
    end += phase.seconds * 1000;
    if (elapsedMs < end) return phase.name;
  }
  return profile.phases[profile.phases.length - 1].name;
}
const expectedGet = http.expectedStatuses(200);
const expectedPost = http.expectedStatuses(201);
function observe(res, tags, name, verify) {
  let body;
  try { body = res.json(); } catch (_) { /* El check falla también con texto o timeout. */ }
  const valid = check(res, { [name]: () => !!body && verify(body) }, tags);
  results.add(1, { ...tags, status: String(res.status), code: body?.error?.code ||
    (res.error_code && !res.status ? `TRANSPORT_${res.error_code}` : valid ? "OK" : "INVALID_RESPONSE") });
}
export default function () {
  const start = Date.now();
  const phase = phaseAt(start - exec.scenario.startTime);
  const index = exec.scenario.iterationInTest;
  if (index >= 10_000) exec.test.abort("Semilla agotada: invalidar esta medición");
  const roomId = `PERF-${index}`, customerName = `QA ${index}`;
  const read = { op: "consulta", phase, name: "GET availability" };
  const write = { op: "reserva", phase, name: "POST bookings" };
  const get = http.get(`${gateway}/api/inventory/rooms/${roomId}/availability`,
    { tags: read, timeout: "5s", responseCallback: expectedGet });
  observe(get, read, "200: habitación solicitada y disponible", b => get.status === 200 &&
    b.roomId === roomId && b.available === true && typeof b.checkedAt === "string" && Number.isFinite(Date.parse(b.checkedAt)));
  const post = http.post(`${gateway}/api/bookings/bookings`, JSON.stringify({ roomId, customerName, nights: 2 }),
    { tags: write, timeout: "5s", responseCallback: expectedPost, headers: { "Content-Type": "application/json" } });
  observe(post, write, "201: reserva e identidad confirmadas", b => post.status === 201 &&
    typeof b.data?.id === "string" && b.data.id.trim() !== "" && b.data.roomId === roomId &&
    b.data.customerName === customerName && b.data.nights === 2 && b.data.status === "CONFIRMED" &&
    typeof b.data.createdAt === "string" && Number.isFinite(Date.parse(b.data.createdAt)));
  sleep(Math.max(0, 2000 - (Date.now() - start)) / 1000);
}
