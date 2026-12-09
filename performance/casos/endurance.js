import { BASE_OPTIONS, STANDARD_THRESHOLDS, sampleThresholds, executeUserFlow, buildSummary } from "./common.js";

/**
 * P5 – ENDURANCE: 4 usuarios constantes durante 15 minutos.
 * Comprueba que las reservas siguen funcionando y que el último tercio no se vuelve lento.
 */
export const options = {
  ...BASE_OPTIONS,
  scenarios: {
    endurance: { executor: "constant-vus", vus: 4, duration: "15m", gracefulStop: "12s" },
  },
  thresholds: {
    ...STANDARD_THRESHOLDS, // Checks 100 %, errores < 1 %, p95 global GET < 800 ms / POST < 1500 ms.
    ...sampleThresholds("endurance"),
    "http_req_duration{op:consulta,phase:final}": ["p(95)<800"],
    "http_req_duration{op:reserva,phase:final}": ["p(95)<1500"],
  },
};

export default function () {
  executeUserFlow();
}

export function handleSummary(data) {
  return buildSummary("endurance", data);
}
