# Additional Testing (E2E, Accessibility, DR)

**Status: partially evidenced, pending reviewer sign-off.** A box is ticked only when a result is recorded next to it; unchecked boxes remain open.

Scope: three optional tracks that sit on top of unit/integration/test-DB work — browser E2E (Playwright), accessibility (WCAG 2.1 AA), and backup restore / disaster recovery. The DR drill is also referenced in `security-checks.md` Step 10; this file gives the executable detail, so record evidence once and link it from both.

**Rule: use the isolated test DB and test accounts. No real emails, payments, or production data.**

## How to run

1. Follow the steps in order. Steps 1–4 are E2E, 5–8 are accessibility, 9–11 are DR, 12 is sign-off.
2. Commands assume Git Bash/WSL/macOS; run npm commands from the directory named in the step.
3. Evidence = redacted command output, screenshot, trace, or ticket. Never paste tokens or PII. Store evidence outside the repo in `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\`.
4. Functional target is the local dev server plus isolated `doctor_booking_test`; DR and capacity use a separate Neon staging branch. Root `.env.local` points Prisma at the `production` branch, so override `DATABASE_URL` / `DATABASE_URL_UNPOOLED` explicitly for any CLI command.

---

## Step-by-step checks

### Step 1 — [E2E] Define critical journeys

- [x] List the flows worth driving through the browser: login, register/verify, patient booking, staff desk arrival/payment, password reset
- [x] Include the approval flows added in `feedc6f`: admin credential approval, admin schedule-change approval, staff appointment history, unclosed-booking reminder path
- [x] For each flow write the expected end state (UI message + DB row changed — appointment, audit row, notification)
- [x] Keep the first pass to ~5 flows; add more later
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\additional-testing-step1-journeys.md` (read-only source/git inspection on `main` at `fe113bd`; flows 1–5 first pass, 6–9 queued; no secrets or PII).

### Step 2 — [E2E] Install and configure Playwright

- [x] From `client/`: `npm install -D @playwright/test` and `npx playwright install chromium`
- [x] Verify: `npx playwright --version`
- [x] Create `client/playwright.config.ts` with `baseURL` from `E2E_BASE_URL` (default `http://localhost:5173`), `E2E_API_URL` for the API under test, and `trace: 'on-first-retry'`
- [x] Test credentials come from env (`E2E_PATIENT_EMAIL`, `E2E_PATIENT_PASSWORD`, `E2E_STAFF_EMAIL`, `E2E_STAFF_PASSWORD`, `E2E_DOCTOR_EMAIL`, `E2E_DOCTOR_PASSWORD`, `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD`); nothing hardcoded
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\additional-testing-step2-playwright-setup.md` (Playwright 1.65.1, Chromium 1255 installed; config uses env names only; typecheck/lint/build verified).

### Step 3 — [E2E] Write and run tests

- [x] Create `client/e2e/` with one spec per journey; use fixtures for the three roles
- [x] Assert both the visible result and a server-side effect in `doctor_booking_test` (appointment row, audit row, notification row; e.g., appointment appears in My Appointments)
- [x] Run: `cd client && npx playwright test --project=chromium`
- [x] Run once headed (`npx playwright test --headed`) to confirm the flow is realistic
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\additional-testing-step3-e2e-run.md` (6 tests in 5 specs: headless 6 passed 11.9s, headed 6 passed 25.1s after the Step 6/8 re-runs; isolated `doctor_booking_test` + disposable accounts; no production access, no secrets or PII).

### Step 4 — [E2E] Make failures debuggable and gate CI

- [x] Traces/screenshots are generated on failure and stored outside the repo
- [x] Evidence/traces are reviewed and contain no tokens or patient PII
- [x] Add `npx playwright test` to CI after the app is deployed to staging
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\additional-testing-step4-debuggability-ci.md` (controlled failure produced screenshot + retry trace outside repo; trace reviewed with no token/cookie/PII matches; `.github/workflows/e2e-staging.yml` runs Playwright only after a successful staging deployment, secret names only). Limitation recorded: no staging deployment exists yet and the two `@mail` journeys need a staging mail-capture hook before full-suite CI sign-off.

### Step 5 — [Accessibility] Set the target and tools

- [x] Target: WCAG 2.1 AA on public pages and the four role dashboards
- [x] Tools: `@axe-core/playwright` + `axe-core`, Chrome Lighthouse, keyboard-only navigation, screen reader (NVDA or VoiceOver)
- [x] From `client/`: `npm install -D @axe-core/playwright axe-core`
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\additional-testing-step5-a11y-target-tools.md` (WCAG 2.1 AA scope mapped from `App.tsx`; axe 4.14.1 installed; Lighthouse via transient `npx` to avoid regressing the dependency audit; screen-reader smoke test flagged as manual for Step 7).

### Step 6 — [Accessibility] Automated scan

- [x] Add an axe spec for each key page: login, register, doctor list, booking, patient/staff/doctor/admin dashboards, plus admin schedule requests, admin doctor approval, and staff appointment history
- [x] Scan with `withTags(['wcag2a', 'wcag2aa'])`; fail on serious/critical violations
- [x] Run Lighthouse → Accessibility on the same pages; record scores
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\additional-testing-step6-automated-scan.md` (11 axe scans executed with the serious/critical gate; baseline 11 failures on the same `color-contrast` defect, re-run after Step 8 = 12 passed / 0 serious or critical. Lighthouse 95–96 before → 100 on all 11 pages after. Logs: `additional-testing-step6-axe-before.log` → `additional-testing-step6-axe.log`, `additional-testing-step6-lighthouse-scores-before.log` → `additional-testing-step6-lighthouse-scores.log`. Artefacts scrubbed; no credentials retained.)

```js
import AxeBuilder from '@axe-core/playwright';

