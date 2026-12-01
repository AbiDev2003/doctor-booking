---
name: testing-execution-order
description: Use when deciding which testing checklist to run next in the doctor-booking repo (security, E2E/a11y/DR, load/stress, sign-off).
---

# Testing Execution Order

## Current status

- Unit + integration + test-DB: **done** (633 committed baseline passed, 0 failed; re-verified after the Step 6 header fix). Order 6 rerun on 2026-11-30 confirmed 579 unit + 54 integration tests green. The current uncommitted Step 10 guard adds 5 unit tests: 584 unit + 54 integration = 638 local tests green. Do not re-run unless relevant code changes.
- Security Steps 1–7: **done**. Malware scanning is closed by documented risk acceptance from `AbiDev2003`. Security Steps 8–9: **done**. E2E/a11y Steps 1–8: **done** (screen-reader smoke operator-reported PASS). DR Steps 9–11: **done** (PITR scratch restore verified; scratch branch deleted with explicit consent). Load/stress Steps 1–5: **done** (targets/pass criteria defined; tool versions recorded; isolated Neon branch seeded; Render staging service deployed and healthy; k6 workload script written and inspected; 1-VU smoke passed). Steps 6–7: **executed but failed** on read p95 (618.5 ms at 20 VU; 1.2 s at 50 VU) and remain unticked. Steps 8–11: **done**. Step 12: **accepted deferral** — no paid CPU upgrade, consistent with the Free-plan decision.
- **Free-plan scope decision (2026-12-01):** no upgrades will be purchased. Neon protected branches (paid plan), IP Allow / public-connection restriction (Scale), and paid Render CPU are recorded as accepted gaps, not pending tasks. Evidence: `free-plan-scope-decision.md`.
- Security Step 11: redaction, production mailer rejection, and audit/requestId checks are **done** with evidence. Monitoring alerts, email/DNS, and privacy checks remain. Final sign-off: **partial** — accessibility + DR boxes ticked; staging E2E and reviewer table remain open.

## Workflow

**Strictly sequential. Do not run tracks in parallel.** Both E2E and the integration suites use `doctor_booking_test`, so parallel runs can reset shared rows and invalidate evidence.

1. `security-checks.md` Steps 1–4 — **hard gate**. Done.
2. `security-checks.md` Steps 5–9 — auth/authz, headers, input/uploads, payments/webhooks, booking integrity. **Done.**
3. `additional-testing.md` Steps 1–8 — E2E + accessibility, only after Order 2 is green. **Done.**
4. `additional-testing.md` Steps 9–11 (DR) — record evidence once; link from `security-checks.md` Step 10. **Done** (scratch branch deleted with consent).
5. `load-stress-testing.md` Steps 1–12 — Steps 1–5 and 8–11 done (Render staging service deployed and healthy; k6 workload script inspected; 1-VU smoke passed; breaking point recorded; write correctness passed with a recorded `db:assert` stale-data caveat; autocannon cross-check and capacity result recorded); Steps 6–7 executed and failed on read p95, so they stay unticked; Step 12 fix/re-test is an accepted deferral under the Free-plan decision. Execute only after Orders 3 and 4 are green.
6. `security-checks.md` Steps 10–12 — **in progress**. 2026-11-30 local rerun completed typechecks, test typecheck, lint, client build, 579 unit tests, 54 isolated test-DB integration tests, gitleaks across 128 commits, and the dependency gate. A 2026-12-01 rerun of server typecheck, test typecheck, lint, and unit tests passed with 584 unit tests after adding the guard. Step 11 redaction/mailer/audit checks are done. Step 10 hardening is mostly applied: `app_rw` roles/timeouts, Render env switch, `deploy_only` on both services, live health, and clean migrations are evidenced; the local `db:reset` guard has 5/5 tests but still needs a code deploy. Remaining: commit/push/deploy the guard, rotation/MFA verification, Step 11 monitoring/email/privacy, Step 12 OWASP/ASVS + staging DAST/smoke, and reviewer sign-off.
7. When asked "what next?", answer with the **single next step**, not the whole list.

## Order 6 pending backlog

Execute these items later; do not mark them done without recorded, redacted evidence.

### Security Step 10 — Dashboard/deployment evidence (Free-plan scope)

