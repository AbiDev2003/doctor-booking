---
name: testing-execution-order
description: Use when deciding which testing checklist to run next in the doctor-booking repo (security, E2E/a11y/DR, load/stress, sign-off).
---

# Testing Execution Order

## Current status

- Unit + integration + test-DB: **done** (633 tests passed, 0 failed; re-verified after the Step 6 header fix). Do not re-run unless relevant code changed.
- Security Steps 1–6: **done**. Security Step 7: **6/7 boxes done** (Zod validation / generic 422, raw-SQL review, body-size limit, upload validation, credential-document isolation, client HTML/redirect safety); malware scanning is **pending** (needs integration or named risk owner). Steps 8–9, E2E/a11y, DR, load/stress, and final sign-off: **pending**.

## Workflow

**Strictly sequential. Do not run tracks in parallel.** Both E2E and the integration suites use `doctor_booking_test`, so parallel runs can reset shared rows and invalidate evidence.

1. `security-checks.md` Steps 1–4 — **hard gate**. Done.
2. `security-checks.md` Steps 5–9 — auth/authz, headers, input/uploads, payments/webhooks, booking integrity. **In progress: Steps 5–6 done; Step 7 6/7 boxes done, malware pending.**
3. `additional-testing.md` Steps 1–8 — E2E + accessibility, only after Order 2 is green.
4. `additional-testing.md` Steps 9–11 (DR) — record evidence once; link from `security-checks.md` Step 10.
5. `load-stress-testing.md` Steps 1–12 — only after Orders 3 and 4 are green.
6. `security-checks.md` Steps 10–12 — re-run Steps 2 and 4, then sign off.
7. When asked "what next?", answer with the **single next step**, not the whole list.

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
