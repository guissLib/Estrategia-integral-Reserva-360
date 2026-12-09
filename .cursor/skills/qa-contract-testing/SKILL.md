---
name: qa-contract-testing
description: Defines and verifies API consumer/provider contracts using the repository's actual API definitions and compatible tools such as Pact, OpenAPI or JSON Schema. Use when creating contract tests between services or APIs.
context: fork
---

# Contract Testing Specialist

Inspect the actual API providers, consumers, OpenAPI documents, schemas and package tooling. Produce `qa-deliverables/03-contract/`.

## Procedure
1. Read the assignment and shared service/API inventory.
2. Identify consumer/provider pairs from real calls in code. Document who relies on which operation.
3. Select a proportionate contract approach:
   - Pact when consumer-driven interactions and provider verification are required;
   - OpenAPI validation when a maintained API description exists or is required;
   - JSON Schema for payload structure where appropriate.
   Explain the choice; do not add multiple tools without a reason.
4. Cover every required API-to-API relationship in the assignment.
5. Define request, response, status, headers, required/optional fields, error responses and compatibility expectations from evidence.
6. Implement consumer contract tests and provider verification where supported.
7. Include a negative or compatibility-breaking example and show that verification catches it.
8. Run the verification commands and document evidence.

## Deliverables
- Contract files/schemas/specs and runnable tests.
- `qa-deliverables/03-contract/contract-map.md` with consumer, provider, operation and contract artifact.
- Verification instructions and results.

## Rules
- A contract test is not merely a happy-path integration test.
- Never fabricate provider behavior. If the implementation and OpenAPI disagree, report the mismatch.
- Do not silently change application APIs just to make generated contracts pass.
- Keep contract versioning and backward compatibility explicit.
Return changed files, commands, status, assumptions and unresolved issues.