test('login page has no serious a11y violations', async ({ page }) => {
  await page.goto('/login');
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  expect(results.violations).toEqual([]);
});
```

### Step 7 — [Accessibility] Manual checks automation misses

- [x] Tab through each page: logical order, visible focus, no keyboard traps
- [x] All form fields have labels; errors are announced and associated with their input
- [x] Buttons and links have meaningful text; images have alt text where needed
- [x] Color contrast passes; page works at 200% zoom
- [x] Screen-reader smoke test on login and booking flows
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\additional-testing-step7-manual-checks.md` (5 targeted tests pass on all 11 key pages: 5 passed 26.2s after the contrast fix — keyboard, labels/errors, names/alt, 200% zoom and contrast all pass) and `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\additional-testing-step7-screen-reader.md` (operator-reported screen-reader smoke PASS on login and booking.)

### Step 8 — [Accessibility] Fix and re-run

- [x] Fix every serious/critical axe violation and every manual blocker
- [x] Re-run Step 6 and Step 7; record before/after scores
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\additional-testing-step8-fix-rerun.md` (changed `text-slate-500` → `text-slate-600` in the footer and four dashboard layouts; axe 11 failed → 12 passed / 0 violations; Lighthouse 95–96 → 100 on all 11 pages; Step 7 5 passed; Step 3 E2E headless/headed 6 passed each. The screen-reader smoke gate was subsequently closed; see `additional-testing-step7-screen-reader.md`.)

### Step 9 — [DR] Confirm the backup exists

- [x] Neon `production` branch has automated, encrypted backups with a documented retention period (qualified: automatic PITR history with 6h retention; no scheduled snapshots on the Free plan)
- [x] Record the latest successful backup timestamp (this is the RPO reference) (qualified: PITR restore point `2026-11-30T08:30:00Z` requested; Neon reported LSN `0/203B668`; no discrete snapshot backup exists)
- [x] Confirm no backup or dump is committed to the repo
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\additional-testing-step9-backup-confirmation.md` (read-only Neon inspection on 2026-11-30: project `small-truth-55233303`, Free plan, `production` branch `br-dry-mountain-bii8gkw1`, `history_retention_seconds=21600` = 6h; AES-256 at rest documented; `list_snapshots=[]`, `get_snapshot_schedule=[]`, no backup operations. Git-tracked-file check found no dumps/backups — only Prisma migrations. The RPO reference is the PITR restore point recorded in Step 10.)

### Step 10 — [DR] Restore into a scratch DB

- [x] Create a scratch Neon branch from `production` that is not used by any app or test run
- [x] Restore the latest backup into it (point-in-time restore; never restore over `production`)
- [x] Run `npx prisma migrate status` with `DATABASE_URL` / `DATABASE_URL_UNPOOLED` pointed at the scratch branch → clean
- [x] Compare row counts for users, doctors, appointments, payments, and audit rows against the source
- [x] Record total restore time (this is the RTO measurement)
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\additional-testing-step10-dr-restore.md` and `additional-testing-step10-migrate-status.log` (scratch `dr-scratch-pitr-20261130` / `br-noisy-grass-bib6b9r7`, not default/primary/protected; PITR point requested `2026-11-30T08:30:00Z`, reported LSN `0/203B668`; `migrate status` exit 0 with 15 up-to-date migrations; empty schema diff; row counts users 30/30, doctors 6/6, appointments 10/10, payments 10/10, audit 106/106; RTO ~117s / ~2 minutes. No finalize, reset, or production write.)

### Step 11 — [DR] Verify integrity and close the loop

- [x] Spot-check a few real rows are intact (IDs, statuses, amounts) without copying PII into evidence
- [x] Delete the scratch branch or revoke access after the drill, with explicit consent before any destructive call (deleted `2026-11-30T09:42:13Z` after user approval; production verified unchanged)
- [x] Link this evidence from `security-checks.md` Step 10
- Evidence: `C:\Users\HP\AppData\Local\Temp\opencode\testing-evidence\additional-testing-step11-integrity.md` (production vs scratch aggregates match: 30 users, 4 roles, 10 linked appointments, 4 statuses, 590000 paise, 3 payment statuses, 105 audit rows with actors, 33 actions, 6 linked doctors; identical first/last appointment timestamps. No PII copied. Scratch branch deleted with explicit consent; production `br-dry-mountain-bii8gkw1` still ready with unchanged row counts; `security-checks.md` Step 10 evidence line linked.)

### Step 12 — Sign-off

- [ ] E2E suite green on staging
- [x] Accessibility: no serious/critical violations; manual blockers fixed
- [x] DR: restore succeeded into a scratch Neon branch, row counts matched, RPO/RTO recorded, scratch branch removed
- [ ] Fill the table below

| Area | Reviewer | Date | Evidence / notes | Signed off |
| --- | --- | --- | --- | --- |
| Steps 1–4 (E2E) | AbiDev2003 | 2026-11-30 | ______ | [ ] |
| Steps 5–8 (Accessibility) | AbiDev2003 | 2026-11-30 | ______ | [ ] |
| Steps 9–11 (DR) | AbiDev2003 | 2026-11-30 | ______ | [ ] |

**Reminder:** an unchecked box means "not verified yet", not "probably fine".
