import { $Enums } from "../generated/prisma/client.js";
import { AppError } from "./appError.js";
import { assertReasonPresent } from "./transitionGuard.js";

/**
 * Pure rescheduling rules based on the appointment, slots, actor, and fees fetched by the caller.
 * Patients may move only their own booking to another slot with the same doctor; STAFF/ADMIN may cross doctors.
 * Only CONFIRMED bookings can move. STAFF/ADMIN must provide a reason; patients may omit it.
 * Reuse the cancellation cutoff and booking guards; classify fee changes against the booking-time fee and payment status.
 */

/** §14/§13: only a CONFIRMED booking moves. ARRIVED is in progress; the rest are terminal or unreachable. */
export const RESCHEDULABLE_STATUS = $Enums.AppointmentStatus.CONFIRMED;

/** The three roles that may reach a reschedule route; DOCTOR is deliberately absent (§4, §28). */
export const RESCHEDULE_ROLES = [
  $Enums.UserRole.PATIENT,
  $Enums.UserRole.ADMIN,
  $Enums.UserRole.STAFF,
] as const;

/**
 * The coarse role gate, re-checked inside the service so a miswired route
 * cannot open rescheduling to a doctor (Day 12's double-enforcement, the
 * `rbac.ts` generic 403 contract).
 */
export function assertRescheduleActor(role: $Enums.UserRole): void {
  if (!(RESCHEDULE_ROLES as readonly $Enums.UserRole[]).includes(role)) {
    throw new AppError(403, "FORBIDDEN", "You do not have access to this resource");
  }
}

/**
 * §7 ownership: a patient may move only their OWN booking. Checked BEFORE any
 * row-dependent rule so a stranger gets 403 regardless of the appointment's
 * status — same order argument as Day 21's cancel ownership hook.
 */
export function assertRescheduleOwnership(
  actor: { readonly id: string; readonly role: $Enums.UserRole },
  appointmentPatientId: string,
): void {
  if (actor.role === $Enums.UserRole.PATIENT && actor.id !== appointmentPatientId) {
    throw new AppError(403, "FORBIDDEN", "You do not have access to this resource");
  }
}

/**
 * §14's row rule: the appointment must be CONFIRMED. The code matches the §13
 * matrix's refusal so a client has one code for "this status cannot do that",
 * and the message names what it actually is.
 */
export function assertReschedulableStatus(status: $Enums.AppointmentStatus): void {
  if (status !== RESCHEDULABLE_STATUS) {
    throw new AppError(
      409,
      "INVALID_TRANSITION",
      `Only a ${RESCHEDULABLE_STATUS} appointment can be rescheduled — this one is ${status}.`,
      { from: status, reschedulable: RESCHEDULABLE_STATUS },
    );
  }
}

/**
 * §14: a reschedule MOVES the row to a different slot — the same slot is not a
 * move. 422 rather than 409: the request is well-formed but its two slot ids
 * describe no change, which is the input's fault, not a conflict with state
 * (the same reasoning as Day 11's 422s for malformed shapes).
 */
export function assertNotSameSlot(currentSlotId: string, targetSlotId: string): void {
  if (currentSlotId === targetSlotId) {
    throw new AppError(
      422,
      "SAME_SLOT",
      "This appointment is already in that slot — pick a different time.",
    );
  }
}

/**
 * §14's locked scope: a PATIENT moves within the SAME doctor only. A
 * cross-doctor move is staff territory — at the desk it is one real-world
 * action, but for a patient the plan models it as cancel + rebook so the fee,
 * the queue position and the refund classification stay unambiguous. Its own
 * code (not the generic FORBIDDEN) so the patient-facing client can explain
 * the refusal instead of showing a dead button.
 */
export function assertRescheduleScope(
  actorRole: $Enums.UserRole,
  appointmentDoctorId: string,
  targetDoctorId: string,
): void {
  if (actorRole === $Enums.UserRole.PATIENT && appointmentDoctorId !== targetDoctorId) {
    throw new AppError(
      403,
      "CROSS_DOCTOR_RESCHEDULE",
      "You can reschedule to a different time with the same doctor only — switching doctors is handled at the clinic desk.",
      { appointmentDoctorId, targetDoctorId },
    );
  }
}

/**
 * §8.4/§20's mandatory reason on staff reschedules (§14 requires it on the
 * cross-doctor move specifically; one rule across every staff reschedule beats
 * a per-route branch). A patient's own reason stays optional — same split as
 * Day 21's cancel.
 */
export function assertRescheduleReason(
  reason: string | null | undefined,
  actorRole: $Enums.UserRole,
): void {
  if (actorRole === $Enums.UserRole.PATIENT) return;
  assertReasonPresent(reason, "reschedule an appointment");
}

/** How the §14 fee delta is settled by the service. */
export type RescheduleDeltaAction = "NONE" | "ADJUST_SNAPSHOTS" | "QUEUE_REFUND";

export interface RescheduleDeltaPlan {
  /** `nextFeeAmount − currentFeeAmount`, in paise. Negative means the patient moves to a cheaper slot/doctor. */
  readonly deltaPaise: number;
  readonly action: RescheduleDeltaAction;
  /** Positive paise to refund. 0 unless `action` is `QUEUE_REFUND`. */
  readonly refundAmountPaise: number;
}

/**
 * Classifies the fee delta against the booking-time fee snapshot and payment status.
 * Unpaid bookings update the fee snapshot and record the delta in history.
 * A paid booking with a higher fee is rejected; a lower fee queues an idempotent refund.
 */
export function classifyRescheduleDelta(
  currentFeeAmount: number,
  nextFeeAmount: number,
  hasPaidPayment: boolean,
): RescheduleDeltaPlan {
  const deltaPaise = nextFeeAmount - currentFeeAmount;

  if (deltaPaise === 0) {
    return { deltaPaise: 0, action: "NONE", refundAmountPaise: 0 };
  }

  if (hasPaidPayment) {
    if (deltaPaise > 0) {
      throw new AppError(
        409,
        "PAYMENT_REQUIRED",
        "This reschedule costs more than the current booking — settle the fee difference before the move can commit.",
        { deltaPaise },
      );
    }
    return { deltaPaise, action: "QUEUE_REFUND", refundAmountPaise: -deltaPaise };
  }

  return { deltaPaise, action: "ADJUST_SNAPSHOTS", refundAmountPaise: 0 };
}
