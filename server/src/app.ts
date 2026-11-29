import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { pinoHttp } from "pino-http";
import { config } from "./config.js";
import { logger, sanitizeRequestUrl } from "./lib/logger.js";
import { genRequestId, requestId } from "./middleware/requestId.js";
import { notFound } from "./middleware/notFound.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { healthRouter } from "./routes/health.js";
import { authRouter } from "./routes/auth.js";
import { accountRouter } from "./routes/account.js";
import { doctorsRouter, staffRouter } from "./routes/doctors.js";
import { usersRouter } from "./routes/users.js";
import { publicRouter } from "./routes/public.js";
import { schedulesRouter } from "./routes/schedules.js";
import { slotsRouter } from "./routes/slots.js";
import { clinicsRouter } from "./routes/clinics.js";
import { unavailabilitiesRouter } from "./routes/unavailability.js";
import { appointmentsRouter } from "./routes/appointments.js";
import { patientsRouter } from "./routes/patients.js";
import { paymentsRouter } from "./routes/payments.js";
import { auditRouter } from "./routes/audit.js";
import { adminRouter } from "./routes/admin.js";
import { ensureUploadDirs, UPLOADS_ROOT } from "./lib/uploads.js";

export function createApp() {
  const app = express();
  ensureUploadDirs();

  app.disable("x-powered-by");

  // Baseline response headers for every API response. The API returns JSON and
  // never renders HTML, so the tightest CSP is correct here; frame-ancestors is
  // delivered through CSP (with X-Frame-Options for older clients) and the
  // refresh cookie remains host-only and scoped to /api/v1/auth.
  app.use((_req, res, next) => {
    res.setHeader("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    );
    next();
  });

  // One proxy hop. `req.ip` is then the address the nearest proxy reported,
  // which is the only value Day 9's per-IP lockout may key on — Express
  // defaults to false, where `req.ip` is the proxy's own address and every
  // request shares one identity. `true` would be the opposite mistake: it
  // hands `req.ip` to the leftmost, caller-supplied X-Forwarded-For entry.
  app.set("trust proxy", 1);

  app.use(
    pinoHttp({
      logger,
      genReqId: genRequestId,
      customProps: (req) => ({ requestId: req.id }),

      serializers: {
        req: (req) => ({ method: req.method, url: sanitizeRequestUrl(req.url ?? "") }),
      },
    }),
  );
  app.use(requestId);

  app.use(cors({ origin: config.CLIENT_URL, credentials: true }));

  // §17 webhook: Razorpay signs the RAW bytes of the body, so this path is
  // parsed with express.raw BEFORE any JSON parser runs — body-parser's own
  // `_body` flag then makes the express.json() below skip it, and the route
  // verifies HMAC over exactly what arrived. Mounted on the full path (not on
  // the router) because middleware order, not router order, decides which
  // parser sees the bytes first.
  app.use("/api/v1/payments/webhook", express.raw({ type: "application/json", limit: "1mb" }));

  app.use(express.json({ limit: "1mb" }));
  // Reads the refresh cookie on /auth/refresh and /auth/logout. Setting and
  // clearing are handled by lib/cookies.ts via Express's own res.cookie.
  app.use(cookieParser());

  app.use("/api/v1/health", healthRouter);
  app.use("/api/v1/auth", authRouter);
  // §6.1 account management, same prefix: identity endpoints sharing the
  // auth router's §6.3 guard (registered on the router itself, not here) and
  // the lockout-backed password checks behind it. Mounted after the auth
  // router only because it adds routes rather than intercepting any.
  app.use("/api/v1/auth", accountRouter);
  // §5/§5.2 doctor lifecycle + §5.1 staff invitation (Day 12). Two mounts for
  // two prefixes — see routes/doctors.ts for why both live in one file.
  app.use("/api/v1/doctors", doctorsRouter);
  app.use("/api/v1/staff", staffRouter);
  // §6.3/§18 account security, Day 27: ADMIN-only session revocation. Separate
  // from `/auth` because it targets another account, not the caller's own.
  app.use("/api/v1/users", usersRouter);
  // §11 schedule templates + slot materialisation (Day 15). Authenticated
  // like the doctors router — every route is gated, none are public.
  app.use("/api/v1/schedules", schedulesRouter);
  // §8.4 dated-slot management (Day 16). ADMIN/STAFF-only surface; the
  // seat-or-hold and capacity guards live in the slot service.
  app.use("/api/v1/slots", slotsRouter);
  // §3.2 clinic scheduling tunables (Day 16). ADMIN reads/writes the settings
  // row's horizon + cutoff families; the public storefront stays separate.
  app.use("/api/v1/clinics", clinicsRouter);
  // §12 unavailability (Day 18). DOCTOR/ADMIN/STAFF; a doctor manages only
  // their own disruptions, staff/admin manage any.
  app.use("/api/v1/unavailabilities", unavailabilitiesRouter);
  // §15 booking (Day 19) + §16/§29 desk booking (Day 32). The patient surface is
  // self-booking; `/appointments/desk` is the staff-only walk-in path. The
  // last-seat guard, per-patient cap and same-slot rule live inside both
  // transactions.
  app.use("/api/v1/appointments", appointmentsRouter);
  // §16 returning-patient lookup (Day 32). ADMIN/STAFF-only, phone-keyed.
  app.use("/api/v1/patients", patientsRouter);
  // §17 online payments (Days 23–24): PATIENT order creation (hold-first) and
  // verify, plus the signature-authenticated webhook mounted above raw-body-first.
  app.use("/api/v1/payments", paymentsRouter);
  // §20 audit read surface (Day 20). ADMIN-only, read-only: the write side has
  // existed since Day 11, and this is the "reads/exports" half Day 11 deferred.
  app.use("/api/v1/audit", auditRouter);
  // §29/§31 admin dashboard reads (Day 33). ADMIN-only and read-only; the
  // mutations the dashboard drives stay on their own resource routers.
  app.use("/api/v1/admin", adminRouter);
  // §26 public storefront (Day 13). Mounted after the authenticated routers on
  // purpose: it is the one surface with no auth middleware, and listing it
  // here makes that absence a visible exception rather than an accident.
  app.use("/api/v1/public", publicRouter);

  // Local-dev profile image storage (v1). Files are written by doctor profile
  // image endpoints and served as static assets.
  app.use("/uploads", express.static(UPLOADS_ROOT));

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
