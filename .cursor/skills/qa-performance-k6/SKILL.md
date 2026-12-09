---
name: qa-performance-k6
description: Designs and implements k6 performance tests for the application's real APIs and critical user journeys, with workload models, thresholds and observability evidence. Use when the assignment requires load, stress, spike, soak or performance testing.
context: fork
---

# Performance and Observability Specialist

Inspect the actual routes, data model, auth needs, existing k6 scripts and observability endpoints before creating scenarios. Produce `qa-deliverables/05-performance/`.

## Procedure
1. Identify performance-critical business transactions from the brief and strategy.
2. Confirm actual base URLs, methods, payloads, authentication and test data.
3. Select workload shape based on the question: baseline/load, stress, spike or soak. Explain why.
4. Define VUs or arrival rate, ramp-up, duration, stages and graceful stop.
5. Add thresholds for latency percentiles, error rate and business checks. Treat numeric thresholds as assignment-specific acceptance targets, not universal truths.
6. Ensure test data does not create unbounded state or collide between VUs.
7. Include checks for HTTP status and business-level response correctness.
8. Correlate k6 metrics with available logs/metrics/request IDs; do not claim distributed tracing if it is not implemented.
9. Run only against localhost, a dedicated test environment or an explicitly authorized target. Never launch high load against production or third parties.

## Deliverables
- k6 script(s) in the repository's convention.
- Workload model and threshold rationale.
- Run instructions, expected output and evidence template.
- Results marked PASS/FAIL/NOT RUN based on actual execution.

Never invent endpoints or report fabricated performance numbers.
