# Security Checks

**Status: partially evidenced, pending reviewer sign-off.** A box is ticked only when recorded evidence exists; unchecked boxes remain open or are annotated as accepted gaps. No check is assumed done.

Scope: Express/TypeScript/Prisma API in `server/`, React/Vite client in `client/`. JWT access token is held in client memory; the opaque refresh token is in an httpOnly cookie. Roles: `PATIENT`, `DOCTOR`, `STAFF`, `ADMIN`. Integrations: Resend, Razorpay, Cloudinary. Deploy: Render (API + migrations), Vercel (client).

**Free-plan scope decision (2026-12-01):** no paid upgrades will be purchased. Neon protected branches are a paid-plan feature and IP Allow / public-connection restriction is a Scale-plan feature, so the branch/network controls in Step 10 are **accepted gaps on Free**, not pending upgrade tasks. The same decision closes the load/stress Step 12 CPU-upgrade deferral. Only controls available on Free remain actionable; boxes stay unchecked unless separate evidence exists. Decision record: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\free-plan-scope-decision.md`.

## How to run

1. Go in order. Steps 1–4 are gates; do not continue until they pass. Steps 5–9 may be done in parallel, but record each separately.
2. Commands assume Git Bash/WSL/macOS; use PowerShell equivalents if needed. Every command is read-only.
3. Evidence = redacted command output, screenshot, ticket, or test name. Never paste raw secrets, cookies, tokens, or connection strings; redact query strings (`?token=`, `?otp=`, `?code=`, `?signature=`). Keep scan reports outside the repo, in `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\`.
4. Re-run Step 2 and Step 4 at the very end (Step 12).
5. Installs happen **in Step 1**: several tools are not present yet, and that is expected. Record `tool: version` for each one.
6. Target staging/test only. The only Neon branch today is `production` (unprotected, public connections allowed); create an isolated staging branch before any DB-affecting check.

---

## Step-by-step checks

### Step 1 — Install and verify tools

| Tool | Use | Install | Verify |
| --- | --- | --- | --- |
| gitleaks | Secrets in working tree + full history | `winget install gitleaks` / `scoop install gitleaks` / [releases](https://github.com/gitleaks/gitleaks/releases) | `gitleaks version` |
| trufflehog | Verified-secret scan of git history | `pipx install trufflehog` / Docker `trufflesecurity/trufflehog` | `trufflehog --version` |
| GitHub Secret Scanning + Push Protection | Continuous guard on pushed commits | Repo → Settings → Code security and analysis | screenshot |
| npm audit | Known CVEs in dependencies | built into npm | `npm --version` |
| OSV-Scanner | Second dependency verdict | [release binary](https://github.com/google/osv-scanner/releases) | `osv-scanner --version` |
| Dependabot / Renovate | Patch automation | add `.github/dependabot.yml` with weekly npm updates | config review |
| ESLint + typescript-eslint (+ `eslint-plugin-security`) | Unsafe code patterns | already present; add plugin later | `npm run lint` |
| Vitest + Supertest | Auth, roles, business rules | already present | `npm test`, `npm run test:integration` |
| Prisma CLI | Schema/migration integrity | already present | `npx prisma migrate status` |
| OWASP ZAP or Burp Suite | DAST against staging | desktop app or Docker | scan report |
| curl + browser DevTools + SSL Labs + Mozilla Observatory | Headers, cookies, CORS, TLS | built in / web tools | `curl -I <url>` |
| ClamAV (or documented accepted risk) | Upload malware scanning | installer / package manager | `clamscan --version` |

Windows install route used for this repo: `winget install gitleaks` (or `scoop install gitleaks`), `pipx install trufflehog` after installing `pipx`, OSV-Scanner and gitleaks release binaries from GitHub, `winget install k6` for the load phase, and ClamAV via installer or a named accepted-risk owner. Verify every tool with the Version column above.

- [x] All required tools installed and versions recorded — Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\security-step1-tools.md` (tool versions recorded; user confirmed 2026-11-29 that GitHub Secret scanning and Push protection are both enabled)

### Step 2 — Secrets: working tree and full history

Tools: gitleaks, trufflehog, GitHub Secret Scanning + Push Protection.

