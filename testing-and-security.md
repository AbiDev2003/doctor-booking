# Testing and Security Summary

**Last consolidated:** 2026-12-02
**Status:** Administrative closeout by user decision. Evidence is partial; this is not a security certification, reviewer sign-off, or release approval. A test or control is described as passed only where recorded evidence supports it.

This file consolidates the testing and security evidence previously kept across the testing checklists, metrics, execution notes, design review, and deployment context. Historical snapshots are labeled; results from different dates or targets must not be added together as if they were one run.

## Executive summary

- The recorded automated baseline is **633 passed, 0 failed**: 579 unit and 54 database-backed integration tests at commit `feedc6f`.
- A later **584/584 unit-test** run passed after five additional local tests were added. The database-backed integration suite was not rerun in that same pass, so 638 is not a freshly verified combined total.
- Browser E2E, accessibility, and a point-in-time recovery drill have passing results on their recorded local/preview or isolated targets. Staging E2E sign-off and staging DAST/smoke remain incomplete.
- Load testing found the first read-latency target failure at **20 virtual users** and a hard failure at **75**. The recorded conservative operating limit is **up to 14 concurrent users / about 6 requests per second** on the tested Free-plan setup; no upgrade or retest was performed.
- No critical/high application vulnerability was confirmed in the recorded source review. Two findings remain open: **medium deployment-workflow risk (A08)** and **low CSRF/session-disruption risk**.
- Checklist state: Security Steps 1–9 were recorded complete; Step 10 is partial, Step 11 is partial, and Step 12 is incomplete. Accessibility and DR evidence is recorded, but overall reviewer sign-off remains partial.
- Order 6 was closed administratively at the user's request. Unchecked items remain unverified/deferred; no overall release approval was recorded.

## Automated tests and build checks

### Recorded totals

| Snapshot | Result | Context |
| --- | --- | --- |
| `feedc6f` baseline | **579 unit + 54 integration = 633 passed, 0 failed** | 74 unit suites; 14 integration files; 35 test files overall. Unit runtime about 3.24 s; integration runtime about 47.43 s. |
| 2026-12-01 follow-up | **584/584 unit tests passed** | Five added guard tests; server/test typechecks and lint passed. The integration suite was not rerun in this follow-up. |
| Older `2567f47` snapshot | **616-test historical snapshot** | Superseded by the later 633-test baseline; retained here only as history. |

The 54-test integration baseline had 15 `describe` blocks across 14 files. Coverage included registration/login and sessions, role and ownership authorization, booking concurrency and database constraints, doctor/schedule approvals, payments/refunds, health, appointment transitions/history, and reminders.

Earlier implementation milestones recorded integration suites growing from **15 tests in 4 files**, to **35 in 8 files**, then **43 in 9 files** before the later 54-test baseline. These are successive snapshots, not additional tests to sum.

### Notable quantified unit coverage

| Area | Recorded coverage |
| --- | --- |
| Doctor lifecycle | 320 role/state combinations; no uncovered allowed/refused combination; 8 refusal-code checks and 6 derived bookable-state checks |
| Authorization and privacy | 6 RBAC checks, 5 ownership checks, 5 URL-redaction checks |
| Payments and webhooks | 5 payment-signature checks and 4 raw-body HMAC checks; refund policy covers pending, successful, and failed refunds |
| Abuse controls | Rate-limit/lockout groups of 8 and 11 checks |
| Scheduling and time | 5 slot-planning checks; DST gap/fallback, midnight rollover, and invalid-date cases |
| Appointment rules | 7 transition-matrix checks and 4 clock-wall checks |

Focused DB-free security tests for RBAC, request logging, privacy, and payment signatures passed **32/32** in the recorded Step 12 review. The added `db:reset` guard had **5/5 focused tests** recorded.

### Commands and build evidence

Recorded passing checks include:

- `npm run typecheck`
- `npm run lint`
- `npm run build --prefix client`
- `npm run build --prefix server`
- `npm test --prefix server`
- `npm run test:integration --prefix server` against the isolated test database

The client production build transformed **2,380 modules** and emitted CSS of **74.23 kB (12.93 kB gzip)** and JavaScript of **908.41 kB (242.50 kB gzip)** in the recorded build snapshot. A separate local/live comparison at commit `2567f47` found **0 CSS byte differences** (74,233 bytes on each side).

The integration runner enforces a separate `_test` database and overrides both database URL variables. An unsafe first attempt was blocked before reset; after correction, the suite ran against `doctor_booking_test`. **Zero production rows were reset.**

### Deployment smoke snapshot

At commit `2567f47`, the recorded deployment check showed Vercel `READY`, Render health `{"status":"ok","db":"up"}`, and HTTP 200 from the public clinic and doctors endpoints. That push produced **1 Render API-triggered deployment and 0 duplicate native deployments**. These are historical snapshot results, not a fresh deployment check in this consolidation.

