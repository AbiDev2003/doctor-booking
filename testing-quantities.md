# Testing & Quantity Metrics — City Care Clinic

This file collects **all numeric facts** for the project: tests, database counts, deployment checks, and verification results.

> No secrets or credential values are stored here.

---

## 1. Automated test totals

> Verified on current `main` at commit `feedc6f` with the commands below. The working tree contained only untracked documentation edits when measured.

| Metric | Value |
|---|---:|
| **Total automated tests** | **633 passed** |
| Total failed | **0** |
| Last verified commit | `feedc6f` |
| Unit tests | **579 passed** |
| Unit suites | **74** |
| Unit duration | ~**3.24s** |
| Integration tests | **54 passed** |
| Integration files | **14** |
| Integration duration | ~**47.43s** |
| Total test files | **35** |
| Root-level unit test files | **21** |
| Integration test files | **14** |

### Commands used

```bash
npm test --prefix server
npm run test:integration --prefix server
```

---

## 2. Notable unit test coverage

| Area | Quantified detail |
|---|---|
| Doctor lifecycle transition matrix | **320 role × state combinations** |
| Matrix coverage assertion | `0 allowed / 0 refused of 320` uncovered |
| Specific refusal-code checks | **8** |
| Bookable-state derived-rule checks | **6** |
| Payment signature checks | **5** |
| Webhook raw-body HMAC checks | **4** |
| Refund policy checks | Multiple, including pending/success/failed refund counting |
| RBAC gate checks | **6** |
| Ownership gate checks | **5** |
| Privacy URL-redaction checks | **5** |
| Rate-limit / lockout checks | **8 + 11** |
| Timezone / DST checks | DST gap, DST fallback, midnight rollover, invalid dates |
| Slot planning checks | **5** |
| Appointment transition matrix | **7** |
| Appointment clock-wall checks | **4** |

---

## 3. Static test inventory

| Metric | Value |
|---|---:|
| Integration `describe` blocks | **15** |
| Integration `it` calls | **54** |

### Integration files and test counts

Current `server/tests/integration/` inventory at `feedc6f` (14 files, 54 tests):

| File | Tests |
|---|---:|
| `admin-appointments.integration.test.ts` | 1 |
| `auth-registration-login.integration.test.ts` | 6 |
| `auth-sessions.integration.test.ts` | 4 |
| `authorization.integration.test.ts` | 4 |
| `booking-concurrency.integration.test.ts` | 4 |
| `db-constraints.integration.test.ts` | 6 |
| `doctor-credential-approval.integration.test.ts` | 1 |
| `doctor-schedule-approval.integration.test.ts` | 6 |
| `health.integration.test.ts` | 2 |
| `payments-business-rules.integration.test.ts` | 6 |
| `review-sweep.integration.test.ts` | 6 |
| `staff-appointments-history.integration.test.ts` | 1 |
| `transitions.integration.test.ts` | 6 |
| `unclosed-booking-reminder.integration.test.ts` | 1 |
| **Total** | **54** |

---

## 4. Validation commands

| Check | Result |
|---|---|
| `npm run typecheck` | Passed |
| `npm run build --prefix client` | Passed |
| `npm run build --prefix server` | Passed |
| Client build modules transformed | **2,380** |
| Client CSS output size | **74.23 kB** / **12.93 kB gzip** |
| Client JS output size | **908.41 kB** / **242.50 kB gzip** |

---

## 5. Database quantities

### Neon production row counts

| Table | Rows |
|---|---:|
| users | 25 |
| doctors / doctor_profiles | 5 each |
| clinics | 1 |
| appointments | 9 |
| slots | 264 |
| schedules | 16 |
| notifications | 25 |
| patient_profiles | 12 |
| payments | 9 |
| pending_invitations | 3 |
| seat_holds | 2 |
| appointment_histories | 13 |
| auth_tokens | 28 |
| doctor_unavailabilities | 0 |
| refunds | 0 |
| applied migrations | 8 |

### Local vs Neon differences

Core display tables matched exactly:

- users: **25 vs 25**
- doctors/doctor_profiles: **5 vs 5**
- clinics: **1 vs 1**
- appointments: **9 vs 9**
- slots: **264 vs 264**
- schedules: **16 vs 16**

Runtime/history tables differ due to live usage:

| Table | Local | Neon |
|---|---:|---:|
| audit_logs | 91 | 94 |
| auth_attempts | 140 | 143 |
| doctor_histories | 27 | 29 |
| refresh_tokens | 150 | 157 |

---

## 6. Deployment verification numbers

Final verified commit:

```text
2567f47
```

| Check | Value |
|---|---|
| GitHub Actions run | `45864931255` |
| Render deploy ID | `dep-dc46eg95efls73d6v7tg` |
| Render deploy trigger | `api` |
| Render deploy status | `live` |
| Backend deploy count for that push | **1** |
| Duplicate native `new_commit` deploys | **0** |
| Vercel status | `READY` |
| Backend health | `{"status":"ok","db":"up"}` |
| Public clinic endpoint | `200` |
| Public doctors endpoint | `200` |

Earlier verification commits:

| Commit | Meaning |
|---|---|
| `58cdcde` | Restored single Actions Render trigger |
| `2567f47` | Synced Cloudinary env docs and verified final deploy |

---

## 7. CSS / frontend parity numbers

| Check | Local production build | Live Vercel |
|---|---|---|
| CSS filename | `index-Cpu0nN_x.css` | `index-Cpu0nN_x.css` |
| CSS bytes | **74,233** | **74,233** |
| CSS SHA-256 | `28ecd0b4…a46d5a7` | `28ecd0b4…a46d5a7` |
| Favicon hash | `61bc9a16…12043a66` | `61bc9a16…12043a66` |

Conclusion: **0 CSS byte differences** between local production build and live deployment.

---

## 8. Image/storage limits

| Constraint | Value |
|---|---|
| Allowed profile image formats | **3** — JPG, PNG, WebP |
| Max profile image size | **2 MB** |
| Cloudinary env fields | **4** |
| Required Cloudinary fields | **3** |
| Optional Cloudinary field | **1** — `CLOUDINARY_FOLDER` |
| Default Cloudinary folder | `city-care-clinic/doctors` |
| Cloudinary public ID pattern | `CLOUDINARY_FOLDER/<doctorId>` |

---

## 9. Safety fix numbers

Integration runner issue found and fixed:

| Item | Value |
|---|---|
| First integration attempt | Blocked by Prisma AI guard before reset |
| Unsafe resolved target | Neon `neondb` |
| Safe target after fix | `doctor_booking_test` |
| Env vars forced to test DB | **2** — `DATABASE_URL`, `DATABASE_URL_UNPOOLED` |
| Tests after fix | **43 passed / 0 failed** (historical `2567f47` snapshot; current baseline: **54 passed / 0 failed**) |
| Production data reset | **0 rows** |

> The Prisma AI guard also blocked the first `2026-11-29` run. It was rerun only after explicit user consent, still against `doctor_booking_test`.

---

## 10. Resume-ready bullet numbers

- Wrote **633 automated tests**: **579 unit tests** and **54 integration tests**, all passing on `feedc6f`.
- Built an exhaustive **320-case role × state transition matrix** for doctor lifecycle rules.
- Verified **20 database tables** and **8 applied migrations** in production.
- Restored/migrated **25 users**, **5 doctors**, **1 clinic**, **9 appointments**, and **264 slots**.
- Confirmed **0 CSS byte differences** between local production build and Vercel deployment.
- Achieved **1 backend deploy per git push**, with **0 duplicate native deploys**.
