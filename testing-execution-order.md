# Testing Execution Order

**Status: hardened plan for current `main`.** This file defines the sequence only. Evidence is recorded in the linked files, not here.

Current state: unit + integration + test-DB testing are **re-established on current `main`: 633 passed / 0 failed** (579 unit, 54 integration). The older 616-test snapshot at `2567f47` is retained in `testing-quantities.md` for history. Security Steps 1–7 are complete; malware scanning is closed by documented risk acceptance from `AbiDev2003`. Security Step 8 is complete; Security Step 9 is in progress (first four boxes done); E2E/a11y, DR, load/stress, and final sign-off are pending.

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

## Rules

1. Order **1 → 6** is strictly sequential. Do not run tracks in parallel: E2E and integration suites share `doctor_booking_test`, and parallel resets invalidate evidence.
2. Order 1 is a **hard gate**: do not continue until `security-checks.md` Steps 1–4 have evidence and pass.
3. Order 5 (load/stress) requires a stable staging build and green E2E. Never run it against production.
4. Order 6 re-runs the secret scan and dependency audit from Order 1.
5. Redact secrets, tokens, cookies, and PII in every evidence artifact.
6. Unit + integration baseline is re-established on current `main` at `feedc6f` (633 passed / 0 failed); record future changes against that number.

---

## Execution order

| # | File | Steps | Outcome | Gate / dependency | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | `security-checks.md` | 1–4 | Tools verified, zero secrets, env fails fast, deps clean | **Hard gate** — first thing to do | done |
| 2 | `security-checks.md` | 5–9 | Auth/authz, headers, input, payments, booking integrity verified | No parallel tracks | in progress — Steps 5–8 done; Step 9 first four boxes done |
| 3 | `additional-testing.md` | 1–8 | Playwright E2E green, accessibility clean | After #2 is green | pending |
| 4 | `additional-testing.md` | 9–11 | Backup restore drill, RPO/RTO recorded | After #3; evidence linked to `security-checks.md` Step 10 | pending |
| 5 | `load-stress-testing.md` | 1–12 | Concurrent users, RPS, p95, error rate, breaking point | Only after #3 E2E green and #4 green | pending |
| 6 | `security-checks.md` | 10–12 | Logging/privacy, re-scans, final sign-off | After #4 and #5 | pending |

---

## What to do in each order

### 1 — `security-checks.md` Steps 1–4 (gate)

- Start with Step 1 (install/verify tools), then Step 2 (secret scan), Step 3 (env/config), Step 4 (dependency audit).
- Exit condition: all four steps have evidence; zero verified secrets; no unaccepted high/critical CVEs; config rejects a broken env.
- **Done.**

### 2 — `security-checks.md` Steps 5–9 (core security checks)

- Auth/authz, cookies/CORS/headers, input/uploads, payments/webhooks, booking integrity.
- Run this before E2E/a11y; keep evidence in `security-checks.md`.
- **In progress:** Steps 5–8 are done: auth/authz, headers, input/uploads, payments/webhooks, and booking integrity. Malware scanning was accepted as a documented risk by `AbiDev2003`. Step 9 first four boxes (duplicate-slot guard/concurrency; production index/migration status; cap/hold expiry; human-owned staff/admin attendance) are done; the remaining Step 9 box is next.

### 3 — `additional-testing.md` Steps 1–8 (E2E + accessibility)

- Define critical journeys, configure Playwright, write specs, add traces and CI gate.
- Then run axe/Lighthouse scans and manual keyboard/screen-reader checks, and fix findings.
- Run only after Order 2 is green.

### 4 — `additional-testing.md` Steps 9–11 (DR drill)

- Confirm backup, restore into a scratch DB, compare row counts, record RPO/RTO, clean up.
- **Record this evidence once** in `additional-testing.md`, then link it from `security-checks.md` Step 10.

### 5 — `load-stress-testing.md` Steps 1–12 (capacity)

- Define targets, prepare isolated env, write k6 script, smoke, baseline, peak, stress to breaking point.
- Run only after Order 3 is green and Order 4 is green, otherwise the numbers are noise.
- Step 9 reuses the booking-integrity checks already covered by `security-checks.md` Step 9.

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