## Browser testing, accessibility, and recovery

### E2E and accessibility

- Playwright: **6 tests in 5 specs**, passing headless and headed against local/preview using disposable accounts and the isolated test database.
- The recorded E2E journeys cover sign-in/registration, booking and staff workflows, account recovery, doctor approval, schedule approval, history, and reminders.
- Staging E2E sign-off remains incomplete. The two `@mail` journeys need a staging mail-capture artifact; local/preview success is not staging sign-off.
- axe: final recorded rerun **12 passing checks, 0 serious/critical violations** across the selected key-page suite. An earlier contrast defect produced 11 failures and was fixed before rerunning.
- Lighthouse accessibility: **100 on all 11 measured pages** after the fix (earlier scores were 95–96).
- Manual accessibility: **5 targeted checks passed across 11 key pages** for keyboard flow, labels/errors, names/alt text, contrast, and 200% zoom. Screen-reader smoke on login and booking was operator-reported as passing.
- The landing-page plan records all **6 design steps complete** and calls for factual API-backed content, responsive layout, and skip-to-content/accessibility. This is plan status, not a separate test result.

### Disaster recovery

- A Neon point-in-time restore was performed into a scratch branch, not over production.
- The drill recorded a **6-hour PITR history window** as the RPO reference and an RTO of about **117 seconds (roughly 2 minutes)**.
- Prisma reported **15 migrations up to date** on the scratch restore; schema comparison was empty and row-count/integrity aggregates matched.
- The scratch branch was deleted with explicit user consent; production was checked unchanged. The Free plan had no scheduled snapshot configured; this was a PITR restore drill, not a scheduled-backup test.

An earlier local-to-Neon row-count comparison matched the core tables: **25 users, 5 doctors/profiles, 1 clinic, 9 appointments, 264 slots, and 16 schedules**. Runtime/history tables differed slightly with live use (audit logs **91/94**, auth attempts **140/143**, doctor histories **27/29**, refresh tokens **150/157**); this was not a full data equality check. One metrics snapshot counted **20 database tables and 8 applied migrations**; the later DR scratch restore reported **15 migrations up to date**. These counts come from different snapshots and should not be combined as if simultaneous.

## Load and capacity results

Load runs used an isolated Neon branch and Render staging service; production was not load-tested.

| Run | Result |
| --- | --- |
| 1 virtual user | **35/35 checks passed**, 0 read failures, read p95 **361.6 ms** |
| 20 virtual users | 6,430 requests at **8.239 RPS**; p95 **618.5 ms**, exceeding the 500 ms read target; **0% read errors**. This was the first criterion failure. |
| 50 virtual users | 14,414 requests at **18.217 RPS**; p95 **1.2 s**, **0% errors**; Render CPU peaked at about **92.5%** of the tested Free allocation, while memory was about 34% and Neon connections were 10/901. |
| 75 virtual users | First hard failure: **1.13% errors**, p95 **2.56 s**, Render CPU saturated. The higher load ladder was stopped. |
| Autocannon cross-check | 50 connections, **38.14 average RPS**, p50 **1.604 s**, p99 **2.708 s**, max **2.917 s**, no errors. This is a separate workload, not directly comparable to k6 VUs. |

The recorded safe operating recommendation was **no more than 14 concurrent users / about 6 RPS** on the tested Free-plan configuration. The 20- and 50-user p95 criteria failed, so those steps remain failed/unticked. The proposed paid-CPU fix and retest were deferred; do not describe the capacity target as passed.

Correctness checks under load: 10 simultaneous bookings for one slot produced **6 accepted and 4 rejected**; no duplicate active bookings or capacity violations were found, and created bookings were cancelled. The write micro-journey recorded p95 **800.09 ms** with no write failures. `db:assert` was **21/22**; its single failure was documented as pre-existing stale derived-time data in the test database, not a booking constraint failure.

## Security review

### Verified controls and evidence

