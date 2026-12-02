---
name: testing-execution-order
description: Use when deciding which testing or security work to do next in the doctor-booking repo.
---

# Testing Execution Order

The testing and security evidence is summarized in the [README](../../../README.md) under "Testing & security". Use that section as the source of truth for recorded metrics, findings, and limitations.

## Current status

Order 6 follow-up was closed administratively at the user's request on 2026-12-02. Evidence is partial, not reviewer sign-off or release approval. Load p95 checks failed at 20 and 50 virtual users. The historical A08 finding concerned a Render deployment workflow that has since been removed; re-evaluate current deployment controls before describing that finding as open or resolved. The low refresh/logout CSRF finding remains open. Staging DAST/smoke and full ASVS review were not completed.

Do not resume testing, remediation, dashboard verification, or deployment unless the user explicitly reopens the work. If asked "what next?", give only the single next step.

## If work is reopened

- Read the README's Testing & security section first and preserve its dated evidence; do not combine results from different snapshots.
- `npm test --prefix server` runs unit tests with Node's test runner. `npm run test:integration --prefix server` resets its target database and runs Vitest; use only the isolated `doctor_booking_test` database with `TEST_DATABASE_URL` ending in `_test`. The runner forces both database URL variables to that target. Never reset, seed, migrate, or load-test production.
- Do not run integration tests concurrently with E2E; both may use the same test database. Vitest file parallelism is disabled.
- Use a verified, authorized staging target for DAST or load testing. Do not scan or stress production.
- Use test accounts and environment variables for credentials; redact secrets, cookies, tokens, and PII from evidence.
- The staging Playwright workflow excludes `@mail` and `@a11y`; a successful run does not represent the full E2E/accessibility suite. `@mail` needs a staging mail-capture artifact.
- `.github/workflows/e2e-staging.yml` is for staging browser tests only; it does not deploy the production API. A manual dispatch runs tests using the configured staging secrets.

Useful repository-root commands:

```bash
npm run typecheck
npm run typecheck:tests --prefix server
npm run lint
npm run build --prefix client
npm test --prefix server
npm run test:integration --prefix server
```
