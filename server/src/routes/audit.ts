import { Router } from "express";
import { $Enums } from "../generated/prisma/client.js";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { listAuditQuerySchema } from "../schemas/audit.js";
import { parseAuditCursor } from "../lib/auditCursor.js";
import { listAuditEntries } from "../services/audit.service.js";

/**
 * ADMIN-only, newest-first audit-log API with cursor pagination.
 * Audit writes remain in the service layer; this router exposes reads only and has no file export.
 */
export const auditRouter = Router();

auditRouter.use(requireAuth);

const adminOnly = requireRole($Enums.UserRole.ADMIN);

auditRouter.get("/", adminOnly, async (req, res, next) => {
  try {
    const query = listAuditQuerySchema.parse(req.query);
    const page = await listAuditEntries({
      targetType: query.targetType,
      targetId: query.targetId,
      action: query.action,
      limit: query.limit,
      cursor: query.cursor === undefined ? undefined : parseAuditCursor(query.cursor),
    });
    res.status(200).json(page);
  } catch (err) {
    next(err);
  }
});
