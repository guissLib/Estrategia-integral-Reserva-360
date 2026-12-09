import { BASE_OPTIONS, FUNCTIONAL_THRESHOLDS, sampleThresholds, executeUserFlow, buildSummary } from "./common.js";

/** P4 – SPIKE: observar la recuperación después de saltar de 1 a 40 usuarios. */
export const options = {
  ...BASE_OPTIONS,
  scenarios: {
    spike: {
      executor: "ramping-vus", startVUs: 1,
      stages: [
        { duration: "1m", target: 1 },
        { duration: "0s", target: 40 }, { duration: "1m", target: 40 },
        { duration: "0s", target: 1 },  { duration: "1m", target: 1 },
      ],
      gracefulRampDown: "12s", gracefulStop: "12s",
    },
  },
  // El p95 se compara antes, durante y después del pico, sin bloquear por latencia.
  thresholds: { ...FUNCTIONAL_THRESHOLDS, ...sampleThresholds("spike") },
};

export default function () { executeUserFlow(); }
export function handleSummary(data) { return buildSummary("spike", data); }
