import type { Request } from "express";
import { $Enums } from "../generated/prisma/client.js";
import { AppError } from "./appError.js";

/**
 * Allows the resource owner or an explicitly permitted role to proceed.
 * Returns 401 without an authenticated user and 403 when the user lacks access.
 */
export function requireSelfOrRole(
  req: Request,
  ownerId: string,
  ...allowedRoles: readonly $Enums.UserRole[]
): void {
  const user = req.user;

  // Keep unauthenticated requests distinct from authorization failures.
  if (!user) {
    throw new AppError(401, "AUTH_REQUIRED", "Authentication required");
  }

  if (user.id === ownerId || allowedRoles.includes(user.role)) {
    return;
  }

  throw new AppError(403, "FORBIDDEN", "You do not have access to this resource");
}