- [x] `gitleaks detect --source . --redact --report-format json --report-path <outside-repo>/gitleaks.json` → 0 findings after 11 commit-specific false positives allowlisted in `.gitleaksignore`
- [x] `trufflehog git file://. --only-verified --json` → 0 verified findings
- [x] GitHub Secret Scanning + Push Protection enabled (user-confirmed 2026-11-29)
- [x] `git check-ignore -v .env.local server/.env` → both ignored; `git ls-files | grep -iE '\.env'` → only `server/.env.example` (root `.env.local` holds the Neon branch URLs and a Vercel OIDC token — values never printed)
- [x] `grep -rilE 'sk_live_|rzp_live_|JWT_ACCESS_SECRET|DATABASE_URL|RESEND_API_KEY|CLOUDINARY_API_SECRET' client/src client/dist client/index.html` → no matches
- [x] No secret, key, password, or connection string committed anywhere, including history
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\security-step2-secrets.md`

### Step 3 — Environment and config

Tools: shell, `server/src/config.ts`, `server/.env.example`.

- [x] Every required key in `config.ts` is documented in the example; no real values — 5 required keys, all documented; `NODE_ENV` is defaulted, not required; example has no live secret prefixes
- [x] `JWT_ACCESS_SECRET` ≥32 chars, random, different from `RAZORPAY_KEY_SECRET`; example is 24 chars (`replace…`) and must be replaced — local value is 96 chars, not a placeholder, heuristic-random, and different; example is 24 chars/placeholder
- [x] No `JWT_REFRESH_SECRET` by design — refresh tokens are opaque, SHA-256-hashed and revocable (§6.3); local `server/.env` still has a stale copy, so confirm it is absent from `config.ts` and `server/.env.example` — absent from both; stale local env key is unread
- [x] Deliberately break a required env value → server exits 1 with only the field name, no value printed — 3 cases passed (invalid timezone, production without Resend, partial Cloudinary)
- [x] Production requires `RESEND_API_KEY`; Cloudinary keys are all-or-none; `RAZORPAY_WEBHOOK_SECRET` set in the **Render** environment (intentionally blank locally) — config rules and local blank webhook verified; user added the webhook secret to Render and confirmed redeploy
- [ ] `CLIENT_URL` is the exact production origin; `NODE_ENV=production`; dev/test/prod use separate DBs, keys, folders, sender domains — user confirmed exact origin and `NODE_ENV=production`; only the Neon `production` branch exists, so separate staging DB is deferred and this box remains unchecked
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\security-step3-env-config.md`

### Step 4 — Dependency audit

Tools: npm audit, OSV-Scanner, Dependabot/Renovate.

- [x] `npm audit --audit-level=high` — exit 0, 0 vulnerabilities
- [x] `npm --prefix client audit --audit-level=high` — initially 2 high / 9 moderate; after `npm audit fix`, exit 0, 0 vulnerabilities
- [x] `npm --prefix server audit --audit-level=high` — initially 8 high / 11 moderate; after fix, 3 high remain via Prisma → effect and are documented as an accepted exception
- [x] `osv-scanner --lockfile=package-lock.json --lockfile=client/package-lock.json --lockfile=server/package-lock.json` — after fix, `effect@3.20.0` / `GHSA-7589-6fvf-x4pw` remains under the accepted exception
- [x] Every high/critical finding fixed or explicitly accepted, with advisory IDs — user accepted residual `GHSA-7589-6fvf-x4pw` on 2026-11-29; npm's only fix was a major Prisma downgrade to 6.12.0
- [x] `.github/dependabot.yml` added with weekly npm updates for `/`, `/client`, and `/server`
- [x] `vercel.json` install command changed from `npm install` to `npm ci`
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\security-step4-dependencies.md`

### Step 5 — Authentication and authorization

Tools: Vitest, Supertest, Node test runner, ESLint.

- [x] `npm run typecheck`, `npm --prefix server run typecheck:tests`, `npm run lint` — all exit 0 (2 non-blocking client warnings)
- [x] From repo root: `npm test --prefix server` and `npm run test:integration --prefix server` (isolated `doctor_booking_test` only; the runner forces both DB URL variables to the test DB) — committed baseline 579 unit + 54 integration, 0 failed; current uncommitted guard adds 5 unit tests (584 unit locally), integration unchanged at 54
- [x] Route inventory: every mutating route has an auth gate; anonymous → 401, wrong role → 403 — 49/49 gated mutations returned 401; role/ownership 403s covered by integration tests
- [x] Password hashing (bcrypt) cost reviewed; plaintext never logged or stored — cost 10 (`$2b$10$`), logger redacts password/token/cookie fields and never logs bodies
- [x] Login/register/change-password/reset use Zod before DB writes; no user enumeration — Zod 422 before writes; generic login/recovery responses and constant-time dummy bcrypt; no separate change-password endpoint (reset flow covers it)
- [x] Access tokens expire; refresh rotates and old tokens are invalidated; replay rejected and audited; logout revokes server-side and clears cookies — HS256 15m TTL, conditional rotation, replay 401, logout revokes + clears cookie; replay is recorded in `auth_attempts` (token flows) and pino request logs (no dedicated AuditLog action — noted in evidence)
- [x] Password reset and account claim use single-use short-lived tokens and invalidate sessions — runtime probe: second use rejected, `consumedAt` set, 3600s TTL, reset revokes refresh sessions
- [x] DB-backed lockout triggers after configured attempts/clears after window; burst test returns 429 with `Retry-After` — 5 failures → 429 with numeric `retry-after`; success clears run
- [x] No self-service field can grant `ADMIN`; patients/doctors cannot reach another user's row by changing an ID — `role` stripped from registration schema; ownership guards tested
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\security-step5-auth-authz.md`

