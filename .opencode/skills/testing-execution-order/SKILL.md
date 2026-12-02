---
name: testing-execution-order
description: Use when deciding which testing or security work to do next in the doctor-booking repo.
---

# Testing Execution Order

The consolidated testing and security record is [`testing-and-security.md`](../../../testing-and-security.md). Use it as the source of truth for recorded metrics, findings, and limitations.

## Current status

Order 6 follow-up was closed administratively at the user's request on 2026-12-02. Evidence is partial, not reviewer sign-off or release approval. Load p95 checks failed at 20 and 50 virtual users; medium A08 deployment-workflow and low refresh/logout CSRF findings remain open. Staging DAST/smoke and full ASVS review were not completed.

Do not resume testing, remediation, dashboard verification, or deployment unless the user explicitly reopens the work. If asked "what next?", give only the single next step.

## If work is reopened

- Read `testing-and-security.md` first and preserve its dated evidence; do not combine results from different snapshots.
- `npm test --prefix server` runs unit tests with Node's test runner. `npm run test:integration --prefix server` resets its target database and runs Vitest; use only the isolated `doctor_booking_test` database with `TEST_DATABASE_URL` ending in `_test`. The runner forces both database URL variables to that target. Never reset, seed, migrate, or load-test production.
- Do not run integration tests concurrently with E2E; both may use the same test database. Vitest file parallelism is disabled.
- Use a verified, authorized staging target for DAST or load testing. Do not scan or stress production.
- Use test accounts and environment variables for credentials; redact secrets, cookies, tokens, and PII from evidence.
- The staging Playwright workflow excludes `@mail` and `@a11y`; a successful run does not represent the full E2E/accessibility suite. `@mail` needs a staging mail-capture artifact.
- Do not manually dispatch the current Render deploy workflow until it has an explicit main-ref guard; its production credential is available to the deploy job without that condition.

Useful repository-root commands:

```bash
npm run typecheck
npm run typecheck:tests --prefix server
npm run lint
npm run build --prefix client
npm test --prefix server
npm run test:integration --prefix server
```
