# Secret rotation runbook

Owner: `AbiDev2003`. Last reviewed: 2026-11-30.

No credential value belongs in this file, the repository, tickets, or chat. All values live only in the platform secret stores or environment variables. Every rotation below is a controlled change: rotate, update every consumer, verify health, then revoke the old value.

## Rotating a secret

1. Announce the window and record the reason in the change log.
2. Generate the new value with the provider's console/CLI. Never reuse an old value.
3. Update the secret in every consumer that reads it:
   - Local development: `server/.env` / `client/.env.local` (never committed).
   - CI: the matching GitHub Actions repository secret.
   - API: the Render service environment variables for `city-care-clinic-api`.
   - Client: Vercel environment variables only when the name starts with `VITE_`.
4. Redeploy/restart the affected service once per change; do not combine unrelated rotations into one deploy.
5. Run the verification section below before revoking the old value.
6. Revoke/delete the old credential at the provider and record the completion date.

## Per-secret notes

| Secret | Rotation action | Consumers |
| --- | --- | --- |
| `JWT_SECRET` (access + refresh signing) | Generate a new random value. Plan a short overlap if refresh tokens must survive; otherwise expect all sessions to be invalidated. | Render `city-care-clinic-api`, GitHub Actions secret for any auth-bearing job, local `server/.env`. |
| Razorpay key ID / key secret | Create a new test/live key pair in Razorpay, update API env vars, verify one test checkout and webhook signature. | Render API env vars, local `server/.env`. |
| `RESEND_API_KEY` | Create a new domain-scoped API key, update the API env var, send one test notification to a controlled address. | Render API env vars, local `server/.env`. |
| Cloudinary API key / API secret / cloud name | Create a new API key, update env vars, verify one upload and one delete through the doctor profile image route. | Render API env vars, local `server/.env`. |
| Database role password / `DATABASE_URL` / `DATABASE_URL_UNPOOLED` / `MIGRATION_DATABASE_URL` | Rotate the Neon role password, update the pooled/direct app URLs and the owner migration URL, then restart the API. Confirm `npx prisma migrate status` still reads clean against the intended branch. | Render API env vars, GitHub Actions `TEST_DATABASE_URL` only for the isolated test DB, local env files. |
| `RENDER_API_KEY` | Create a replacement key with the minimum permissions needed by the deploy workflow, update the GitHub Actions secret, trigger one controlled deploy, then revoke the old key. | GitHub Actions `RENDER_API_KEY`. |
| DNS / email provider credentials | Rotate at the provider, update any deployment secret that consumes them, re-check SPF/DKIM/DMARC after propagation. | Provider console, Vercel/Render env vars where applicable. |

## Access revocation checklist

This runbook is not complete until former contributors are removed from every system:

- [ ] GitHub repository and organisation access reviewed; former contributors removed.
- [ ] Render team members and API keys reviewed; former contributors and unused keys removed.
- [ ] Vercel team members and tokens reviewed; former contributors and unused tokens removed.
- [ ] Neon project members, permissions and non-owner roles reviewed; former contributors removed.
- [ ] Razorpay, Resend, Cloudinary, DNS/email and any other provider accounts reviewed; former users removed and MFA enabled for remaining admins.

Record the date and reviewer of each revocation in the change log; do not record credential values.

## Verification after any rotation

```bash
npm run typecheck
npm run lint
npm test --prefix server
npm --prefix client run build
curl --fail --silent --show-error https://city-care-clinic-api.onrender.com/api/v1/health
```

Unexpected authentication failures, webhook signature failures, missed email, or failed image operations mean the rotation is incomplete: restore the previously valid secret path before revoking the old credential.
