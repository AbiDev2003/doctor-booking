import type { SessionUser } from "./api";

/**
 * Shared role destinations for login, navigation, and profile links.
 * These client-side paths are cosmetic; layouts and APIs enforce authorization.
 * ADMIN defaults to `/admin`; staff tools remain available at `/staff`.
 */
export const ROLE_HOMES: Record<SessionUser["role"], string> = {
  ADMIN: "/admin",
  STAFF: "/staff",
  DOCTOR: "/doctor",
  PATIENT: "/patient",
};

/** The human name of that destination, for nav links and the back link. */
export const ROLE_HOME_LABELS: Record<SessionUser["role"], string> = {
  ADMIN: "Admin dashboard",
  STAFF: "Front desk",
  DOCTOR: "Doctor dashboard",
  PATIENT: "Patient dashboard",
};
