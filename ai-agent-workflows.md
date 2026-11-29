# AI Agent Workflow — City Care Clinic Deployment

This file explains how the City Care Clinic app was deployed end to end: frontend, backend, database, automatic deploys, environment variables, and doctor profile images.

It is written from a developer/AI-agent point of view so the same flow can be explained clearly in interviews.

> No secrets or credential values are stored here. Only variable names, concepts, commands, URLs, and decisions are documented.

---

## 1. Final architecture

```text
Developer pushes to GitHub `main`
        |
        +--> Vercel detects push
        |       builds `client/`
        |       injects VITE_API_URL at build time
        |       serves https://city-care-clinic-pearl.vercel.app
        |
        +--> GitHub Actions "Deploy backend to Render"
                calls Render API with exact commit SHA
                        |
                        Render pulls `server/` from GitHub
                        npm install -> prisma generate -> build
                        prisma migrate deploy
                        starts API on /api/v1
                        |
                        Neon Postgres
                        Cloudinary for profile photos
                        Resend for email
```

### Deployed pieces

| Layer | Platform | Purpose |
|---|---|---|
| Frontend | Vercel | React/Vite client |
| Backend | Render | Express + TypeScript + Prisma API |
| Database | Neon Postgres | Production data |
| Image storage | Cloudinary | Durable doctor profile photos |
| Email | Resend | Transactional email |
| Source control | GitHub | Single source of truth |
| Backend automation | GitHub Actions | One deterministic Render deploy per push |

---

## 2. Working principles used

The agent followed these rules throughout:

1. **Work only on `main`.**
2. **GitHub is the source of truth.** No manual copy-paste deploy steps.
3. **No secrets in the repo, chat output, logs, or docs.**
4. **No seed in production.** Existing showcase data was restored, not regenerated.
5. **Verify every change.** Typecheck, build, health check, deploy history, and public endpoints.
6. **Avoid duplicate deploys.** One push = one backend deploy.
7. **Use descriptive commits** so deploy history maps to exact code changes.
8. **Do not delete existing content.** Temporary notes stay until final cleanup.

---

## 3. Step-by-step deployment flow

### Step 1 — Prepared the repository

The repo is a monorepo:

```text
client/   React + Vite frontend
server/   Express + TypeScript + Prisma backend
```

Checks done before deployment:

- Frontend and backend both had working production builds.
- Server had a health endpoint: `/api/v1/health`.
- Prisma client generation was part of the backend build.
- Migrations were kept separate from seeding.
- Frontend build was configured from the repo root so shared schema/type validation could run.

---

### Step 2 — Set up Neon Postgres

Neon project details:

- Project: `small-truth-55233303`
- Organization: `org-icy-fog-56283997`
- Branch: `production`
- Role/service: `postgres`

Two connection strings were used:

| Variable | Used for |
|---|---|
| `DATABASE_URL` | Pooled runtime connection for the app |
| `DATABASE_URL_UNPOOLED` | Direct connection for Prisma migrations |

Why two URLs?

- Normal request traffic should use the pooler.
- Migrations need a direct connection for DDL/advisory locks.
- Mixing the two can cause confusing deployment failures.

The production DB received the existing showcase data:

- users: `25`
- doctors: `5`
- clinics: `1`
- appointments: `9`
- doctor profiles: `5`
- applied migrations: `8`

No production seed was executed.

---

### Step 3 — Deployed the backend to Render

Render service:

```text
city-care-clinic-api
https://city-care-clinic-api.onrender.com
```

Build command:

```bash
npm install --include=dev && npx prisma generate && npm run build
```

Pre-deploy command:

```bash
npx prisma migrate deploy
```

Start command:

```bash
npm start
```

Health check:

```text
/api/v1/health
```

Important server env groups:

