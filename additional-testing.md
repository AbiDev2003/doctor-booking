# Additional Testing (E2E, Accessibility, DR)

**Status: pending review.** Every box is unchecked until a result is recorded next to it.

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

- [ ] List the flows worth driving through the browser: login, register/verify, patient booking, staff desk arrival/payment, password reset
- [ ] Include the approval flows added in `feedc6f`: admin credential approval, admin schedule-change approval, staff appointment history, unclosed-booking reminder path
- [ ] For each flow write the expected end state (UI message + DB row changed — appointment, audit row, notification)
- [ ] Keep the first pass to ~5 flows; add more later
- Evidence: ______

### Step 2 — [E2E] Install and configure Playwright

- [ ] From `client/`: `npm install -D @playwright/test` and `npx playwright install chromium`
- [ ] Verify: `npx playwright --version`
- [ ] Create `client/playwright.config.ts` with `baseURL` from `E2E_BASE_URL` (default `http://localhost:5173`), `E2E_API_URL` for the API under test, and `trace: 'on-first-retry'`
- [ ] Test credentials come from env (`E2E_PATIENT_EMAIL`, `E2E_PATIENT_PASSWORD`, `E2E_STAFF_EMAIL`, `E2E_STAFF_PASSWORD`, `E2E_DOCTOR_EMAIL`, `E2E_DOCTOR_PASSWORD`, `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD`); nothing hardcoded
- Evidence: ______

### Step 3 — [E2E] Write and run tests

- [ ] Create `client/e2e/` with one spec per journey; use fixtures for the three roles
- [ ] Assert both the visible result and a server-side effect in `doctor_booking_test` (appointment row, audit row, notification row; e.g., appointment appears in My Appointments)
- [ ] Run: `cd client && npx playwright test --project=chromium`
- [ ] Run once headed (`npx playwright test --headed`) to confirm the flow is realistic
- Evidence: ______

### Step 4 — [E2E] Make failures debuggable and gate CI

- [ ] Traces/screenshots are generated on failure and stored outside the repo
- [ ] Evidence/traces are reviewed and contain no tokens or patient PII
- [ ] Add `npx playwright test` to CI after the app is deployed to staging
- Evidence: ______

### Step 5 — [Accessibility] Set the target and tools

- [ ] Target: WCAG 2.1 AA on public pages and the four role dashboards
- [ ] Tools: `@axe-core/playwright` + `axe-core`, Chrome Lighthouse, keyboard-only navigation, screen reader (NVDA or VoiceOver)
- [ ] From `client/`: `npm install -D @axe-core/playwright axe-core`
- Evidence: ______

### Step 6 — [Accessibility] Automated scan

- [ ] Add an axe spec for each key page: login, register, doctor list, booking, patient/staff/doctor/admin dashboards, plus admin schedule requests, admin doctor approval, and staff appointment history
- [ ] Scan with `withTags(['wcag2a', 'wcag2aa'])`; fail on serious/critical violations
- [ ] Run Lighthouse → Accessibility on the same pages; record scores
- Evidence: ______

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

- [ ] Tab through each page: logical order, visible focus, no keyboard traps
- [ ] All form fields have labels; errors are announced and associated with their input
- [ ] Buttons and links have meaningful text; images have alt text where needed
- [ ] Color contrast passes; page works at 200% zoom
- [ ] Screen-reader smoke test on login and booking flows
- Evidence: ______

### Step 8 — [Accessibility] Fix and re-run

- [ ] Fix every serious/critical axe violation and every manual blocker
- [ ] Re-run Step 6 and Step 7; record before/after scores
- Evidence: ______

### Step 9 — [DR] Confirm the backup exists

- [ ] Neon `production` branch has automated, encrypted backups with a documented retention period
- [ ] Record the latest successful backup timestamp (this is the RPO reference)
- [ ] Confirm no backup or dump is committed to the repo
- Evidence: ______

### Step 10 — [DR] Restore into a scratch DB

- [ ] Create a scratch Neon branch from `production` that is not used by any app or test run
- [ ] Restore the latest backup into it (Neon branch restore / point-in-time restore; never restore over `production`)
- [ ] Run `npx prisma migrate status` with `DATABASE_URL` / `DATABASE_URL_UNPOOLED` pointed at the scratch branch → clean
- [ ] Compare row counts for users, doctors, appointments, payments, and audit rows against the source
- [ ] Record total restore time (this is the RTO measurement)
- Evidence: ______

### Step 11 — [DR] Verify integrity and close the loop

- [ ] Spot-check a few real rows are intact (IDs, statuses, amounts) without copying PII into evidence
- [ ] Delete the scratch branch or revoke access after the drill, with explicit consent before any destructive call
- [ ] Link this evidence from `security-checks.md` Step 10
- Evidence: ______

### Step 12 — Sign-off

- [ ] E2E suite green on staging
- [ ] Accessibility: no serious/critical violations; manual blockers fixed
- [ ] DR: restore succeeded into a scratch Neon branch, row counts matched, RPO/RTO recorded, scratch branch removed
- [ ] Fill the table below

| Area | Reviewer | Date | Evidence / notes | Signed off |
| --- | --- | --- | --- | --- |
| Steps 1–4 (E2E) | ______ | ______ | ______ | [ ] |
| Steps 5–8 (Accessibility) | ______ | ______ | ______ | [ ] |
| Steps 9–11 (DR) | ______ | ______ | ______ | [ ] |

**Reminder:** an unchecked box means "not verified yet", not "probably fine".
