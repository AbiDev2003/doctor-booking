import type { RequestHandler } from "express";
import { $Enums } from "../generated/prisma/client.js";
import { AppError } from "../lib/appError.js";

/**
 * Enforces the current database-backed role after `requireAuth`; do not trust the JWT role claim.
 * Return a generic 403 message to avoid exposing role details, with a specific `FORBIDDEN` code for clients.
 */
export function requireRole(...roles: readonly $Enums.UserRole[]): RequestHandler {
  return (req, _res, next) => {
    const role = req.user?.role;

    // Return 401 when authentication middleware did not run.
    if (role === undefined) {
      next(new AppError(401, "AUTH_REQUIRED", "Authentication required"));
      return;
    }

    if (!roles.includes(role)) {
      next(new AppError(403, "FORBIDDEN", "You do not have access to this resource"));
      return;
    }

    next();
  };
}