- **Accepted gap, not pending:** protect the Neon `production` branch and restrict public database connections. Protected branches need a paid plan and IP Allow needs Scale; no upgrades will be purchased.
- **Done except the accepted network gap:** `app_rw` least-privilege roles and `statement_timeout=30s` / `lock_timeout=5s` exist on both branches; Render uses the pooled/direct `app_rw` URLs with `sslmode=require`; `pg_stat_activity` confirms `app_rw|pgbouncer`; health is 200 and row counts are unchanged.
- **Partially done:** Render `preDeployCommand=npx prisma migrate deploy` is set on both services; env vars were applied by `deploy_only` on both services and both deploys are live. `MIGRATION_DATABASE_URL` support and the `db:reset` guard are local/uncommitted with 5/5 focused tests; they still need a commit/push and code deploy before the box can be ticked.
- The Render API key now has *Environment variables: Read & write* on Services. No credential values were pasted into chat or the repository.
- Execute and verify the secret-rotation runbook: rotate JWT, Razorpay, Resend, Cloudinary, and DB credentials; revoke former-contributor access in every dashboard.
- Verify MFA for Render, Vercel, Neon, Razorpay, Resend, Cloudinary, DNS, and email; verify only named, approved admin accounts remain.
- Keep the runbook and dashboard evidence in redacted external test evidence; do not add secrets or PII to the repository.

### Security Step 11 — Logging, email, monitoring, privacy

- **Done:** redaction tests for password, token, OTP, and `?token=` URLs; live probe 7 redactions / 0 leaks and URL sanitizer test 5/5.
- **Done:** `ConsoleMailer` is unusable in production; boot rejected without `RESEND_API_KEY`.
- **Done:** AuditLog request/correlation review; 99/106 production rows have `request_id`, 7 historical/system rows are null and documented, and `scheduleRequestId` vs `requestId` is documented.
- Configure alerts for auth failures, lockouts, 403 spikes, 5xx responses, webhook verification failures, DB saturation, and failed deploys/migrations.
- Verify failed auth, 403, and webhook events include enough operational context without unnecessary PII.
- Verify SPF, DKIM, and DMARC; confirm the Resend key is production-domain scoped and credential email goes only to active ADMINs with `CLINIC_OWNER_EMAIL` fallback, never STAFF.
- Document PII inventory, retention/deletion, consent notice, export/deletion owner, applicable regulation review, and time-bound/logged contractor access.
- Record evidence for each check outside the repository and update [security-checks.md](../../../security-checks.md) with redacted references.

### Security Step 12 — Remaining verification and sign-off

- Complete the OWASP Top 10/ASVS walkthrough and track every finding to closure.
- Run ZAP or Burp baseline against staging and triage every finding.
- Run the staging smoke test: login, role-gated pages, booking, payment webhook, admin approval, and email delivery.
- Run full-site sign-up and onboarding tests for every supported account path, including registration, email verification, login, role-appropriate landing/access, and account claim or password reset where applicable. Use staging/test accounts and verify the flows from the public site through the resulting authenticated experience.
- Re-run the full suite immediately before release if relevant code or dependencies changed.
- Fill the reviewer table in [security-checks.md](../../../security-checks.md):
  - Steps 1–4 reviewer evidence
  - Steps 5–11 production evidence
  - Step 12 verification evidence
  - Overall release approval
- Do not mark the overall release as approved until every Step 10/11 item that is actionable on Free and every staging DAST/smoke check has evidence. Free-plan accepted gaps are documented, not silently treated as passes.

## Commands (from repo root)

```bash
npm test --prefix server
npm run test:integration --prefix server
npm run typecheck
npm run lint
```

## Gates and stack rules

- Stack: Render API + Vercel client + Neon Postgres. Target staging/test only.
- Never load/stress production; use an isolated Neon branch or `doctor_booking_test`.
- Email disabled or test Resend key; Razorpay test mode; credentials only in env vars.
- Work on `main`; no seed in production; one deploy per push.

## References

- Order and rules: `../../../testing-execution-order.md`
- Security: `../../../security-checks.md`
- Load/stress: `../../../load-stress-testing.md`
- E2E/a11y/DR: `../../../additional-testing.md`
- Test metrics: `../../../testing-quantities.md`
- Deploy workflow: `../../../ai-agent-workflows.md`

## Evidence rules

- Unchecked = not done. Tick only with recorded evidence.
- Redact secrets, tokens, cookies, and PII. No secrets in repo, chat, logs, or docs.
- Verify every change with typecheck, build, and health check before deploy.
