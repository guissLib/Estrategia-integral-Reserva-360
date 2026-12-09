import { BASE_OPTIONS, FUNCTIONAL_THRESHOLDS, sampleThresholds, executeUserFlow, buildSummary } from "./common.js";

/** P3 – STRESS: mantener cada escalón dos minutos para detectar dónde empieza la degradación. */
export const options = {
  ...BASE_OPTIONS,
  scenarios: {
    stress: {
      executor: "ramping-vus", startVUs: 10,
      stages: [
        { duration: "2m", target: 10 },
        { duration: "0s", target: 20 }, { duration: "2m", target: 20 },
        { duration: "0s", target: 30 }, { duration: "2m", target: 30 },
        { duration: "0s", target: 40 }, { duration: "2m", target: 40 },
      ],
      gracefulRampDown: "12s", gracefulStop: "12s",
    },
  },
  // El p95 se compara por escalón; no es una condición de aprobación en Stress.
  thresholds: { ...FUNCTIONAL_THRESHOLDS, ...sampleThresholds("stress") },
};

export default function () { executeUserFlow(); }
export function handleSummary(data) { return buildSummary("stress", data); }
