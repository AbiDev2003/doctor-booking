import { $Enums, type Prisma } from "../generated/prisma/client.js";
import { AppError } from "./appError.js";
import { hasStarted, isWithinHorizon, overlapsUnavailability } from "./availability.js";
import type { BookabilityContext, BookabilitySlot } from "./availability.js";

/**
 * Pure booking rules evaluated against inputs fetched inside the service transaction.
 * The public listing is advisory; this guard checks non-capacity rules while an atomic update decides capacity.
 * Refusals use specific AppError codes so clients can handle them without parsing messages.
 */

/** Only CONFIRMED and ARRIVED count toward the active-booking cap and same-slot duplicate check. */
export const ACTIVE_BOOKING_STATUSES = [
  $Enums.AppointmentStatus.CONFIRMED,
  $Enums.AppointmentStatus.ARRIVED,
] as const;

/** The cap ignores active-status rows whose slots have ended; the same-slot duplicate rule still applies to past rows. */
export function capRelevantAppointmentWhere(patientId: string, now: Date): Prisma.AppointmentWhereInput {
  return {
    patientId,
    status: { in: [...ACTIVE_BOOKING_STATUSES] },
    slot: { endAt: { gt: now } },
  };
}

/**
 * §15's per-patient cap: `activeBookings + activeHolds < maxActiveBookingsPerPatient`.
 * Both numbers are read inside the caller's transaction while holding the
 * patient's row lock, so two concurrent attempts by one patient cannot both pass.
 */
export function assertPatientSeatCap(activeSeats: number, maxActiveBookingsPerPatient: number): void {
  if (activeSeats >= maxActiveBookingsPerPatient) {
    throw new AppError(
      409,
      "BOOKING_CAP_REACHED",
      `You already have ${activeSeats} active ${activeSeats === 1 ? "booking" : "bookings"} — the limit is ${maxActiveBookingsPerPatient}. Cancel one before booking another.`,
      { activeSeats, maxActiveBookingsPerPatient },
    );
  }
}

/**
 * §15's same-slot rule, the clean 409 in front of the partial unique index. The
 * index remains the guarantee; this is the answer a legitimate client can read.
 */
export function assertNoDuplicateForSlot(alreadyBooked: boolean): void {
  if (alreadyBooked) {
    throw new AppError(409, "ALREADY_BOOKED", "You already have a booking for this slot.");
  }
}

/**
 * The non-capacity §5/§8.5/§10/§11 conditions, re-checked against live rows
 * inside the booking transaction. Order is by specificity: the slot's own state
 * first, then the clock, then the horizon, then the doctor's disruptions.
 */
export function assertSlotBookableForBooking(slot: BookabilitySlot, context: BookabilityContext): void {
  if (slot.isDisabled) {
    throw new AppError(409, "SLOT_DISABLED", "This slot is not available for booking.");
  }
  if (hasStarted(slot, context.now, context.minLeadMinutes)) {
    throw new AppError(409, "SLOT_STARTED", "This slot has already started.");
  }
  if (!isWithinHorizon(slot.slotDate, context.horizon)) {
    throw new AppError(422, "BOOKING_OUTSIDE_HORIZON", "This slot is outside the clinic's booking window.");
  }
  if (overlapsUnavailability(slot, context.unavailabilities)) {
    throw new AppError(409, "DOCTOR_UNAVAILABLE", "The doctor is unavailable during this slot.");
  }
}
