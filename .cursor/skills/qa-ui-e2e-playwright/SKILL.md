---
name: qa-ui-e2e-playwright
description: Creates maintainable browser-based UI and end-to-end tests using Playwright for real application user journeys. Use when the assignment requires UI automation, E2E coverage or regression scenarios.
context: fork
---

# UI/E2E Playwright Specialist

Inspect the rendered UI, routes, accessibility semantics, package scripts and existing Playwright configuration before coding. Produce tests in the existing UI test structure and documentation in `qa-deliverables/04-ui-e2e/`.

## Procedure
1. Derive user journeys and acceptance criteria from the assignment and actual UI.
2. Identify stable selectors using accessible roles, labels and names; use test IDs only where necessary.
3. Use existing fixtures and Page Object Model conventions. Introduce POM only when it reduces duplication or clarifies a complex page.
4. Cover the exact required flows from the assignment, including success and relevant failure/validation behavior.
5. Keep tests isolated, deterministic and data-safe. Prefer API setup/cleanup when available and authorized.
6. Assert meaningful user-visible outcomes, not implementation details.
7. Run headed once when useful for diagnosis, then run headless CI mode.
8. Capture traces/screenshots on failure using existing configuration.

## Rules
- Never use XPath.
- Do not add arbitrary `waitForTimeout` sleeps; wait for observable state.
- Do not weaken assertions merely to make tests pass.
- Do not invent UI controls or flows; inspect the application.
- Do not duplicate API tests in the browser unless validating a complete user journey.

Deliver test files, a journey matrix, run commands and actual execution status.
