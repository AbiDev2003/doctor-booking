# Project Instructions

- No secrets in repo, chat, logs, or docs; env vars only; redact evidence.
- Before launching any command that may run longer than 2 minutes, first tell the user in one sentence what is running and the expected duration, so they know how long to wait. Applies to load/stress runs, monitors, long sleeps, builds, and similar waits.
- Work on `main`; GitHub is source of truth; one deploy per push; no seed in production.
- Verify before deploy: `npm run typecheck`, `npm run lint`, `npm test --prefix server`, client build, health check.
- Stack map: `server/` = Express/Prisma/Neon on Render; `client/` = Vite on Vercel; API prefix `/api/v1`.
- Never run load/stress or destructive DB commands against production; use isolated `doctor_booking_test`.
- Unchecked checklist box = not done; tick only with recorded evidence.
- Don't edit generated Prisma output or `server/uploads/`; never commit `.env*`.
