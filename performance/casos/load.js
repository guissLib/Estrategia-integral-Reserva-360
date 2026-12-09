import { BASE_OPTIONS, STANDARD_THRESHOLDS, sampleThresholds, executeUserFlow, buildSummary } from "./common.js";

/**
 * P2 – LOAD: subir de 1 a 20 usuarios en 1 minuto y mantener 20 durante 4 minutos.
 * Comprueba que se mantienen los tiempos de respuesta con la carga de referencia.
 */
export const options = {
  ...BASE_OPTIONS,
  scenarios: {
    load: {
      executor: "ramping-vus", startVUs: 1,
      stages: [
        { duration: "1m", target: 20 },
        { duration: "4m", target: 20 },
      ],
      gracefulRampDown: "12s", gracefulStop: "12s",
    },
  },
  // Checks 100 %, errores < 1 %, p95 consulta < 800 ms y reserva < 1500 ms.
  thresholds: { ...STANDARD_THRESHOLDS, ...sampleThresholds("load") },
};

export default function () {
  executeUserFlow();
}

export function handleSummary(data) {
  return buildSummary("load", data);
}
