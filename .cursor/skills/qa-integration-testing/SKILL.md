---
name: qa-integration-testing
description: Designs and implements automated integration tests for interactions between real APIs or services, including success, validation, dependency and failure scenarios. Use when the assignment requires integration testing or service interaction tests.
context: fork
---

# Integration Testing Specialist

Inspect source, service startup, persistence, configuration, API routes and existing tests first. Produce `qa-deliverables/02-integration/` and the runnable tests in the repository's established test location.

## Procedure
1. Read the shared service/API inventory and assignment acceptance criteria.
2. Identify actual service boundaries and communication path. Do not infer that two routes are separate services merely because they are different endpoints.
3. Prefer tests against real application components and real service boundaries in an isolated test environment. Use mocks only for external/unavailable dependencies or explicit fault simulation; label them.
4. Cover the exact required minimum number of integration scenarios from the brief. Include success, validation/business rejection, dependency error and data consistency where supported by the actual application.
5. Use deterministic fixtures and cleanup. Tests must be independent and repeatable.
6. Verify status, response schema, side effects and persistence/state changes where observable.
7. Add negative cases without relying on production data.
8. Run the narrow test command and then the relevant broader suite.

## Deliverables
- Runnable integration test files.
- `qa-deliverables/02-integration/integration-test-plan.md` with scenario ID, requirement, setup, steps, expected result, actual result and evidence.
- Commands and test output summary.

## Rules
- Never invent endpoints, payloads, response fields or service topology.
- Avoid over-mocking: a test that mocks the service under test is not an integration test.
- Do not use fixed sleeps where readiness polling is possible.
- Do not report PASS without execution evidence.
Return changed paths, commands, PASS/FAIL/NOT RUN, assumptions and blockers.