### Step 6 — Cookies, CORS, headers, transport

Tools: curl, browser DevTools, SSL Labs, Mozilla Observatory.

- [x] Login `set-cookie`: `httpOnly`, `secure` in production, explicit `sameSite`, correct path/domain; no token in `localStorage`/`sessionStorage` — runtime probe: `HttpOnly`, production `Secure` + `SameSite=None`, test `SameSite=Lax`, path `/api/v1/auth`, no Domain; client uses module memory only, no storage APIs
- [x] CORS allows only `CLIENT_URL` with `credentials: true`; no wildcard/reflected origin — probe: exact configured origin returned for allowed/disallowed/null/`*` origins, `Vary: Origin`, credentials true, no reflection
- [x] Deliberate cross-origin CSRF write rejected, or SameSite strategy documented — production uses `SameSite=None; Secure`; attacker preflight gets configured origin only; form POST → 422 with no cookie; refresh cookie path excludes business routes
- [x] `curl -I` on `https://city-care-clinic-pearl.vercel.app` and `https://city-care-clinic-api.onrender.com/api/v1/health` → HSTS, `X-Content-Type-Options`, frame-ancestors, Referrer-Policy (repeat against staging once it exists) — both deployed apps return all five headers after fix; no staging service exists yet, recorded as N/A
- [x] CSP present, or its absence accepted as a documented risk — CSP on both deployed apps: client policy allows own assets/Razorpay/API, API uses strict `default-src 'none'`; both include `frame-ancestors 'none'`
- [x] HTTPS enforced, HTTP redirects; SSL Labs grade A; TLS certs auto-renew; unused CNAMEs removed — HTTP→HTTPS 308/301, SSL Labs lowest A (client) / A+ (API), platform-managed short-lived certs, no stale custom CNAMEs in observed DNS (no zone access)
- [x] `trust proxy = 1` matches Render; spoofed `X-Forwarded-For` cannot bypass rate limits — probe: changing leftmost spoof with same proxy-reported IP still hit 429; lock keys followed rightmost proxy IP in `auth_attempts`
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\security-step6-cookies-cors-headers.md`

### Step 7 — Input, validation, uploads

Tools: Zod, Prisma, Multer, ClamAV (or accepted risk).

- [x] Body/query/params validated by Zod before use; malformed input → 422 with generic message — 99 input sites reviewed; 95 direct Zod parses, 4 documented exceptions; 6 malformed probes returned generic `422 VALIDATION_ERROR` (signed webhook and invalid-JSON boundaries documented separately)
- [x] `git grep -nE 'queryRawUnsafe|\$queryRaw' -- server/src` → 10 tagged-template / `Prisma.sql` call sites reviewed (health, booking, reschedule, patient search, payment convert/order/refund/offline, desk booking); no string-concatenated SQL — plus 8 supplementary `$executeRaw` sites reviewed; zero `queryRawUnsafe`/`Prisma.raw` found
- [x] >1 MB JSON body rejected (limit `1mb`) — probe: 413 `PAYLOAD_TOO_LARGE` for both JSON and raw webhook paths; error handler fixed to stop returning 500 for body-parser overflow
- [x] Uploaded MIME/type/size validated server-side; path-traversal filenames rejected — allowlist + 2 MiB cap + server-generated names; traversal-shaped filename probe stored safely; declared-MIME limitation documented
- [x] Credential documents in a non-public folder; URLs cannot point to another user's file — N/A: no credential document uploads or URLs exist; credentials are text fields only; profile images are descriptive and use validated doctor-id paths
- [x] Malware scanning enabled, or risk accepted with a named owner — risk accepted by `AbiDev2003` for the single authenticated descriptive profile-image upload; ClamAV installed locally but not integrated; review trigger documented
- [x] No `dangerouslySetInnerHTML` on untrusted content; redirects/`next` params allowlisted — no raw-HTML sinks found; `returnTo` accepts only same-origin absolute paths with role-home fallback
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\` — `security-step7-validation.md`, `security-step7-raw-sql.md`, `security-step7-body-limit.md`, `security-step7-uploads.md`, `security-step7-credential-docs.md`, `security-step7-client-injection-redirects.md`, `security-step7-malware-scanning.md` (risk accepted by `AbiDev2003`)

### Step 8 — Payments and webhooks

Tools: Razorpay test mode and dashboard, existing signature tests.

- [x] Razorpay signature verified before state change/email; tampered signature rejected — `/verify` recomputes HMAC before `convertPayment`; 11 pinned signature tests passed; no notification enqueue before signature
- [x] Webhook HMAC verified over raw body (`express.raw` before JSON parser in `app.ts:61`) — parser order verified at `app.ts:77` before `express.json`; 403 probes for tampered and re-serialized bodies
- [x] Replayed events idempotent; duplicate/out-of-order events cannot corrupt state — `SELECT … FOR UPDATE` on order id + guarded writes; replay integration test returned same appointment with zero extra writes
- [x] Amount/currency/order ID/ownership rechecked server-side; client totals ignored — order body only `slotId`; fee/currency from clinic+doctor; ownership rechecked in locked conversion; 6 unit tests + hostile-field parse probe
- [x] Failed/duplicate payment events handled; webhook failures logged — 7 step-5 failure cases settle/refund/audit once; structured `webhook conversion rejected` probe returned 200 with logged `PAYMENT_NOT_FOUND`; refund policy 12/12
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\` — `security-step8-signature.md`, `security-step8-signature-unit.log` (11/11 passed), `security-step8-webhook-hmac.md`, `security-step8-webhook-probe.jsonl`, `security-step8-idempotency.md`, `security-step8-idempotency-integration.log` (54/54), `security-step8-idempotency-targeted.log` (replay 1/1), `security-step8-amount-ownership.md`, `security-step8-amount-unit.log` (6/6), `security-step8-amount-schema-probe.json`, `security-step8-failed-events.md`, `security-step8-failed-events-targeted.log` (7 failure cases), `security-step8-failed-events-refund-policy.log` (12/12), `security-step8-failed-events-webhook-log.log`

### Step 9 — Booking and business-rule integrity

Tools: Vitest integration tests, Prisma CLI.

- [x] Duplicate-slot guard on every creation path; concurrency test passes — shared `assertNoDuplicateForSlot` in 5 creation paths; 4 concurrency integration tests + 12 guard unit tests passed
- [x] DB partial unique index present in production; `npx prisma migrate status` clean — production index valid/ready with matching partial predicate; 15 migrations found and schema up to date (read-only checks only)
- [x] Cap of 6 enforced server-side inside a transaction; holds expire deterministically — production setting 6; 3 creation paths lock patient row and count inside transaction; 2 targeted integration tests passed after hold-expiry actor/rollback fix `1b3faf1`
- [x] No automatic `NO_SHOW`/`COMPLETED`; attendance stays human-owned and staff/admin-only — no job writes attendance; route + service + matrix restrict completion/no-show to staff/admin; 12 integration + 15 unit tests passed
- [x] Credential and schedule/time-off approvals recheck live state in a transaction; pending requests block conflicts and respect the 5-minute gap (`doctor-credential-approval` and `doctor-schedule-approval` integration tests) — static review plus 3 files / 13 tests passed (including 6 focused concurrency/staleness/conflict cases)
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\` — Step 9 boxes 1–5: `security-step9-duplicate-slot.md`, `security-step9-duplicate-concurrency.log` (4/4), `security-step9-duplicate-unit.log` (12/12), `security-step9-production-db.md`, `security-step9-production-index.json`, `security-step9-production-migrate-status.log` (15 migrations, up to date), `security-step9-cap-holds.md`, `security-step9-cap-expiry.log` (2/2), `security-step9-production-cap.json`, regression logs, `security-step9-attendance.md`, `security-step9-attendance-tests.log` (12/12), `security-step9-attendance-unit.log` (15/15), `security-step9-approval.md`, `security-step9-approval-tests.log` (3/3 files, 13/13 tests); Step 9 complete

### Step 10 — Database, deploy, supply chain

Tools: Prisma CLI, Render/Vercel dashboards, npm, MFA.

- [ ] Neon has an isolated staging branch; `production` branch is protected and public connections restricted — **ACCEPTED GAP on Free plan:** isolated child branch exists, but `production` is `protected=false` and the project has `block_public_connections=false` with an empty IP allowlist. Protected branches require a paid plan and IP Allow requires Scale, so no upgrade means this control cannot be satisfied. Read-only Neon inspection in Step 10 evidence.
- [ ] Production DB connection uses TLS; app role least privilege; DB not publicly reachable; pool/statement timeouts set — **DONE except accepted network gap:** Render now uses pooled/direct `app_rw` URLs with `sslmode=require`, `pg_stat_activity` confirms `app_rw|pgbouncer`, and the role has no `CREATEDB`, `CREATEROLE`, `BYPASSRLS`, superuser, or schema `CREATE`, 88 scoped table grants, `statement_timeout=30s` and `lock_timeout=5s`. Health is 200 and row counts are unchanged. Public connections remain an accepted Free-plan gap, so the full box stays unchecked.
- [ ] `npx prisma migrate deploy` is the Render pre-deploy; `migrate reset` blocked; backup restore drill performed. Run Prisma CLI with `DATABASE_URL` / `DATABASE_URL_UNPOOLED` explicitly overridden — root `.env.local` otherwise targets the `production` branch — **IN PROGRESS:** Render `preDeployCommand` is `npx prisma migrate deploy` on both services; env vars were switched and applied by `deploy_only` (both deploys live, health 200), `MIGRATION_DATABASE_URL` support was rehearsed with 15 migrations clean, and production `migrate status` is clean. An uncommitted `db:reset` guard refuses the production branch/host (5/5 focused tests, live guard exit 1), but it must be committed and deployed before this box can be ticked. CLI-overrule rule reaffirmed.
- [x] Test DB isolated and reset requires explicit consent; constraints match schema — `doctor_booking_test` runner refuses `NODE_ENV=production`, requires a `_test` suffix, and forces both URL variables to the test target; resets were consented; `db:assert` 21/22 with all named enforcement checks passing and one recorded stale-data caveat
- [x] Vercel build uses only `VITE_*`; no server secret prefixed for client; source maps/verbose errors not exposed — only `VITE_API_URL` is read in `client/src`; no sourcemap option; deployed headers/TLS and clean client CI recorded in Step 6 evidence
- [x] Debug/seed/test-only routes and Swagger disabled in production — static route/source review found no Swagger and no test-only HTTP routes; dev scripts are local only; `ConsoleMailer` refuses production
- [x] CI gate runs typecheck, test typecheck, lint, client build, tests, and secret/dependency scans before deploy — `.github/workflows/render-deploy.yml` now has a `verify` job gating the Render deploy; dependency gate passes with the dated `GHSA-7589-6fvf-x4pw` exception; workflow YAML parsed clean. Change is uncommitted; no push/deploy.
- [ ] Secret rotation runbook exists (JWT, Razorpay, Resend, Cloudinary, DB); former contributors' access revoked — runbook added at `docs/security/secret-rotation-runbook.md`; actual access revocation is dashboard-only and remains unverified
- [ ] MFA on Render, Vercel, Neon, Razorpay, Resend, Cloudinary, DNS, email; admin accounts few and named — dashboard-only facts; no verifiable evidence available through read-only integrations
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\security-step10-database-deploy-supply-chain.md` (read-only Neon/Render inspection, code/config review, and CI-gate verification; no secrets or PII); `security-step10-free-hardening.md` (staging rehearsal, production role/timeouts, Render `preDeployCommand`, 5/5 guard tests, and the env-var permission blocker). DR restore drill linked from `additional-testing.md` Steps 9–11: `additional-testing-step9-backup-confirmation.md`, `additional-testing-step10-dr-restore.md`, `additional-testing-step10-migrate-status.log`, `additional-testing-step11-integrity.md` (PITR scratch restore, migrate status clean, row counts/integrity matched, RPO 6h history window, RTO ~2 minutes; scratch branch deleted with explicit consent and production verified unchanged). Dependency gate log: `security-step12-dependency-gate.log`; workflow parse: `security-step12-workflow-yaml.txt`.

