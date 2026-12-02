import { Router } from "express";
import type { Request } from "express";
import { $Enums } from "../generated/prisma/client.js";
import { AppError } from "../lib/appError.js";
import { getClientIp } from "../lib/clientIp.js";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { getRequestId } from "../middleware/requestId.js";
import { revokeUserSessionsSchema, userIdParamSchema } from "../schemas/users.js";
import { revokeUserSessions } from "../services/auth/auth.service.js";
import { dispatchNotificationInBackground } from "../services/notifications/notification.service.js";
import { allSessionsRevokedEmail } from "../lib/emailTemplates.js";

/**
 * ADMIN-only endpoint to revoke another user's refresh sessions and queue a security notice.
 * This does not deactivate the account; existing access tokens remain valid until expiry.
 * Resolve `req.user` explicitly so middleware-order errors fail visibly.
 */
export const usersRouter = Router();

usersRouter.use(requireAuth);

function authenticatedUser(req: Request): NonNullable<Request["user"]> {
  if (!req.user) {
    throw new AppError(401, "AUTH_REQUIRED", "Authentication required");
  }
  return req.user;
}

const adminOnly = requireRole($Enums.UserRole.ADMIN);

usersRouter.post("/:id/revoke-sessions", adminOnly, async (req, res, next) => {
  try {
    const { id } = userIdParamSchema.parse(req.params);
    const { reason } = revokeUserSessionsSchema.parse(req.body ?? {});
    const actor = authenticatedUser(req);

    const result = await revokeUserSessions({
      actor: { id: actor.id, role: actor.role, name: actor.name },
      userId: id,
      reason: reason ?? null,
      ip: getClientIp(req),
      requestId: getRequestId(res),
    });

    if (result.notificationId !== null) {
      dispatchNotificationInBackground(
        result.notificationId,
        allSessionsRevokedEmail({ fullName: result.fullName }),
      );
    }

    res.status(200).json({
      message:
        result.revokedCount > 0
          ? "All sessions revoked."
          : "No active sessions to revoke.",
      revokedCount: result.revokedCount,
    });
  } catch (err) {
    next(err);
  }
});