- Secret scan: Gitleaks covered **128 commits** and found **0 leaks** after two verified placeholder false-positive fingerprints were added. The dependency gate passed with the documented `GHSA-7589-6fvf-x4pw` exception.
- Authentication/authorization: bcrypt password hashes, JWT access tokens, hashed opaque refresh tokens, lockout controls, role gates, ownership checks, and database-backed user/role/status rechecks were reviewed or tested.
- Data integrity: parameterized Prisma SQL; server-derived payment amounts; transaction-backed booking capacity, holds, payment conversion, and refund rules; database constraints and concurrency checks.
- API protections: exact-origin CORS, security headers, request IDs, bounded input/upload checks, webhook HMAC verification over raw bytes, and no user-controlled server-side fetch path found in the recorded source review.
- Logging/email: password, token, OTP, and token-URL redaction probe recorded **7 redactions / 0 leaks**; URL sanitizer **5/5**. Production boot rejected the console mailer without a Resend key. Auth/403 and webhook logging avoids raw credentials, signatures, or untrusted bodies.
- Database/deploy: production uses least-privilege `app_rw` access with TLS-required connection strings and recorded `statement_timeout=30s` / `lock_timeout=5s`; migration status and health checks were recorded clean. The recorded CI workflow adds a verification job for typechecks, lint, build, tests, and secret/dependency checks; YAML parsed, but that workflow change was noted as uncommitted and not pushed/deployed at the time.
- Upload limits recorded: **JPG, PNG, WebP**, maximum **2 MB**. Cloudinary is used for public doctor profile images; it is not used for patient documents.
- Malware scanning was recorded as a user-accepted risk, not as a completed scan control. MFA and access-review evidence for all provider dashboards remains unverified. A STAFF-exclusion assertion for credential-change email routing was typechecked and linted but not run because no `TEST_DATABASE_URL` was available.

The plan-consistency audit was a specification review, not a penetration test: three independent passes considered **26 candidates**; a later pass identified **7 high-severity and 6 medium-severity contradictions** in the plan, and the final pass was recorded clean after plan corrections.

### Open, accepted, and unverified items

| Item | Status |
| --- | --- |
| Manual deployment workflow (OWASP A08) | **Open, medium.** The recorded review found `workflow_dispatch` without a main-branch condition before the production Render credential is used. A non-main manual run may reach the production deploy path. No code remediation was made in this closeout. |
| Refresh/logout CSRF (ASVS V4) | **Open, low.** Refresh/logout rely on a cookie set `SameSite=None` for the split client/API deployment; no Origin/CSRF validation was found. The assessed impact is session rotation/revocation (disruption), not account takeover. |
| Full OWASP / ASVS | **Incomplete.** The source review is partial; no ASVS version/level or full control-by-control assessment was completed. |
| DAST and staging smoke | **Not run.** No staging DAST target was verified for this review. Staging smoke also lacked confirmed test accounts/mail capture. No production URL was scanned. |
| A01 proof and reviewer sign-off | **Open.** Additional integration proof and the reviewer/sign-off tables remain incomplete. |
| Neon Free-plan protections | **Accepted gap.** Production branch protection and IP allow-list/public-connection restriction were not available on the selected plan; no upgrade was chosen. |
| MFA, admin access review, and remaining credential rotation | **Unverified.** These dashboard-only checks were not evidenced in the recorded review. Resend's sending-only key rotation is separately evidenced. |
| Database reset guard | **5/5 focused tests recorded; deployment status not established here.** Do not treat the test result alone as production deployment evidence. |

No critical/high application vulnerability was confirmed in the recorded source review. This does not mean the app passed a full assessment.

## Monitoring, privacy, and provider data

- Render failure-only notifications are configured for the workspace; the API inherits them and the user confirmed the destination mailbox is monitored. `/api/v1/health` probes the database and returns 503 when it is unavailable. Actual alert delivery and sustained-5xx alert coverage were not tested and were explicitly deferred.
- Resend’s sending domain was verified. A domain-scoped sending-only key was deployed; the prior full-access key was revoked. The user confirmed the deploy was healthy and email-triggered messages continued to arrive.
- SPF/DKIM records were present in the recorded DNS check. DMARC remains `p=none` without `rua`; optional aggregate reporting was deferred.
- Data-flow source review: Resend receives email recipient/sender/subject/body (including verification/reset links or OTPs and appointment details); the app stores notification metadata, not rendered email bodies. Razorpay receives order/refund amounts and identifiers. Cloudinary receives public doctor profile images; the app stores returned URLs and requests deletion on replacement/removal. Neon hosts the database, Render the API, and Vercel the client.
- Public provider policies did not establish exact account-specific retention for this app. Render publishes log-retention periods by plan (7/14/30 days); the active plan and provider dashboard settings were not verified.
- No app cleanup job or app-level retention period was added. Account deletion anonymizes basic identity fields and revokes sessions, while preserving appointment, payment/refund, audit/history, and notification records.
- The user deferred a privacy notice, jurisdictional review, public data-request contact channel, account-specific retention checks, DMARC aggregate reporting, and cleanup work for this personal demo. These are deferred/unverified, not completed controls; revisit before real patient data or clinic operations.

## Closeout and README handoff

The user asked to stop further Order 6 work to avoid expanding the application. This document records that administrative decision without converting open findings or unchecked tests into passes. No new application tests, scans, or deployments were run for this documentation consolidation.

The README has intentionally not been given this summary's contents. Review this file first; the README can be updated separately after approval.
