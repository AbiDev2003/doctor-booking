# Project Instructions

- No secrets in repo, chat, logs, or docs; env vars only; redact evidence.
- Before launching any command that may run longer than 2 minutes, first tell the user in one sentence what is running and the expected duration, so they know how long to wait. Applies to load/stress runs, monitors, long sleeps, builds, and similar waits.
- Work on `main`; GitHub is source of truth; one deploy per push; no seed in production.
- Verify before deploy: `npm run typecheck`, `npm run lint`, `npm test --prefix server`, client build, health check.
- Stack map: `server/` = Express/Prisma/Neon on Render; `client/` = Vite on Vercel; API prefix `/api/v1`.
- Never run load/stress or destructive DB commands against production; use isolated `doctor_booking_test`.
- `npm run build` builds the server only; build the client separately with `npm run build --prefix client`.
- `npm run test:integration --prefix server` resets its target database before running Vitest. Use only a dedicated `TEST_DATABASE_URL` ending in `_test`; the runner rejects production mode, checks that the target differs from `DATABASE_URL`, and forces both database URL variables to the test target. Do not run integration tests concurrently with E2E because they share the test database.
- Do not manually dispatch the current Render deploy workflow. `render-deploy.yml` has `workflow_dispatch` but no main-ref guard before using the production deploy credential; use the normal `main` push trigger until that guard is fixed.
- Playwright credentials and target URLs must come from environment variables/secrets. The staging workflow excludes `@mail` and `@a11y`; a green staging run is not full E2E/accessibility sign-off.
- Use `testing-and-security.md` as the evidence summary. Keep dated results distinct and never turn deferred or unverified checks into passes.
- Unchecked checklist box = not done; tick only with recorded evidence.
- Don't edit generated Prisma output or `server/uploads/`; never commit `.env*`.
