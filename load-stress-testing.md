# Load and Stress Testing

**Status: pending review.** Every box is unchecked until a measured result is recorded next to it.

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

- [ ] List journeys to exercise: `GET /api/v1/public/doctors`, `GET /api/v1/public/clinic`, doctor availability, authenticated reads via a pre-issued token pool, and staff/admin reads
- [ ] Keep login out of the hot path: auth routes have lockout and IP limits, public reads do not
- [ ] Write starting numbers: expected normal = __ concurrent users, peak = __, stretch = __
- [ ] Set pass criteria: error rate <1%, p95 <500 ms for reads / <1000 ms for writes, no unexplained 5xx, DB connections below pool limit
- [ ] Define "breaking point" as the first concurrency level where a criterion fails
- Evidence: ______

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

- [ ] Tools installed and versions recorded — Evidence: ______

### Step 3 — Prepare an isolated environment

- [ ] Render staging API points at a separate Neon branch created from `production`, never at `production` itself
- [ ] Representative data seeded into the staging branch (e.g., 50 doctors, ~10k slots, 500 patients, a few weeks of appointments)
- [ ] Email disabled or test Resend key; Razorpay in test mode; no real notifications or charges
- [ ] Test accounts exist for patient/staff/admin; credentials only in env vars (`TEST_USER_EMAIL`, `TEST_USER_PASSWORD`)
- [ ] `curl -s <K6_BASE_URL>/health` returns healthy before testing (base URL already includes `/api/v1`)
- Evidence: ______

### Step 4 — Write the workload script

- [ ] Create `scripts/load/k6-journeys.js` using the snippet below
- [ ] Base URL and thresholds come from env; no hardcoded secrets or production host
- [ ] Model think time (1–3 s) so VUs approximate real concurrent users
- [ ] Start with public reads; keep login out of the hot path (lockout would skew results). Add authenticated reads later using a pre-issued token (15-minute TTL, so refresh between stages) or a pool of test users
- Evidence: ______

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

- [ ] `K6_TARGET=1 K6_RAMP=10s K6_HOLD=1m k6 run scripts/load/k6-journeys.js` → 0 failed checks
- [ ] Confirm the run created no duplicate bookings and sent no emails/payments
- Evidence: ______

### Step 6 — Baseline load (expected normal)

- [ ] Run with `K6_TARGET=<expected normal> K6_RAMP=2m K6_HOLD=10m`
- [ ] Record: VUs reached, RPS, p50/p95/p99, error rate
- [ ] Record: Render CPU/memory, Neon connections/CPU, Node process memory, any slow query
- [ ] All pass criteria from Step 1 hold
- Evidence: ______

### Step 7 — Peak load

- [ ] Run with `K6_TARGET=<peak> K6_RAMP=2m K6_HOLD=10m`
- [ ] Record the same metrics; note the first resource to saturate (CPU, DB connections, event loop, pool)
- [ ] All pass criteria still hold
- Evidence: ______

### Step 8 — Stress test to breaking point

- [ ] Increase `K6_TARGET` in steps (e.g., peak ×1.5, ×2, ×3) until a criterion fails; record the exact level
- [ ] After load stops, confirm `/api/v1/health` recovers and no holds/locks are stuck
- Evidence: ______

### Step 9 — Correctness under load

- [ ] During a run, verify no two appointments occupy the same seat and the cap of 6 is never exceeded
- [ ] Confirm seat holds expire deterministically after the test
- [ ] `npx prisma migrate status` still clean; DB constraint tests still pass
- Evidence: ______

### Step 10 — Quick cross-check

- [ ] `npx autocannon -c 50 -d 30 <base>/api/v1/public/doctors` → record RPS and latency for comparison
- Evidence: ______

### Step 11 — Write the capacity result

- [ ] State it plainly: "At __ concurrent users / __ RPS: p95 = __ ms, errors = __%; first failure at __ users"
- [ ] Name the bottleneck and one concrete fix. Candidates here: Render Free plan CPU/sleep, Neon autoscaling 0.25–2 CU, connection pool size, slot-availability query, or a missing index
- [ ] Recommend a safe operating limit (e.g., ~70% of breaking point)
- Evidence: ______

### Step 12 — Fix and re-test / sign-off

- [ ] Apply the fix, re-run only the failing level, confirm improvement
- [ ] Re-run Step 6 once for a final clean baseline
- [ ] Sign off below

| Area | Reviewer | Date | Evidence / notes | Signed off |
| --- | --- | --- | --- | --- |
| Steps 1–4 (setup) | ______ | ______ | ______ | [ ] |
| Steps 5–10 (execution) | ______ | ______ | ______ | [ ] |
| Steps 11–12 (result) | ______ | ______ | ______ | [ ] |

**Reminder:** an unchecked box means "not measured yet", not "probably fine".
