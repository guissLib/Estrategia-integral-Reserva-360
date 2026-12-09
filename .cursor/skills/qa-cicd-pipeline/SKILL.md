---
name: qa-cicd-pipeline
description: Creates or improves GitHub Actions CI/CD workflows that build the application, run its existing unit, integration, contract, UI and performance checks, publish artifacts and deploy only with safe gates. Use for pipeline automation.
context: fork
---

# CI/CD Pipeline Specialist

Inspect package scripts, lockfiles, runtime versions, build output, test config, deployment configuration and existing workflows before editing. Produce `qa-deliverables/06-cicd/`.

## Procedure
1. Read the assignment's required CI/CD stages and deployment expectations.
2. Inspect `package.json`, lockfile and actual test commands. Prefer `npm ci` only when a valid lockfile is committed.
3. Build a pipeline with clear jobs/stages: checkout, runtime setup, dependency install, build, unit, API/integration, contract, UI/E2E, optional performance smoke, artifact upload and deployment gate.
4. Avoid parallelizing jobs that depend on shared mutable state or service startup unless isolated.
5. Use service containers or explicit startup/readiness checks when required by the architecture.
6. Cache dependencies safely; pin action versions to reviewed stable releases where practical.
7. Use least-privilege workflow permissions. Never write secrets into YAML or logs.
8. Make deployment conditional on successful quality gates and required environment approvals. Do not deploy unless explicitly requested/authorized.
9. Validate YAML syntax and run equivalent commands locally where possible.

## Deliverables
- `.github/workflows/*.yml`.
- Pipeline stage diagram and quality-gate explanation.
- Required repository secrets/variables list with names only (never values).
- Validation results and limitations.

Rules:
- Never invent npm scripts. Add only if the matching command exists or is implemented and verified.
- Do not claim a remote workflow succeeded unless an actual GitHub run was observed.
- Do not include automatic production deployment by default.