### Step 11 — Logging, email, monitoring, privacy

Tools: Pino logs, Render/Vercel log alerts, audit table, email DNS settings.

- [x] Redaction test: password/token/OTP/`?token=` URL appear as `[redacted]` in logs — live probe 7 redactions / 0 leaks; focused URL sanitizer test 5/5 passed
- [x] `ConsoleMailer` cannot run in production; no OTPs/reset links in production logs — production boot rejected without `RESEND_API_KEY` (exit 1); console transport unreachable
- [x] Audit rows for admin/staff actions include actor, target, action, timestamp, requestId; `scheduleRequestId` vs `requestId` usage documented — 99/106 production rows have `request_id`; 7 historical/system rows are null and documented as an append-only caveat; schedule-request id is domain metadata, HTTP request id is the correlation id
- [ ] Alerts for auth failures, lockouts, 403 spikes, 5xx, webhook verification failures, DB saturation, failed deploys/migrations
- [ ] Failed auth/403/webhook failures logged with enough context; no unnecessary PII stored
- [ ] SPF/DKIM/DMARC configured and monitored; Resend key scoped to production domain; credential emails only to active ADMIN with `CLINIC_OWNER_EMAIL` fallback, never STAFF
- [ ] PII inventory, retention/deletion policy, consent notice, export/deletion process owner, applicable regulations reviewed, contractor access time-bound and logged
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\` — `security-step11-redaction-live.log`, `security-step11-redaction-unit.log`, `security-step11-prod-mailer.log`, `security-step11-audit-requestid.md` (read-only production aggregate plus source review; no secrets or PII)

### Step 12 — Final verification and sign-off

Tools: OWASP Top 10/ASVS, ZAP or Burp, full suite, production smoke test.

- [ ] OWASP Top 10 / ASVS walkthrough completed; findings tracked to closure
- [ ] ZAP/Burp baseline against staging; findings triaged
- [x] Re-run Step 2 (secrets) and Step 4 (dependencies) — 2026-11-30 rerun: gitleaks scanned 128 commits and found 0 leaks after two verified placeholder false-positive fingerprints were added; dependency gate passed with only the documented `GHSA-7589-6fvf-x4pw` exception
- [x] Full suite green: typecheck, test typecheck, lint, client build, unit + integration tests — 2026-11-30 rerun: client/server typechecks and test typecheck passed; lint passed with 2 existing client hook warnings and 0 errors; client build passed; 579 unit tests passed; 54 integration tests passed across 14 isolated test-DB files. 2026-12-01 server rerun after the Step 10 guard: typecheck, test typecheck, lint, and 584 unit tests passed, 0 failed
- [ ] Staging smoke test: login, role-gated pages, booking, payment webhook, admin approval, email delivery (production smoke only after release approval)
- [ ] Sign-off table below filled

| Area | Reviewer | Date | Evidence / notes | Signed off |
| --- | --- | --- | --- | --- |
| Steps 1–4 (basics) | AbiDev2003 | 2026-11-30 | ______ | [ ] |
| Steps 5–11 (production) | AbiDev2003 | 2026-11-30 | ______ | [ ] |
| Step 12 (verification) | AbiDev2003 | 2026-11-30 | ______ | [ ] |
| Overall release approval | AbiDev2003 | 2026-11-30 | ______ | [ ] |

**Reminder:** an unchecked box means "not reviewed yet", not "probably fine".
