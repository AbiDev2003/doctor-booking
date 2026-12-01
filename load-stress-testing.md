# Load and Stress Testing

**Status: in progress.** Steps 1–5 are complete (targets, tools, isolated deployed staging environment, k6 workload script, and single-user smoke). Steps 6 and 7 were executed but **failed** on read p95 (618.5 ms at 20 VU; 1.2 s at 50 VU) and stay unticked. Step 8 is done (first failure at 20 VU; first hard failure at 75 VU with Render CPU saturated). Steps 9–11 are done (write p95 800.09 ms, no seat/cap violations, migrate status clean, constraints pass with a recorded stale-data caveat; autocannon cross-check 38.14 RPS; capacity result and safe limit recorded). Step 12 is an **accepted deferral**: the CPU upgrade/re-test was not performed because production is also on the Free plan; this is consistent with the 2026-12-01 no-upgrade decision recorded in `free-plan-scope-decision.md`. Fix and re-test boxes stay unchecked and final sign-off remains partial.

Goal: answer **"how many concurrent users can this app handle right now?"** with numbers — concurrent users, requests/sec, p95 latency, error rate — and a known breaking point.

**Rule: never run against production.** Use an isolated Neon branch / test DB, email disabled or test key, Razorpay test mode. Keep credentials in environment variables only; never commit them.

## How to run

1. Follow the steps in order. Steps 1–3 are setup; 5–8 produce the capacity numbers; 9–12 interpret them.
2. Commands assume Git Bash/WSL/macOS; use PowerShell equivalents if needed.
3. Evidence = redacted k6 summary, dashboard screenshot, or command output. Store it outside the repo in `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\`.
4. Spike/soak tests are not needed for the first capacity number; add them later only if the breakpoint looks unstable.
5. Capacity target is an isolated Neon staging branch behind a Render staging service. Never the Neon `production` branch. Root `.env.local` points Prisma at `production`, so override `DATABASE_URL` / `DATABASE_URL_UNPOOLED` explicitly for any CLI command.

---

## Step-by-step checks

### Step 1 — Define targets and pass criteria

- [x] List journeys to exercise: `GET /api/v1/public/doctors`, `GET /api/v1/public/clinic`, doctor availability, authenticated reads via a pre-issued token pool, and staff/admin reads
- [x] Keep login out of the hot path: auth routes have lockout and IP limits, public reads do not
- [x] Write starting numbers: expected normal = 20 concurrent users, peak = 50, stretch = 100
- [x] Set pass criteria: error rate <1%, p95 <500 ms for reads / <1000 ms for writes, no unexplained 5xx, DB connections below pool limit
- [x] Define "breaking point" as the first concurrency level where a criterion fails
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\load-stress-step1-targets-and-criteria.md` (read-only capacity mix with endpoint weights; pre-issued token pool and no auth calls in the VU loop; smoke 1 / normal 20 / peak 50 / stretch 100 VUs with a 75→100→150→200→300 stress ladder; error rate <1%, read p95 <500 ms, write p95 <1000 ms in the Step 9 micro-journey, no unexplained 5xx, connections below pool limit; breaking point = first confirmed failing level during the hold. Definitions only — no load was generated.)

### Step 2 — Install and verify tools

