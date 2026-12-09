import { BASE_OPTIONS, STANDARD_THRESHOLDS, sampleThresholds, executeUserFlow, buildSummary } from "./common.js";

/**
 * P1 – SMOKE: 1 usuario virtual durante 1 minuto.
 * Comprueba que se puede consultar y reservar antes de aplicar más carga.
 */
export const options = {
  ...BASE_OPTIONS,
  scenarios: {
    smoke: { executor: "constant-vus", vus: 1, duration: "1m", gracefulStop: "10s" },
  },
  // Checks 100 %, errores < 1 %, p95 consulta < 800 ms y reserva < 1500 ms.
  thresholds: { ...STANDARD_THRESHOLDS, ...sampleThresholds("smoke") },
};

export default function () {
  executeUserFlow();
}

export function handleSummary(data) {
  return buildSummary("smoke", data);
}