```env
DATABASE_URL=...
DATABASE_URL_UNPOOLED=...
CLIENT_URL=https://city-care-clinic-pearl.vercel.app
NODE_ENV=production
APP_TIMEZONE=...
JWT_ACCESS_SECRET=...
JWT_REFRESH_SECRET=...
ACCESS_TOKEN_TTL=...
EMAIL_FROM=noreply@mail.citycareclinic.xyz
EMAIL_FROM_NAME=City Care Clinic
RESEND_API_KEY=...
RAZORPAY_KEY_ID=...
RAZORPAY_KEY_SECRET=...
CLINIC_OWNER_EMAIL=...
CLINIC_OWNER_NAME=...
CLOUDINARY_CLOUD_NAME=...
CLOUDINARY_API_KEY=...
CLOUDINARY_API_SECRET=...
CLOUDINARY_FOLDER=city-care-clinic/doctors
```

Verified health response:

```json
{"status":"ok","db":"up"}
```

CORS was checked against the Vercel origin.

---

### Step 4 — Deployed the frontend to Vercel

Vercel project:

```text
city-care-clinic
https://city-care-clinic-pearl.vercel.app
```

Connected repo:

```text
AbiDev2003/doctor-booking
```

Production branch:

```text
main
```

Frontend env:

```env
VITE_API_URL=https://city-care-clinic-api.onrender.com/api/v1
```

Key concept:

- `VITE_` variables are **build-time** variables.
- They are baked into the compiled frontend bundle.
- Changing `VITE_API_URL` requires a rebuild, not just a restart.

---

### Step 5 — Solved auto-deploy reliability

Vercel native GitHub auto-deploy worked correctly.

Render native GitHub auto-deploy was unreliable:

- It created one `new_commit` deploy when GitHub settings were saved.
- It did **not** create deploys for later pushes.
- An empty verification commit confirmed the problem.
- The GitHub repo hooks list was empty.

Final decision:

- Disable Render native auto-deploy.
- Use a single GitHub Actions workflow for backend deploys.

Workflow behavior:

```text
push to main
  -> GitHub Actions
  -> POST Render API /deploys
  -> commitId = github.sha
```

Result:

- One Render deploy per push.
- Trigger is always `api`.
- No duplicate `new_commit` deploy.
- Deploy history is traceable to the exact commit SHA.

---

### Step 6 — Verified doctor data and fixed profile images

Doctor profile data was compared between local Postgres and deployed Neon.

Result:

```text
differences: none
```

So the profile text data was migrated correctly.

The actual profile images were not:

- DB contained stale local paths like `/uploads/doctors/...`.
- No image files existed in the repo.
- Render and Vercel both returned `404` for those paths.
- Render’s filesystem is ephemeral, so local uploads cannot survive redeploys.

Decision:

- Use Cloudinary for durable image hosting.
- Store absolute HTTPS URLs in `profile_image_url`.
- Let the website upload flow replace the old URLs naturally.

Backend changes made:

- `server/src/config.ts` — optional Cloudinary env vars with all-or-none validation.
- `server/src/lib/uploads.ts` — Cloudinary memory storage when configured, local fallback otherwise.
- `server/src/routes/doctors.ts` — upload/delete routes store and remove Cloudinary assets.
- `server/.env.example` — documents all required Cloudinary vars and how to find them.

Cloudinary public ID pattern:

```text
CLOUDINARY_FOLDER/<doctorId>
```

This makes replacement stable: uploading a new photo overwrites the same asset instead of accumulating files.

---

### Step 7 — Synced Cloudinary env vars to Render safely

The Cloudinary values were added to local `server/.env` by the user.

To get them into Render without exposing them:

1. A temporary script was written outside the repo.
2. It read only the four Cloudinary keys from `server/.env`.
3. It used the existing Render CLI token as a Bearer token.
4. It called Render’s per-variable update endpoint.
5. It printed only key names and statuses, never values.
6. A second verification script listed key names and `set`/`empty` status only.

No secret, token, API key, or `.env` value was printed in chat, logs, Git, or repo files.

Render does not hot-reload API-updated env vars, so a fresh deploy was triggered through the normal GitHub Actions path. The deploy loaded the new environment values.

---

### Step 8 — Final verification

Final checked commit:

```text
2567f47
```

Verification results:

- GitHub Actions run succeeded.
- Render deploy status: `live`, trigger `api`.
- Vercel status: `READY`.
- Backend health: `{"status":"ok","db":"up"}`.
- Public clinic endpoint: `200`.
- Public doctors endpoint: `200`.
- Git working tree: clean.