| Tool | Use | Install | Verify |
| --- | --- | --- | --- |
| k6 | Main load/stress runner | `winget install k6` / `choco install k6` / [releases](https://k6.io/docs/get-started/installation/) | `k6 version` |
| autocannon | Quick single-endpoint cross-check | `npx autocannon --version` | `npx autocannon --help` |
| Render dashboard | API CPU, memory, restarts | web UI | screenshot |
| Neon dashboard | DB connections, CPU, query time | web UI | screenshot |
| Browser DevTools / Lighthouse | Client-side rendering cost | built into Chrome | report |
| `psql` / Prisma Studio | Spot-check DB state during test | already available | `psql --version` |

Windows install route: `winget install k6`; autocannon and Prisma are available through the repo's npm dependencies and `npx`. Record `tool: version` for each one before starting.

- [x] Tools installed and versions recorded — Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\load-stress-step2-tool-versions.md` (k6 `v2.4.0`; autocannon `v9.0.0` with help verified; psql `PostgreSQL 18.3`; Prisma CLI `7.10.1` / Studio `0.33.0`; Node `v22.18.0`; Lighthouse CLI `12.8.2`; Playwright `1.65.1`; Chrome `158.0.8127.37`; winget `v1.29.380`. No new install was needed. Render/Neon dashboard capture is deferred to execution steps.)

### Step 3 — Prepare an isolated environment

- [x] Render staging API points at a separate Neon branch created from `production`, never at `production` itself — service `city-care-clinic-api-load-staging` (`srv-dc6mrj61egvs73fkjhi0`) deployed from `main` with `autoDeploy off`, backed by Neon `br-ancient-shape-bieogz4p`
- [x] Representative data seeded into the staging branch (e.g., 50 doctors, ~10k slots, 500 patients, a few weeks of appointments)
- [x] Email disabled or test Resend key; Razorpay in test mode; no real notifications or charges (local and deployed staging use `NODE_ENV=test`; Resend, Razorpay, and Cloudinary credentials were not set; seed inserted rows directly)
- [x] Test accounts exist for patient/staff/admin; credentials only in env vars (`TEST_USER_EMAIL`, `TEST_USER_PASSWORD`)
- [x] `curl -s <K6_BASE_URL>/health` returns healthy before testing (base URL already includes `/api/v1`) — deployed staging at `https://city-care-clinic-api-load-staging.onrender.com/api/v1/health` returned `200 {"status":"ok","db":"up"}`; local staging setup check also passed
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\load-stress-step3-isolated-environment.md` (staging branch `staging-load-20261130` / `br-ancient-shape-bieogz4p`, child of production, not default/primary/protected; synthetic seed: 553 users, 500 patients, 50 doctors, 300 schedules, 12,000 slots, 500 appointments, 500 payments, 500 audit rows, 0 holds/notifications; patient/staff/admin accounts created with credentials in `load-stress.env` mode `0600`; production row counts unchanged) and `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\load-stress-step3-render-staging.md` (Render service `srv-dc6mrj61egvs73fkjhi0`, deploy `dep-dc6mrju1egvs73fkjimg` live at 2026-11-30T12:37:26Z, deployed health 200 `{"status":"ok","db":"up"}`, env var keys set without secret values; no load generated)

### Step 4 — Write the workload script

- [x] Create `scripts/load/k6-journeys.js` using the snippet below
- [x] Base URL and thresholds come from env; no hardcoded secrets or production host
- [x] Model think time (1–3 s) so VUs approximate real concurrent users
- [x] Start with public reads; keep login out of the hot path (lockout would skew results). Add authenticated reads later using a pre-issued token (15-minute TTL, so refresh between stages) or a pool of test users
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\load-stress-step4-workload-script.md` (`k6 inspect` exited 0; env-driven URL/thresholds/concurrency; Step 1 weights; 1–3 s think time; no login in the VU loop; `K6_TOKENS` pool with `K6_REQUIRE_AUTH=1` gate; no secrets or production host in the script). Script has not been executed yet.

```js
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = __ENV.K6_BASE_URL || 'http://localhost:3000/api/v1';
const target = Number(__ENV.K6_TARGET || 50);

export const options = {
  stages: [
    { duration: __ENV.K6_RAMP || '2m', target },
    { duration: __ENV.K6_HOLD || '5m', target },
    { duration: '1m', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500'],
  },
};

export default function () {
  const r = http.get(`${BASE}/public/doctors`);
  check(r, { 'doctor list 200': (res) => res.status === 200 });

  const a = http.get(`${BASE}/public/clinic`);
  check(a, { 'clinic 200': (res) => res.status === 200 });

  sleep(1);
}
```

### Step 5 — Single-user smoke

- [x] `K6_TARGET=1 K6_RAMP=10s K6_HOLD=1m k6 run scripts/load/k6-journeys.js` → 0 failed checks (final run at 2026-11-30T13:41Z: 35/35 checks passed, 0 read failures, read p95 361.6 ms)
- [x] Confirm the run created no duplicate bookings and sent no emails/payments (appointments and payments stayed at 500; seat_holds stayed 0; no new notifications during the smoke; staging has no Resend or Razorpay keys; production unchanged)
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\load-stress-step5-smoke.md` (two failed setup attempts — missing `Intl` in k6 and expired 15-minute tokens — are documented; neither was treated as a capacity result. Final run used freshly issued env-only tokens and passed.)

### Step 6 — Baseline load (expected normal)

- [x] Run with `K6_TARGET=20 K6_RAMP=2m K6_HOLD=10m K6_RAMP_DOWN=1m` (20 VUs reached, 10 min hold, 6430 requests at 8.239 RPS)
- [x] Record: VUs reached, RPS, p50/p95/p99, error rate (p50 108.7 ms, p90 430.88 ms, p95 618.5 ms, p99 not captured in this run — max 1.99 s; 0.00% read errors; `summaryTrendStats` updated to include p(99) for later levels)
- [x] Record: Render CPU/memory, Neon connections/CPU, Node process memory, any slow query (Render CPU max 0.0771/0.15, memory max 179.9 MB/536.9 MB over 14 samples; Neon backends 10 of 901 max at three samples; slow queries unavailable — `pg_stat_statements` not installed and installing it needs approval)
- [ ] All pass criteria from Step 1 hold — **FAIL:** read p95 618.5 ms exceeds the 500 ms target; checks, error rate, 5xx, and connections pass
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\load-stress-step6-final.md` (final clean run), `...\load-stress-step6-failed-attempt.md` (discarded first attempt, paused rerun, and fix). Step 6 remains unticked as a result.

### Step 7 — Peak load

- [x] Run with `K6_TARGET=50 K6_RAMP=2m K6_HOLD=10m K6_RAMP_DOWN=1m` (50 VUs reached, 10 min hold, 14414 requests at 18.217 RPS)
- [x] Record the same metrics; note the first resource to saturate — Render Free-plan CPU rose to 0.1388 of 0.15 (~92.5%) versus ~51% at 20 VUs; p50 225.95 ms, p95 1.2 s, p99 1.99 s; memory ~34%, Neon connections 10/901
- [ ] All pass criteria still hold — **FAIL:** read p95 1.2 s exceeds the 500 ms target; checks, error rate, 5xx, and connections pass
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\load-stress-step7.md` (k6 log and Render/Neon telemetry; first saturating resource is Render CPU). Step 7 remains unticked as a result.

### Step 8 — Stress test to breaking point

- [x] Increase `K6_TARGET` in steps until a criterion fails; record the exact level — first criterion failure at 20 VUs (p95 618.5 ms, observed twice); 75-VU rung was the first hard failure (1.13% errors, 2.56 s p95, Render CPU at 100% of 0.15); ladder stopped there because higher rungs cannot change the first-failing level
- [x] After load stops, confirm `/api/v1/health` recovers and no holds/locks are stuck — health 200 `{"status":"ok","db":"up"}` at ~15:08Z; staging `seat_holds=0`, `blocked_locks=0`, `idle in transaction=0`, `lock waits=0`; production unchanged
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\load-stress-step8.md` (75-VU k6 log, 12 Render samples, 3 Neon connection samples, post-load health and lock checks)

### Step 9 — Correctness under load

- [x] During a run, verify no two appointments occupy the same seat and the cap of 6 is never exceeded — 10 concurrent bookings on one slot produced exactly 6×201 and 4×409; staging post-run duplicate active pairs 0, capacity violations 0, `booked_count` mismatches 0; all 106 created bookings cancelled
- [x] Confirm seat holds expire deterministically after the test — desk booking/cancel created no holds (staging `seat_holds=0`), scheduler runs `expireStaleHolds` every 60 s with a 10-minute TTL, and the unchanged security Step 9 expiry test passed 2/2 at a fixed cutoff
- [x] `npx prisma migrate status` still clean (15 migrations, up to date); DB constraint tests still pass — `bookingGuard` 12/12, booking concurrency integration 4/4, `db:assert` 21/22 (all enforcement checks pass; the one red check is a pre-existing derived-instant data issue on 506 stale `doctor_booking_test` slots, not a constraint). Caveat recorded in evidence.
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\load-stress-step9.md` (write p95 800.09 ms < 1000 ms, 0 write failures, contention 6/10, post-run SQL invariants, migrate status, constraint suites, and the `db:assert` caveat)

### Step 10 — Quick cross-check

- [x] `npx autocannon -c 50 -d 30 <staging base>/api/v1/public/doctors` → 1000 requests in 30.41 s, 38.14 avg RPS; latency p50 1604 ms, p97.5 2658 ms, p99 2708 ms, max 2917 ms; no errors. Corroborates the k6 finding that Render Free-plan CPU is the bottleneck.
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\load-stress-step10.md` (raw output in `...\load-stress-step10-autocannon.log`)

### Step 11 — Write the capacity result

- [x] State it plainly: "At 20 concurrent users / 8.24 RPS: p95 = 618.5 ms, errors = 0%; first failure at 20 users" (first criterion failure 20 VUs; first hard failure 75 VUs with 1.13% errors; last fully passing level 1 VU / p95 361.6 ms)
- [x] Name the bottleneck and one concrete fix — Render Free-plan CPU is the first resource to saturate (0.1388/0.15 at 50 VU, 0.15/0.15 at 75 VU) while memory stays ~34% and Neon connections stay 10/901; fix: move the API to a paid Render plan with at least 1 vCPU (secondary: cache public doctors list/availability)
- [x] Recommend a safe operating limit — ≤14 concurrent users / ~6 RPS (~70% of the 20-VU first-failure level) on the current Free plan; re-measure after the CPU upgrade
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\load-stress-step11.md` (derived only from Steps 5–10 staging measurements)

### Step 12 — Fix and re-test / sign-off

- [ ] Apply the fix, re-run only the failing level, confirm improvement — **deferred by accepted decision**: no paid CPU upgrade was purchased, and the production API is also on the Free plan, so a staging-only upgrade would not describe production
- [ ] Re-run Step 6 once for a final clean baseline — **not performed**; the 20-VU p95 failure remains the recorded baseline
- [ ] Sign off below — **partial/open** pending the accepted deferral

| Area | Reviewer | Date | Evidence / notes | Signed off |
| --- | --- | --- | --- | --- |
| Steps 1–4 (setup) | AbiDev2003 | 2026-11-30 | Evidence files in `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\`: `load-stress-step1-targets-and-criteria.md`, `load-stress-step2-tool-versions.md`, `load-stress-step3-isolated-environment.md`, `load-stress-step3-render-staging.md`, `load-stress-step4-workload-script.md`; no production load used | [ ] |
| Steps 5–10 (execution) | AbiDev2003 | 2026-11-30 | Isolated staging runs and cross-checks in `load-stress-step5-smoke.md`, `load-stress-step6-final.md`, `load-stress-step7.md`, `load-stress-step8.md`, `load-stress-step9.md`, `load-stress-step10.md`; Steps 6–7 failed on read p95 and remain unticked | [ ] |
| Steps 11–12 (result) | AbiDev2003 | 2026-11-30 | Capacity result in `load-stress-step11.md`; Step 12 fix/re-test deferred in `load-stress-step12-deferral.md`; result sign-off remains open | [ ] |

**Reminder:** an unchecked box means "not measured yet", not "probably fine".
