import { Router } from "express";
import type { Request } from "express";
import { $Enums } from "../generated/prisma/client.js";
import { AppError } from "../lib/appError.js";
import { getClientIp } from "../lib/clientIp.js";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { getRequestId } from "../middleware/requestId.js";
import { attachPatientEmailSchema, patientSlotViewQuerySchema, visitHistoryQuerySchema } from "../schemas/staff.js";
import { userIdParamSchema } from "../schemas/users.js";
import { attachProvisionalPatientEmail } from "../services/staff/patientEmail.service.js";
import { getPatientVisitHistory, listPatientSlotView } from "../services/staff/staffDesk.service.js";

/**
 * STAFF/ADMIN patient lookup by phone and provisional-email update routes.
 * Unknown phone numbers return `found: false`; email updates do not create login access or verify the address.
 */
export const patientsRouter = Router();

patientsRouter.use(requireAuth);

const staffOnly = requireRole($Enums.UserRole.ADMIN, $Enums.UserRole.STAFF);

function authenticatedUser(req: Request): NonNullable<Request["user"]> {
  if (!req.user) {
    throw new AppError(401, "AUTH_REQUIRED", "Authentication required");
  }
  return req.user;
}

patientsRouter.get("/visit-history", staffOnly, async (req, res, next) => {
  try {
    const { phone } = visitHistoryQuerySchema.parse(req.query);
    res.json({ history: await getPatientVisitHistory(phone) });
  } catch (err) {
    next(err);
  }
});

/** GET /slot-view — the day grouped by doctor → slot → patients. */
patientsRouter.get("/slot-view", staffOnly, async (req, res, next) => {
  try {
    const query = patientSlotViewQuerySchema.parse(req.query);
    res.json(await listPatientSlotView({ date: query.date, search: query.search, limit: query.limit }));
  } catch (err) {
    next(err);
  }
});

patientsRouter.post("/:id/email", staffOnly, async (req, res, next) => {
  try {
    const { id } = userIdParamSchema.parse(req.params);
    const { email } = attachPatientEmailSchema.parse(req.body);
    const actor = authenticatedUser(req);

    const patient = await attachProvisionalPatientEmail({
      actor: { id: actor.id, role: actor.role, name: actor.name },
      patientId: id,
      email,
      ip: getClientIp(req),
      requestId: getRequestId(res),
    });

    res.status(200).json({ message: "Email attached to the patient record.", patient });
  } catch (err) {
    next(err);
  }
});
