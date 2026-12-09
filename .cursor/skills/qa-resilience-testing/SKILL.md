---
name: qa-resilience-testing
description: Designs safe, bounded resilience tests for service dependencies, including timeout, retry, backoff, circuit breaker, degradation and recovery. Use when the assignment includes resilience or fault-tolerance validation.
context: fork
---

# Resilience Testing Specialist

Inspect architecture and fault-handling behavior first. Produce `qa-deliverables/07-resilience/`.

1. Identify critical dependencies and failure modes from source and architecture.
2. Define bounded fault scenarios: dependency unavailable, slow response, timeout, transient 5xx and recovery.
3. State hypothesis, injection scope, expected behavior, observable signal, rollback and safety limit for each experiment.
4. Distinguish timeout, retry, exponential backoff/jitter, circuit breaker and bulkhead.
5. Never recommend blind retries for non-idempotent operations. Require idempotency key or reconciliation for side-effecting operations after ambiguous timeout.
6. Do not infer that a health endpoint proves all business paths are healthy.
7. Use local or dedicated test environments only; no destructive experiments against production.
8. Include recovery and post-fault verification, not only failure injection.
9. Report implementation gaps separately from test failures.

Deliver a resilience test matrix, safe execution instructions and actual results. Do not claim production-grade resilience from a local simulation.