---

## 4. Important decisions and why

### Why Vercel for frontend?

- Native GitHub integration.
- Optimized for Vite/React builds.
- Simple preview deployments.
- Stable production URL.

### Why Render for backend?

- Supports long-running Node/Express processes.
- Custom build, pre-deploy, and start commands.
- Easy environment variable management.
- Health checks and deploy history.

### Why Neon for Postgres?

- Managed Postgres with branching.
- Pooled and direct connection strings.
- Scale-to-zero is acceptable for this showcase.
- Prisma adapter works cleanly with it.

### Why pooled + unpooled DB URLs?

- Pooled: efficient runtime request handling.
- Unpooled: safe schema migrations.
- This is a common production Postgres pattern.

### Why GitHub Actions instead of Render native auto-deploy?

- Native Render webhook fired only once and then stopped.
- Actions trigger is deterministic.
- Exact `github.sha` is sent to Render.
- One deploy per push, no duplicates.

### Why Cloudinary instead of local uploads?

- Render filesystem is ephemeral.
- Local files disappear on redeploy.
- Cloudinary provides durable storage and CDN URLs.
- Absolute HTTPS URLs work directly in the frontend.

### Why `Master Admin` and `Standard Development` for the Cloudinary key?

- `Standard Development` is correct because the key is used by normal backend code, not Cloudinary’s AI/MCP tooling.
- `Master Admin` ensures both upload and delete/replace operations work without permission surprises.

---

## 5. Interview explanation

A concise answer:

> I deployed a monorepo where Vercel builds the React client and Render runs the Express/Prisma API against Neon Postgres. I used pooled Neon for runtime and the unpooled URL for Prisma migrations, which run as a Render pre-deploy step. Vercel deploys natively from GitHub, while Render’s native webhook was unreliable, so I disabled it and used a GitHub Actions workflow that calls Render’s deploy API with the exact commit SHA. That gives one deterministic backend deploy per push. Secrets stayed in platform env stores, frontend used only `VITE_API_URL`, and profile images moved to Cloudinary because ephemeral filesystem uploads don’t survive redeploys. I verified everything with health checks, public endpoints, deploy histories and CORS checks.

---

## 6. Concepts to remember

- **Build-time vs runtime env**: `VITE_` is baked into frontend build; server env is read at runtime.
- **Secrets**: never commit, never print, use platform secret stores.
- **Pooling**: pooled for app traffic, direct for migrations.
- **Migrations**: run committed migrations before app start; never seed production accidentally.
- **Ephemeral filesystem**: PaaS local disks are temporary; use object storage for uploads.
- **Absolute URLs**: Cloudinary URLs work anywhere without frontend path assumptions.
- **Idempotent automation**: one push, one deploy, same commit SHA everywhere.
- **Verification**: build success is not enough; check health, CORS, and public endpoints.
- **Traceability**: deploy IDs + commit SHAs make debugging possible.
- **Least surprise**: disable unreliable native triggers instead of leaving duplicate deploy paths.

---

## 7. Useful commands and endpoints

```bash
# Local checks
npm run typecheck --prefix server
npm run build --prefix server

# Production health
curl https://city-care-clinic-api.onrender.com/api/v1/health

# Public data endpoints
curl https://city-care-clinic-api.onrender.com/api/v1/public/clinic
curl https://city-care-clinic-api.onrender.com/api/v1/public/doctors

# Current commit
git rev-parse --short HEAD

# Deploy verification through Render CLI
render deploys list srv-dc42lu8u01pc73emqong -o json
```

---

## 8. Remaining housekeeping

These are not blockers:

1. Delete `pendingtask.md` after final confirmation.
2. Rotate the Resend API key because it appeared in earlier diagnostic output.
3. If `citycareclinic.xyz` is attached to Vercel later:
   - update Render `CLIENT_URL`;
   - update README live URLs.
4. Confirm Hostinger `.xyz` auto-renew/autopay or set a renewal reminder.
5. If reminder emails need strict scheduling, use an external cron/VPS; in-process scheduling is unreliable on sleeping hosts.
