import { $Enums } from "../generated/prisma/client.js";
import { AppError } from "./appError.js";

/**
 * Pure rules for doctor-unavailability cascades; the service handles database updates and notifications.
 * Only CONFIRMED appointments are affected, and they must still be confirmed when cancellation runs.
 * Clinic-caused status comes from the unavailability foreign key so cancellation and refund logic share one definition.
 */

/**
 * The only status §12 cascades on. Named rather than inlined so the auto-cancel
 * job, the mark-time selection and the tests all read the same value.
 */
export const CASCADABLE_STATUS = $Enums.AppointmentStatus.CONFIRMED;

/**
 * §12 + the [T] rule: of the appointments present, only the ones still
 * CONFIRMED are cascadable. A COMPLETED/NO_SHOW/ARRIVED/CANCELLED row is left
 * exactly as it is.
 */
export function selectOnlyConfirmed<T extends { readonly status: $Enums.AppointmentStatus }>(
  appointments: readonly T[],
): T[] {
  return appointments.filter((appointment) => appointment.status === CASCADABLE_STATUS);
}

/**
 * §12's clinic-caused fact, derived and never stored: an appointment is
 * clinic-caused exactly when it carries the disruption marker. The whole point
 * of the marker column is that a second boolean could disagree with it
 * (§17 would then refund the wrong patients), so this is the single reader.
 */
export function isClinicCaused(appointment: {
  readonly doctorUnavailabilityId: string | null;
}): boolean {
  return appointment.doctorUnavailabilityId !== null;
}

/**
 * A disruption window must have positive length. The HTTP schema already
 * enforces `endTime > startTime`, but a service leaves the boundary check in
 * one place for every caller (routes and scripts alike), mirroring
 * `updateSlot`'s merged-window re-check. Past and ongoing windows ARE allowed
 * — §12 covers marking a disruption after the fact (§8.4's analogous slot
 * rules are about seats, not clocks).
 */
export function assertValidDisruptionWindow(startAt: Date, endAt: Date): void {
  if (endAt.getTime() <= startAt.getTime()) {
    throw new AppError(
      422,
      "INVALID_WINDOW",
      "The unavailability window must end after it starts",
    );
  }
}
