# City Care Clinic

Clinic appointment booking system. React + TypeScript client, Express + TypeScript server, PostgreSQL + Prisma.

City Care Clinic is a full-stack appointment booking platform for a multi-doctor clinic. Patients can browse doctors and specializations, see live availability, reserve a slot, and pay online with Razorpay or at the reception desk. Appointments can be rescheduled or cancelled under explicit rules, with email confirmations and reminders around every visit.

Each role gets a focused workspace: patients manage their bookings and profile, the front desk handles check-ins and pay-at-clinic collections, doctors see their upcoming queue and schedule, and admins manage doctors, schedules, clinic settings, payments and the audit trail. Role-based access, rotating sessions, transactional booking rules and a durable history keep that workflow consistent even when several staff members act at the same time.

**Live demo**

- Client (web app): [city-care-clinic-pearl.vercel.app](https://city-care-clinic-pearl.vercel.app)
- Server (API): [city-care-clinic-api.onrender.com](https://city-care-clinic-api.onrender.com)

## Tech stack

**Client**

[![React 19](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vite.dev/)
[![Tailwind CSS 4](https://img.shields.io/badge/Tailwind-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![TanStack Query](https://img.shields.io/badge/TanStack-Query-FF4154?style=for-the-badge&logo=tanstack&logoColor=white)](https://tanstack.com/query)
[![React Router 7](https://img.shields.io/badge/React_Router-7-CA4245?style=for-the-badge&logo=reactrouter&logoColor=white)](https://reactrouter.com/)
[![Radix UI](https://img.shields.io/badge/Radix_UI-111827?style=for-the-badge&logo=radixui&logoColor=white)](https://www.radix-ui.com/)
[![React Hook Form](https://img.shields.io/badge/React_Hook_Form-EC5990?style=for-the-badge&logo=reacthookform&logoColor=white)](https://react-hook-form.com/)
[![Zod](https://img.shields.io/badge/Zod-3E67B1?style=for-the-badge&logo=zod&logoColor=white)](https://zod.dev/)

**Server and data**

[![Node.js](https://img.shields.io/badge/Node.js-5FA04E?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Express 5](https://img.shields.io/badge/Express-5-000000?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com/)
[![Prisma 7](https://img.shields.io/badge/Prisma-7-2D3748?style=for-the-badge&logo=prisma&logoColor=white)](https://www.prisma.io/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Razorpay](https://img.shields.io/badge/Razorpay-072554?style=for-the-badge&logo=razorpay&logoColor=white)](https://razorpay.com/)
[![Resend](https://img.shields.io/badge/Resend-000000?style=for-the-badge&logo=resend&logoColor=white)](https://resend.com/)

**Tooling**

[![ESLint](https://img.shields.io/badge/ESLint-4B32C3?style=for-the-badge&logo=eslint&logoColor=white)](https://eslint.org/)

**Testing & security**

[![Vitest](https://img.shields.io/badge/Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white)](https://vitest.dev/)
[![Playwright](https://img.shields.io/badge/Playwright-2EAD33?style=for-the-badge&logo=playwright&logoColor=white)](https://playwright.dev/)
[![k6](https://img.shields.io/badge/k6-7D64FF?style=for-the-badge&logo=k6&logoColor=white)](https://grafana.com/oss/k6/)
[![OWASP](https://img.shields.io/badge/OWASP-000000?style=for-the-badge&logo=owasp&logoColor=white)](https://owasp.org/)

TypeScript and Zod are shared by both apps, so form shapes and API contracts stay in sync from the browser to the database boundary.

## Screenshots

| Public landing page | Doctor profile and slot booking |
| --- | --- |
| ![City Care Clinic landing page](docs/screenshots/homepage.png) | ![Doctor profile with available slots](docs/screenshots/doctor-profile.png) |

| Patient appointments | Front-desk workspace |
| --- | --- |
| ![Patient appointments dashboard](docs/screenshots/patient-appointments.png) | ![Staff desk with check-ins and collections](docs/screenshots/staff-dashboard.png) |

## Project structure

```text
doctor-booking/
├── client/                       # Vite + React single-page app
│   ├── public/
│   ├── e2e/                      # Playwright browser journeys
│   └── src/
│       ├── components/           # Shared UI, auth, payment and staff widgets
│       │   ├── auth/
│       │   ├── payments/
│       │   ├── staff/
│       │   └── ui/               # Reusable primitives (button, card, dialog, ...)
│       ├── hooks/                # Session and other client-side hooks
│       ├── layouts/              # Public, Patient, Staff, Doctor and Admin shells
│       ├── lib/                  # API client, money/date and formatting helpers
│       └── pages/                # Route screens, grouped by role
│           ├── admin/
│           ├── doctor/
│           ├── patient/
│           └── staff/
├── server/                       # Express REST API
│   ├── prisma/
│   │   ├── migrations/           # Versioned schema history
│   │   └── seed.ts               # Clinic defaults and initial accounts
│   ├── scripts/                  # Bootstrap, seeds, dev helpers, DB assertions
│   ├── src/
│   │   ├── jobs/                 # Reminders, attendance follow-ups, auto-cancel, hold expiry, slot generation
│   │   ├── lib/                  # Cross-cutting helpers (auth, fees, guards, mailer, ...)
│   │   ├── middleware/           # Auth, RBAC, rate limit, request id, errors
│   │   ├── routes/               # HTTP layer: parse, authorize, shape responses
│   │   ├── schemas/              # Zod request/response contracts per route group
│   │   ├── services/             # Business rules and transactions, by domain
│   │   └── types/                # Shared TypeScript types
│   └── tests/                    # Unit and integration suites
└── README.md
```

Why this layout:

- **Two deployable apps, one repo.** `client/` and `server/` each own a `package.json`, so the SPA can ship to static hosting while the API is deployed separately. The root only proxies the shared dev, lint and typecheck commands.
- **Client: pages → layouts → components.** Pages own route-level data and actions, layouts own role navigation and chrome, and `components/ui` holds small reusable primitives. Role folders keep patient, staff, doctor and admin screens from bleeding into one another.
- **Server: thin routes, domain services.** Routes parse input with Zod, enforce auth/RBAC and shape responses; services own transactions, state transitions, booking guards and payment/refund policies. HTTP concerns stay out of the rules, which both routes and background jobs can reuse.
- **Schemas next to routes.** One Zod file per route group keeps validation, and the types derived from it, beside the endpoint that uses them.
- **Jobs are first-class.** Reminders, auto-cancel and hold expiry live in `src/jobs/` instead of being hidden in routes, and call the same services the API does.
- **Database changes are versioned.** Schema history lives in `prisma/migrations`, seed data is reproducible, `db:assert` checks hand-written constraints, and one-off tooling stays in `scripts/` rather than runtime code.

## Run locally

Two terminals from the repo root:

```bash
npm run dev:server   # http://localhost:3000
npm run dev:client   # http://localhost:5173
```

Check the server is alive: `http://localhost:3000/api/v1/health`

## Setup

`npm install` in `client/` and `server/`.

Copy `server/.env.example` to `server/.env` and fill it in. The server validates its
environment with Zod at startup and exits with a list of every problem it found, so a
missing or malformed variable fails immediately instead of surfacing later as a null
dereference. `server/.env` is gitignored; only `.env.example` is committed.

## Database

The `postgresql://doctor_booking:...` URL in `server/.env` points at a role and
database that do not exist on a fresh machine. Create them once with:

```bash
npm run db:bootstrap
```

This reads the password out of the `DATABASE_URL` you already set, so the secret is
never written into a script and never lands in your shell history. It connects as the
`postgres` superuser and prompts for *that* password, which is a different secret the
script never touches. The underlying SQL lives in `server/prisma/bootstrap.local.sql`,
which is gitignored and psql-only.

It is idempotent — re-running is safe, and it doubles as the repair step if you ever
drop the database.

To look at the data, `npm run db:studio` opens Prisma Studio in a browser. It works from
the repo root and from `server/`. To apply schema changes to the database,
`npm run db:migrate`.

From `server/`, `npm run db:seed` loads the clinic defaults and initial accounts described
in `server/prisma/seed.ts`. `npm run db:reset` is destructive: it re-runs every migration
and re-seeds. `npm run db:assert` checks the hand-written DB constraints and enum
discipline against the current database.

The schema is managed through Prisma migrations.

## Appointment lifecycle

An appointment is born `CONFIRMED` and moves through a small, explicit state
machine. Every interactive change goes through `appointmentTransition.service.ts`,
which checks the transition matrix, actor role, the clock, the cancellation cutoff
and any open receivable before writing history and audit rows.

```mermaid
stateDiagram-v2
    [*] --> CONFIRMED : book (pay at clinic or verified online payment)

    CONFIRMED --> ARRIVED : staff check-in (from slot start)
    CONFIRMED --> CANCELLED : patient before cutoff / staff
    CONFIRMED --> REJECTED : staff (reason required)
    CONFIRMED --> NO_SHOW : staff (after slot end)

    ARRIVED --> COMPLETED : staff closes visit
    ARRIVED --> CANCELLED : staff (reason required)

    COMPLETED --> [*]
    NO_SHOW --> [*]
    CANCELLED --> [*]
    REJECTED --> [*]
```

- `ARRIVED` opens at the slot's start; `NO_SHOW` is allowed only after its end.
- Patients may cancel only before the cutoff. The cutoff is waived for a
  clinic-caused appointment; staff are not bound by it.
- A visit cannot be closed while a pay-at-clinic payment is still `PENDING`.
- Rescheduling is not a status change: the appointment stays `CONFIRMED` and moves
  to the new slot.
- The doctor-unavailability sweep is the one system-only path into `CANCELLED`;
  it bypasses the interactive matrix and records `actorName = "system"`.

## Doctor unavailability cascade

Marking a doctor unavailable does not delete slots. It writes one
`DoctorUnavailability` row; the availability read model hides overlapping slots,
and existing `CONFIRMED` appointments in that window are flagged for a
clinic-caused cancellation.

```mermaid
flowchart TD
    MARK["Doctor marked unavailable"] --> TX["Single transaction"]
    TX --> ROW["Insert DoctorUnavailability row"]
    ROW --> HIDE["Overlapping slots disappear<br/>from availability reads"]
    ROW --> IMPACT{"CONFIRMED appointments<br/>overlap the window?"}
    IMPACT -->|"no"| COMMIT["Commit"]
    IMPACT -->|"yes"| FLAG["Flag appointment as clinic-caused<br/>store doctorUnavailabilityId"]
    FLAG --> NOTIFY["Queue DOCTOR_UNAVAILABLE notification"]
    NOTIFY --> COMMIT
    COMMIT --> SWEEP["After the slot ends:<br/>auto-cancel sweep"]
    SWEEP --> STILL{"Still CONFIRMED?"}
    STILL -->|"no"| LEAVE["Leave arrived / completed /<br/>already-cancelled rows alone"]
    STILL -->|"yes"| CANCEL["Cancel as system<br/>reason: doctor unavailable"]
    CANCEL --> NOTICE["Queue auto-cancel notification"]
    NOTICE --> MONEY{"Payment state"}
    MONEY -->|"unpaid"| VOID["Void receivable"]
    MONEY -->|"paid"| REFUND["Queue clinic-caused refund"]
    VOID --> FINISH["Free the seat<br/>history + audit"]
    REFUND --> FINISH
```

- The cascade flags appointments; it does not cancel them immediately. The
  auto-cancel runs once the slot has ended, and only for rows still `CONFIRMED`.
- `doctorUnavailabilityId` is the durable "clinic caused this" marker. It waives
  the patient cancellation cutoff and selects the `CLINIC_CAUSED` refund policy.
  When disruptions overlap, the first marker wins.
- A window that any appointment references cannot be deleted; removing an unused
  window simply reopens its slots.
- The scheduler runs the auto-cancel sweep every 60 seconds, after the slot ends.

## Auth and sessions

Access is a short-lived JWT (15 minutes by default) held in memory. Renewal uses an
opaque refresh token in an `httpOnly` cookie, stored server-side only as a SHA-256
hash for seven days. Refresh tokens rotate on every use; the old token is revoked
in the same transaction.

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant A as API
    participant D as PostgreSQL

    Note over B,A: Register
    B->>A: POST /auth/register
    A->>D: user (email unverified) + verification token
    A-->>B: 201 generic success
    B->>A: GET /auth/verify-email?token=…
    A->>D: consume token, set emailVerifiedAt
    A-->>B: verified

    Note over B,A: Invited staff / doctor
    B->>A: POST /auth/claim-account
    A->>D: set password, consume claim token
    A-->>B: claimed — sign in next

    Note over B,A: Sign in
    B->>A: POST /auth/login
    A->>D: check attempt limit + password
    A->>D: store hashed refresh token
    A-->>B: access JWT (15m) + refresh cookie (7d)

    Note over B,A: Authenticated request
    B->>A: Authorization: Bearer access
    A->>D: re-read role, deactivation and doctor status
    A-->>B: response

    opt access token expired
        B->>A: POST /auth/refresh (cookie)
        A->>D: revoke old refresh, create new
        A-->>B: new access + rotated cookie
        B->>A: replay the original request
    end

    Note over B,A: Sign out
    B->>A: POST /auth/logout
    A->>D: revoke refresh token
    A-->>B: clear cookie

    Note over B,A: Recovery and revocation
    B->>A: POST /auth/forgot-password
    A-->>B: generic response
    B->>A: POST /auth/reset-password
    A->>D: consume token, set password hash, revoke all sessions
    A-->>B: reset complete — sign in again
```

- Login returns one error for an unknown email and a wrong password, and applies
  database-backed attempt limits before the password comparison.
- Email verification gates booking, not login. An unverified patient can still
  sign in and reach the verification flow.
- Password reset revokes every refresh token. Deactivation, suspension and
  archiving do the same. `requireAuth` also re-reads status and role on every
  request, so an access token already held by the client stops working
  immediately rather than at its 15-minute expiry.
- Claiming an invitation sets the first password and marks the email verified. It
  does not create a session; the user signs in normally afterward.
- Development builds log verification, invitation and reset links to the server
  log. Production uses Resend and refuses to boot without `RESEND_API_KEY`; see
  `server/.env.example` for `EMAIL_FROM`, `EMAIL_FROM_NAME` and `EMAIL_REPLY_TO`.
  A Resend sandbox sender can only deliver to the address on the Resend account,
  so real patients need a verified domain.

## Payments

The server supports both payment paths:

- **Pay online** — Razorpay hosted checkout. A short `SeatHold` reserves the seat
  before any money moves; a valid signature converts the hold into exactly one
  `CONFIRMED` appointment.
- **Pay at clinic** — booking creates a `PENDING` `Payment` receivable. The desk
  records cash/card/UPI later, or voids it if nothing is owed.
- **Refunds** — online money goes back through Razorpay; offline money is handed
  back as cash or UPI from the desk queue.

Both paths use the same `Payment` and `Refund` rows, and every money movement writes
an audit row. Online payments need `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and
`RAZORPAY_WEBHOOK_SECRET`; without them those routes answer `503` and pay-at-clinic
still works.

### At a glance

```mermaid
flowchart LR
    START([Patient picks a slot]) --> CHOICE{"Pay online or at clinic?"}

    CHOICE -->|"Pay online"| HOLD["Reserve seat<br/>create Razorpay order"]
    HOLD --> CHECKOUT["Razorpay checkout"]
    CHECKOUT --> VERIFY["Verify payment<br/>verify route or webhook"]
    VERIFY --> ONLINE_PAID["Appointment CONFIRMED<br/>Payment PAID"]

    CHOICE -->|"Pay at clinic"| BOOK["Appointment CONFIRMED<br/>PENDING receivable"]
    BOOK --> DESK["Desk collects<br/>CASH / CARD / UPI"]
    DESK --> OFFLINE_PAID["Payment PAID"]

    ONLINE_PAID --> REFUND{"Money owed back?<br/>cancel, reject, cheaper<br/>reschedule or clinic-cancel"}
    OFFLINE_PAID --> REFUND
    REFUND --> REFUND_KIND{"Where did the money come from?"}
    REFUND_KIND -->|"Online"| GATEWAY["Razorpay refund"]
    REFUND_KIND -->|"Offline"| HANDBACK["Cash / UPI hand-back<br/>at the desk"]
```

An unpaid pay-at-clinic booking is simply voided when it is cancelled — no refund is
created.

### Detailed flow

```mermaid
flowchart TD
    PATIENT(["Patient picks a slot"]) --> CHOICE{"Pay online or at clinic?"}

    subgraph CLINIC["Pay at clinic — desk"]
        BOOK["POST /appointments<br/>Appointment CONFIRMED<br/>PENDING Payment receivable"]
        COLLECT["POST /payments/offline/collect<br/>CASH / CARD / UPI<br/>collect up to outstanding fee"]
        PAID_OFFLINE["Payment PAID<br/>method, collector, paidAt<br/>notification + audit"]
        VOID["POST /payments/offline/void<br/>Payment VOIDED + audit"]
        BOOK --> COLLECT --> PAID_OFFLINE
        BOOK --> VOID
    end

    subgraph ONLINE["Pay online — Razorpay"]
        ORDER["POST /payments/orders<br/>SeatHold + PENDING Payment<br/>seat reserved before money"]
        CHECKOUT["Razorpay hosted checkout"]
        EDGE{"POST /payments/verify<br/>or order.paid webhook<br/>signature valid?"}
        CONVERT["Conversion transaction<br/>lock payment by order_id"]
        PAID_ONLINE["Appointment CONFIRMED<br/>Payment PAID + gateway id"]
        LATE["Payment PAID<br/>hold released<br/>full refund queued"]
        ORDER --> CHECKOUT --> EDGE
        CHECKOUT -->|"dismissed"| DISMISSED["No payment captured<br/>nothing booked"]
        EDGE -->|"no"| REFUSED["Refused — nothing booked"]
        EDGE -->|"yes"| CONVERT
        CONVERT -->|"live hold + valid slot<br/>held seat becomes booked"| PAID_ONLINE
        CONVERT -->|"refusal after capture"| LATE
        CONVERT -->|"replay — already PAID"| PAID_ONLINE
        ORDER -->|"gateway order fails"| ORDER_FAILED["Payment FAILED<br/>hold released"]
    end

    subgraph LIFECYCLE["After a booking exists"]
        RESCHED["POST /appointments/:id/reschedule<br/>unpaid: PENDING follows new fee<br/>paid cheaper: refund delta<br/>paid dearer: refused"]
        CANCEL["Cancel / reject"]
        AUTO["Doctor-unavailable auto-cancel"]
    end

    subgraph REFUNDS["Refunds"]
        QUEUE["Refund PENDING<br/>policy kind preserved"]
        KIND{"Payment has a<br/>gateway payment id?"}
        WORKER["Refund worker<br/>Razorpay refund"]
        FAILED["Refund FAILED<br/>no automatic retry"]
        RETRY["ADMIN POST /payments/refunds/:id/retry"]
        DESKQ["GET /payments/refunds/desk-hand-backs<br/>staff work list"]
        HAND["POST /payments/refunds/:id/hand-back<br/>CASH or UPI, exact queued amount"]
        DONE["Refund SUCCESS<br/>notification + audit"]
        QUEUE --> KIND
        KIND -->|"yes — online"| WORKER
        WORKER -->|"success"| DONE
        WORKER -->|"error"| FAILED
        FAILED --> RETRY --> WORKER
        KIND -->|"no — offline"| DESKQ --> HAND --> DONE
    end

    CHOICE -->|"Book — pay at clinic"| BOOK
    CHOICE -->|"Pay online"| ORDER

    BOOK --> CANCEL
    BOOK --> AUTO
    PAID_ONLINE -->|"cancel / reject / clinic-caused"| CANCEL
    PAID_ONLINE -->|"clinic-caused"| AUTO
    PAID_OFFLINE -->|"cancel / reject"| CANCEL
    PAID_OFFLINE -->|"clinic-caused"| AUTO

    BOOK -->|"unpaid"| RESCHED
    PAID_ONLINE -->|"paid"| RESCHED
    PAID_OFFLINE -->|"paid"| RESCHED
    RESCHED -->|"paid, cheaper move"| QUEUE

    CANCEL -->|"unpaid"| VOID
    AUTO -->|"unpaid"| VOID
    CANCEL -->|"paid"| QUEUE
    AUTO -->|"paid"| QUEUE
    LATE --> QUEUE
```

Key rules:

- A `PENDING` payment is a receivable, not income. Cancelling, rejecting or
  auto-cancelling an unpaid booking voids it; only a `PAID` payment can create a
  refund.
- The desk never calls a gateway. Collection and cancellation lock the appointment
  row, so either collection wins (later cancellation queues a hand-back) or
  cancellation wins (collection refuses).
- Offline refunds keep their policy kind (`CANCELLATION`, `RESCHEDULE_DELTA`,
  `CLINIC_CAUSED`, …). "Offline" is identified by `Payment.paymentId IS NULL`, not
  by a special refund kind.
- A hand-back pays the exact queued refund amount; there is no partial payout. An
  admin retry exists only for a `FAILED` online refund.
- Offline reschedules use the actual collected amount (minus refunds already owed),
  not the booking-time fee snapshot. A `COMPLETED`/`NO_SHOW` transition is refused
  while a receivable is still `PENDING`.

Code map: `paymentOrder.service.ts` (hold + order), `paymentConvert.service.ts`
(verify/webhook conversion), `offlinePayment.service.ts` (desk collect/void) and
`refund.service.ts` (worker, hand-backs, retry) under `server/src/services/`.

## Notifications & Jobs

- **Queue in-transaction**: `queueNotification(client, input)` writes a `PENDING` `Notification` inside the caller's transaction so intent commits with the state change.
- **Dispatch post-commit**: `dispatchNotification(notificationId, content)` reads the row and calls the mailer. `dispatchNotificationInBackground()` uses `setImmediate()` for fire-and-forget delivery (never blocks HTTP/jobs).
- **Templates**: All appointment/payment emails live in `server/src/lib/emailTemplates.ts` (`appointmentBookedEmail`, `appointmentCancelledEmail`, `appointmentRescheduledEmail`, `appointmentRejectedEmail`, `doctorUnavailableEmail`, `appointmentAutoCancelledEmail`, `paymentReceiptEmail`, `refundCompletedEmail`, `appointmentReminderEmail`).
- **Scheduler**: `server/src/jobs/scheduler.ts` runs `runStartupJobs()` before `app.listen()` (hold-expiry sweep), then `startScheduler()` sets intervals (reminders/auto-cancel/hold-expiry every 60s; attendance follow-ups and slot generation every 5min). No Redis/queue.
- **Jobs**: `sendAppointmentReminders()` dedupes by existing `APPOINTMENT_REMINDER` row and only emails `CONFIRMED` appointments with patient emails in `now + reminderLeadMinutes ± 2min`. `sendUnclosedBookingReminders()` nudges the desk every 5min. `expireStaleHolds()` releases expired holds, decrements `heldCount` safely, and best-effort voids tied `PENDING` payments. `runAutoCancel()` calls `autoCancelAfterSlotEnd()`; `runSlotGeneration()` calls `materializeSlots()`.

### Quick Overview

```mermaid
flowchart TD
  A["Domain Events\n(Booking / Cancel / Reject / Convert / Refund)"] --> B["queueNotification(tx, ...)\nINSERT Notification(PENDING)"]
  B --> C["DB Transaction Commit"]
  C --> D["dispatchNotificationInBackground(id, content)\nsetImmediate → dispatchNotification(id, content)"]
  D --> E{"Exists & status != SENT"}
  E -- "No" --> F["Skip"]
  E -- "Yes" --> G["Call Mailer"]
  G -- "Success" --> H["status = SENT\nsentAt = now"]
  G -- "Failure" --> I["status = FAILED\nerror = truncated(2000)"]

  J["server.ts"] --> K["runStartupJobs() before app.listen()\n→ expireStaleHolds()"]
  K --> L["app.listen()"]
  L --> M["startScheduler() after listen()"]
  M --> N["Intervals: 60s (reminders / auto-cancel / hold-expiry)\n5 min (attendance follow-up / slot generation)"]
  N --> O["sendAppointmentReminders(now)\n(Dedupe by APPOINTMENT_REMINDER, T+lead ± 2m)"]
  N --> P["runAutoCancel(now) → autoCancelAfterSlotEnd(now)"]
  N --> Q["expireStaleHolds(now)"]
  N --> R["runSlotGeneration() → materializeSlots()"]
  N --> S["sendUnclosedBookingReminders(now)"]
  O --> B

    classDef hold fill:transparent,stroke:#9ca3af,stroke-width:1px,color:#fff
    classDef queue fill:transparent,stroke:#9ca3af,stroke-width:1px,color:#fff
    classDef pay fill:transparent,stroke:#9ca3af,stroke-width:1px,color:#fff
    classDef book fill:transparent,stroke:#9ca3af,stroke-width:1px,color:#fff
    classDef resched fill:transparent,stroke:#9ca3af,stroke-width:1px,color:#fff
    classDef refund fill:transparent,stroke:#9ca3af,stroke-width:1px,color:#fff
    classDef auto fill:transparent,stroke:#9ca3af,stroke-width:1px,color:#fff
    classDef late fill:transparent,stroke:#9ca3af,stroke-width:1px,color:#fff
    class A,B,C,D,E,F,G,H,I,J,K,L,M,N,O,P,Q,R,S book
```

### Detailed Code Flow

```mermaid
sequenceDiagram
    participant SVC as Domain Service
    participant DB as PostgreSQL
    participant NS as notification.service
    participant BG as dispatchNotification (via setImmediate)
    participant M as Mailer
    participant JOB as jobs/scheduler

    Note over SVC,DB: Queue inside transaction
    SVC->>DB: State change
    SVC->>NS: queueNotification(tx, {type, recipient, appointmentId, slotId})
    NS->>DB: INSERT Notification(status=PENDING)
    DB-->>SVC: COMMIT

    Note over SVC,BG: Fire-and-forget dispatch
    SVC-->>NS: dispatchNotificationInBackground(id, content)
    NS->>BG: setImmediate -> dispatchNotification(id, content)
    BG->>DB: SELECT Notification(id) { recipient, status }
    alt status == SENT
        BG-->>BG: return (no-op)
    else status == PENDING or FAILED
        BG->>M: send({to, subject, html, text})
        alt success
            BG->>DB: UPDATE status=SENT, sentAt=now, error=null
        else error
            BG->>DB: UPDATE status=FAILED, error=truncated(2000)
        end
    end

    Note over JOB,DB: Jobs
    JOB->>JOB: runStartupJobs() before app.listen() -> expireStaleHolds()
    JOB->>JOB: startScheduler() after app.listen()
    JOB->>NS: sendAppointmentReminders(now)
    NS->>DB: Find CONFIRMED + patient.email not null + slot.startAt in [now+lead-2m, now+lead+2m]
    loop per due appointment
        NS->>DB: findFirst({appointmentId, type: APPOINTMENT_REMINDER})
        alt exists
            NS-->>NS: skip (dedupe)
        else none
            NS->>NS: queueNotification(prisma,...)
            NS-->>BG: dispatchNotificationInBackground(...)
        end
    end
    JOB->>JOB: runAutoCancel(now)/expireStaleHolds(now) every 60s
    JOB->>JOB: sendUnclosedBookingReminders(now) every 5min
    JOB->>JOB: runSlotGeneration() every 5min
```

## Checks

From the repo root, `npm run lint` and `npm run typecheck` cover both client and server.
From `server/`, also run:

```bash
npm run typecheck:tests
npm test
npm run db:assert
```

The database-backed suite resets its isolated database. `npm run test:integration`
requires `TEST_DATABASE_URL` to end in `_test`, rejects production mode and the app
database, and overrides both database URL variables before resetting and running
Vitest. The recorded run reset no production rows. Never point it at data you want
to keep.

## Testing & security

These are dated evidence snapshots, not fresh checks from this README update. Tests,
scans, and deployments were not rerun. Order 6 was closed administratively; this is
not a security certification or release approval.

### Test results

- **Server baseline (`feedc6f`):** 633 passed (579 unit + 54 database integration), across 74 unit suites, 14 integration files, and 35 test files; runtimes were about 3.24s and 47.43s. A later 2026-12-01 run passed 584/584 unit tests after five additions; lint and server/test typechecks passed, but integration was not rerun. The older 616-test `2567f47` snapshot is superseded. Current tree: 36 server test files and 7 client E2E specs.
- **Focused coverage:** 320 doctor role/state combinations (zero gaps), 8 refusal-code and 6 bookability checks; 6 RBAC, 5 ownership, 5 URL-redaction; 5 payment-signature and 4 raw-body HMAC; rate-limit/lockout groups of 8 and 11; 5 slot-planning checks including DST gaps/fallback, midnight rollover and invalid dates; 7 appointment-transition and 4 clock-wall checks. Focused DB-free security tests passed 32/32; reset-guard tests passed 5/5.
- **Recorded checks:** root typecheck/lint; client/server builds; server unit, integration, and test typechecks. A client build transformed 2,380 modules (CSS 74.23 kB / 12.93 kB gzip; JS 908.41 kB / 242.50 kB gzip). At `2567f47`, local/live CSS matched at 74,233 bytes.
- **Browser and accessibility:** Playwright recorded 6 tests in 5 specs against local/preview using disposable accounts and the isolated DB. Journeys covered auth, booking/staff, recovery, approvals, history, and reminders. Staging sign-off is incomplete: the current staging workflow excludes `@mail` and `@a11y` until mail capture and scans are available. Final axe rerun: 12 checks, 0 serious/critical violations; Lighthouse: 100 on 11 pages; manual accessibility: 5 checks across 11 pages for keyboard flow, labels/errors, names/alt text, contrast, and 200% zoom. Login/booking screen-reader smoke was operator-reported as passing.

### Load, database, and recovery

Load runs used an isolated Neon branch and Render staging, never production:

| Run | Recorded result |
| --- | --- |
| 1 virtual user | 35/35 checks; 0 read failures; read p95 361.6 ms |
| 20 virtual users | 6,430 requests / 8.239 RPS; p95 618.5 ms exceeded the 500 ms target; 0% read errors |
| 50 virtual users | 14,414 requests / 18.217 RPS; p95 1.2 s; 0% errors; Render CPU ~92.5%, memory ~34%, Neon connections 10/901 |
| 75 virtual users | First hard failure: 1.13% errors, p95 2.56 s, CPU saturated; higher ladder stopped |
| Autocannon, separate workload | 50 connections; avg 38.14 RPS; p50 1.604 s, p99 2.708 s, max 2.917 s; no errors |

The recorded conservative limit is **up to 14 concurrent users / about 6 RPS** on
the tested Free-plan setup; 20- and 50-user latency targets failed, and no paid-CPU
retest was done. Ten concurrent bookings for one slot produced 6 accepted / 4
rejected, with no duplicate active booking or capacity violation; created bookings
were cancelled. Write-journey p95 was 800.09 ms with no failures. `db:assert` was
21/22; the one failure was attributed to pre-existing stale derived-time data.

A Neon PITR drill restored to a scratch branch: 6-hour history window, ~117-second
RTO, 15 migrations up to date, empty schema diff, and matching row-count/integrity
aggregates; production remained unchanged. The Free plan had no scheduled snapshot.
A separate local/Neon comparison matched users 25, doctors 5, clinics 1, appointments
9, slots 264, schedules 16; mutable rows differed (audit 91/94, auth attempts
140/143, doctor history 27/29, refresh tokens 150/157), so it was not full equality.
Different snapshots counted 20 tables/8 migrations and later 15 migrations up to
date; do not combine them. A `2567f47` deployment snapshot recorded Vercel READY,
Render `{"status":"ok","db":"up"}`, public endpoints HTTP 200, and one API-triggered
deployment with no duplicate native deployment.

### Security posture and open items

- **Recorded controls:** bcrypt hashes; short-lived JWTs and hashed, rotating refresh tokens; DB-backed role/status checks, ownership gates and lockouts; parameterized SQL; transactional booking, payment and refund rules; exact-origin CORS, security headers, bounded inputs/uploads, raw-byte webhook HMAC, and no user-controlled server-side fetch path found in the source review.
- **Scans and probes:** Gitleaks covered 128 commits with 0 leaks after two verified placeholder false-positive fingerprints; dependency gate passed with the documented `GHSA-7589-6fvf-x4pw` exception. Logging probes recorded 7 sensitive-value redactions / 0 leaks; URL sanitizer 5/5. Production rejected the console mailer without a Resend key. Uploads are JPG/PNG/WebP, max 2 MB; Cloudinary stores public doctor images, not patient documents.
- **Database/deployment:** The recorded production role was least-privilege `app_rw`, TLS-required, with 30s statement and 5s lock timeouts. The old deploy workflow was removed (`1d5f5bc`); Render auto-deploys from `main`. The remaining `e2e-staging.yml` workflow runs staging tests only and does not deploy. A plan/spec audit used 3 passes over 26 candidates, found 7 high- and 6 medium-severity contradictions, and recorded a clean final pass; this was not penetration testing.
- **Open or unverified:** Low CSRF/session-disruption risk remains (split-domain refresh cookie uses `SameSite=None`; no Origin/CSRF validation found; no account-takeover impact assessed). Full OWASP/ASVS, staging DAST/smoke, A01 integration proof, and reviewer sign-off are incomplete. Neon Free lacks branch protection/IP allow-listing; MFA, provider access reviews, and remaining credential rotation are unverified. Malware scanning is an accepted gap. A STAFF-exclusion email assertion was not run without `TEST_DATABASE_URL`; reset guard passed 5/5 but production deployment status is unverified.
- **Checklist status:** Security Steps 1–9 recorded complete; Step 10 partial, Step 11 partial, Step 12 incomplete. Accessibility and recovery evidence exists, but overall sign-off remains partial. No critical/high application vulnerability was confirmed in the partial source review; that is not a full assessment.

### Monitoring and privacy

Render failure-only notifications are configured and the user confirmed the mailbox is
monitored; `/api/v1/health` returns 503 when the DB is unavailable. Actual alert
delivery and sustained-5xx alert coverage were not tested. Resend's sending domain
was verified, a sending-only key deployed, and the previous full-access key revoked;
SPF/DKIM were present, while DMARC remains `p=none` without `rua`.

Resend receives email recipients/content, Razorpay order/refund amounts and IDs,
Cloudinary public doctor images, and Neon/Render/Vercel host their respective data
and services; rendered email bodies are not stored in notification rows. Exact
account-specific provider retention was not verified; Render publishes 7/14/30-day
log retention by plan, but the active plan/settings were not confirmed. There is no
app cleanup job; account deletion anonymizes basic identity and revokes sessions
while preserving appointment, payment/refund, audit/history, and notification
records. Privacy notice, jurisdiction review, public data-request contact, retention
checks, DMARC reporting, and cleanup were deferred before real patient data or clinic
operations.

## Operations

### Backups

Use PostgreSQL's custom format so a restore can be selective:

```bash
pg_dump --format=custom --file=doctor_booking.backup "$DATABASE_URL"
pg_restore --clean --if-exists --dbname="$DATABASE_URL" doctor_booking.backup
```

Run these from `server/` with `DATABASE_URL` loaded from `.env`. Restoring over a live
database destroys current data; take a fresh dump first.

### Logging and security middleware

Pino logs one line per request with a sanitized URL; credential query parameters and
headers are redacted. A client-supplied `x-request-id` is validated and echoed in the
header and every error body, or generated when absent. The server disables
`x-powered-by`, trusts one proxy hop for rate-limit IPs, restricts CORS to `CLIENT_URL`,
caps JSON bodies at 1 MB, re-reads account status on every authenticated request, and
verifies the Razorpay webhook HMAC over raw bytes before conversion.


## Docs

- [Secret rotation runbook](docs/security/secret-rotation-runbook.md)
