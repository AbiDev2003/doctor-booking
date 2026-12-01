# Testing Execution Order

**Status: hardened plan for current `main`.** This file defines the sequence only. Evidence is recorded in the linked files, not here.

Current state: unit + integration + test-DB testing are **re-established on current `main`: 633 passed / 0 failed** (579 unit, 54 integration); the uncommitted Step 10 guard adds 5 unit tests for 584 unit / 638 total locally. The older 616-test snapshot at `2567f47` is retained in `testing-quantities.md` for history. Security Steps 1–7 are complete; malware scanning is closed by documented risk acceptance from `AbiDev2003`. Security Steps 8–9 are complete. E2E/a11y Steps 1–8 are complete on the local/preview target; the separate staging E2E sign-off box remains open because the two `@mail` journeys still need a staging mail-capture hook. DR Steps 9–11 are complete (PITR scratch restore verified; scratch branch deleted with explicit consent). Load/stress Steps 1–5 are complete (targets/pass criteria defined; tools installed; isolated Neon branch seeded; Render staging service deployed and healthy; k6 workload script written and inspected; single-user smoke passed with 35/35 checks). Steps 6 and 7 were executed but **failed** on read p95 (618.5 ms at 20 VU; 1.2 s at 50 VU) and stay unticked. Steps 8–11 are done; Step 12 fix/re-test is an accepted deferral under the Free-plan decision. Final sign-off is partial: accessibility and DR boxes are ticked; staging E2E and the reviewer table remain open. **Free-plan decision (2026-12-01):** no upgrades will be purchased; Neon branch protection/IP Allow and paid Render CPU are recorded as accepted gaps, not pending tasks. Security Step 11 redaction, mailer, and audit/requestId checks are now evidenced. Security Step 10 hardening is mostly applied: least-privilege `app_rw` roles/timeouts, Render env switch, `deploy_only` on both services, live health, and clean migrations are evidenced; the local `db:reset` guard still needs a code deploy.

## Preconditions and decisions

Lock these in before Order 1 starts:

| Item | Decision |
| --- | --- |
| Functional target (Orders 2, 3) | Local dev server plus isolated `doctor_booking_test`. The client dev server points at the local API. |
| Capacity / DAST target (Order 5, ZAP in Step 12) | A new Neon staging branch plus a Render staging service. Load numbers from localhost do not describe the deployed app. |
| Evidence location | Outside the repo: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\`. Redact secrets, tokens, cookies, PII, and query strings. |
| Checklist tracking | All five testing `.md` files are currently untracked. Add them to git so recorded evidence is not lost. |
| Prisma CLI safety | Root `.env.local` is loaded first by `server/src/lib/env.ts` and points at the Neon `production` branch. Every Prisma CLI command must explicitly override `DATABASE_URL` and `DATABASE_URL_UNPOOLED` to the test/staging target. The integration runner already does this; the root unit suite is DB-free. |
| Production access | Never load/stress, reset, seed, or migrate against the Neon `production` branch without explicit consent. |
| Plan scope | No paid upgrades. Free-plan-only baseline: Neon protected branches / IP Allow and paid Render CPU are accepted gaps with evidence, not pending tasks. |

## Rules

1. Order **1 → 6** is strictly sequential. Do not run tracks in parallel: E2E and integration suites share `doctor_booking_test`, and parallel resets invalidate evidence.
2. Order 1 is a **hard gate**: do not continue until `security-checks.md` Steps 1–4 have evidence and pass.
3. Order 5 (load/stress) requires a stable staging build and green E2E. Never run it against production.
4. Order 6 re-runs the secret scan and dependency audit from Order 1.
5. Redact secrets, tokens, cookies, and PII in every evidence artifact.
6. Unit + integration baseline is re-established on current `main` at `feedc6f` (633 passed / 0 failed); record future changes against that number. Current uncommitted Step 10 guard changes it to 584 unit + 54 integration = 638 local tests.

---

## Execution order

| # | File | Steps | Outcome | Gate / dependency | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | `security-checks.md` | 1–4 | Tools verified, zero secrets, env fails fast, deps clean | **Hard gate** — first thing to do | done |
| 2 | `security-checks.md` | 5–9 | Auth/authz, headers, input, payments, booking integrity verified | No parallel tracks | done |
| 3 | `additional-testing.md` | 1–8 | Playwright E2E green, accessibility clean | After #2 is green | done |
| 4 | `additional-testing.md` | 9–11 | Backup restore drill, RPO/RTO recorded | After #3; evidence linked to `security-checks.md` Step 10 | done |
| 5 | `load-stress-testing.md` | 1–12 | Concurrent users, RPS, p95, error rate, breaking point | Only after #3 E2E green and #4 green | in progress (Steps 1–5 and 8–11 done; Steps 6–7 executed and failed on p95, unticked; Step 12 fix/re-test accepted deferral on Free plan) |
| 6 | `security-checks.md` | 10–12 | Logging/privacy, re-scans, final sign-off | After #4 and #5 | in progress (Step 11 redaction/mailer/audit done; Step 10 roles/timeouts/env switch/deploys done, guard needs code deploy; Free-plan gaps documented; remaining Step 10/11/12 items listed in the skill) |

---

## What to do in each order

### 1 — `security-checks.md` Steps 1–4 (gate)

- Start with Step 1 (install/verify tools), then Step 2 (secret scan), Step 3 (env/config), Step 4 (dependency audit).
- Exit condition: all four steps have evidence; zero verified secrets; no unaccepted high/critical CVEs; config rejects a broken env.
- **Done.**

### 2 — `security-checks.md` Steps 5–9 (core security checks)

- Auth/authz, cookies/CORS/headers, input/uploads, payments/webhooks, booking integrity.
- Run this before E2E/a11y; keep evidence in `security-checks.md`.
- **Done:** Steps 5–9 are complete: auth/authz, headers, input/uploads, payments/webhooks, and booking integrity. Malware scanning was accepted as a documented risk by `AbiDev2003`. Step 9 covers duplicate-slot guard/concurrency, production index/migration status, cap/hold expiry, human-owned staff/admin attendance, and approval rechecks with pending-conflict/cooldown guards. E2E/a11y is complete; load/stress is the remaining execution track.

### 3 — `additional-testing.md` Steps 1–8 (E2E + accessibility)

- Define critical journeys, configure Playwright, write specs, add traces and CI gate.
- Then run axe/Lighthouse scans and manual keyboard/screen-reader checks, and fix findings.
- Run only after Order 2 is green.
- **Done:** six E2E journeys passed headless and headed on the local/preview target; axe reported 12 passed with 0 serious/critical violations; Lighthouse scored 100 on all 11 measured pages; screen-reader smoke was operator-reported PASS. The separate staging E2E sign-off box remains open because no staging deployment exists.

### 4 — `additional-testing.md` Steps 9–11 (DR drill)

- Confirm backup, restore into a scratch DB, compare row counts, record RPO/RTO, clean up.
- **Record this evidence once** in `additional-testing.md`, then link it from `security-checks.md` Step 10.
- **Done:** Neon PITR scratch branch restored non-destructively; `migrate status` clean; schema diff empty; row counts and integrity aggregates matched; RPO reference recorded as the 6h PITR window; RTO measured at ~2 minutes. The scratch branch was deleted with explicit consent and production was verified unchanged.

### 5 — `load-stress-testing.md` Steps 1–12 (capacity)

- Define targets, prepare isolated env, write k6 script, smoke, baseline, peak, stress to breaking point.
- Run only after Order 3 is green and Order 4 is green, otherwise the numbers are noise.
- Step 9 reuses the booking-integrity checks already covered by `security-checks.md` Step 9.
- **Steps 1–2 done:** journeys, token-pool/no-login rule, normal/peak/stretch starting numbers, pass criteria, and breaking-point definition are recorded outside the repo; k6, autocannon, psql, Prisma, Lighthouse, Playwright, and Chrome versions are recorded.
- **Step 3 done:** isolated Neon staging branch seeded with synthetic data; Render staging service deployed from `main` with autoDeploy off and healthy at `/api/v1/health`.
- **Step 4 done:** `scripts/load/k6-journeys.js` written and validated with `k6 inspect`; env-driven URL/thresholds/concurrency, Step 1 weights, 1–3 s think time, no login in the VU loop, token-pool-only authenticated reads.
- **Step 5 done:** 1-VU smoke passed 35/35 checks, 0 read failures, read p95 361.6 ms; no duplicate bookings, payments, or new notifications during the smoke. Two earlier setup defects are documented as non-capability attempts.
- **Step 6 executed, FAILED, unticked:** clean 20-VU baseline had 100% checks and 0% errors, but read p95 618.5 ms exceeded the 500 ms target. Render CPU/memory and Neon connections had headroom; no saturation. Evidence in `load-stress-step6-final.md`; discarded first attempt and paused rerun in `load-stress-step6-failed-attempt.md`.
- **Step 7 executed, FAILED, unticked:** 50-VU peak had 100% checks and 0% errors, but read p95 1.2 s (p99 1.99 s). Render Free-plan CPU was the first resource to saturate at ~92.5% of 0.15; Neon connections stayed at 10/901. Evidence in `load-stress-step7.md`.
- **Steps 8–9 done:** Step 8 recorded the first criterion failure at 20 VU and first hard failure at 75 VU with Render CPU saturated, plus clean post-load recovery. Step 9 write micro-journey passed (write p95 800.09 ms, 0 failures); 10-way same-slot contention yielded exactly 6 winners of 10, all cancelled; staging showed no duplicate active bookings, capacity violations, stuck holds or locks; migrate status clean; `bookingGuard` 12/12 and concurrency integration 4/4; `db:assert` 21/22 with the one red check being pre-existing stale slot data in `doctor_booking_test`, recorded in evidence.

### 6 — `security-checks.md` Steps 10–12 (final)

- Logging/monitoring/privacy checks.
- Re-run `security-checks.md` **Step 2** (secret scan) and **Step 4** (dependency audit).
- Fill the sign-off table in `security-checks.md`; confirm the sign-off tables in `additional-testing.md` and `load-stress-testing.md`.

---

## Cross-references

- **DR evidence:** `additional-testing.md` Steps 9–11 → linked from `security-checks.md` Step 10.
- **Final re-runs:** `security-checks.md` Step 12 → repeats Step 2 and Step 4.
- **Booking integrity under load:** `load-stress-testing.md` Step 9 → reuses `security-checks.md` Step 9 checks.

## Done criteria

- Every checkbox in `security-checks.md`, `load-stress-testing.md`, and `additional-testing.md` has evidence or a documented accepted-risk note.
- All three sign-off tables are filled.
- No check is ticked just because the code exists — evidence is mandatory.
