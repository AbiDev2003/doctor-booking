import { $Enums } from "../generated/prisma/client.js";
import { AppError } from "./appError.js";

/**
 * Pure rules for editing, disabling, or removing a slot.
 * Block time edits and disable/removal while seat-holding appointments or live holds exist.
 * Capacity edits require a reason and cannot reduce capacity below booked plus held seats.
 * Check counters and live rows inside the caller's transaction; refusals use specific AppError codes.
 */

/** The four statuses that keep a seat (§8.1: CONFIRMED, ARRIVED always; COMPLETED, NO_SHOW until the slot ends, §13.1). */
export const SEAT_HOLDING_STATUSES = [
  $Enums.AppointmentStatus.CONFIRMED,
  $Enums.AppointmentStatus.ARRIVED,
  $Enums.AppointmentStatus.COMPLETED,
  $Enums.AppointmentStatus.NO_SHOW,
] as const;

/**
 * True when `status` holds a seat on a slot that ends at `slotEndAt`, judged
 * at `now`. `CONFIRMED`/`ARRIVED` always hold; `COMPLETED`/`NO_SHOW` hold only
 * while the window has not ended (§13.1). Any other status (PENDING,
 * CANCELLED, REJECTED) never holds.
 */
export function statusHoldsSeat(
  status: $Enums.AppointmentStatus,
  slotEndAt: Date,
  now: Date,
): boolean {
  if (status === $Enums.AppointmentStatus.CONFIRMED || status === $Enums.AppointmentStatus.ARRIVED) {
    return true;
  }
  if (status === $Enums.AppointmentStatus.COMPLETED || status === $Enums.AppointmentStatus.NO_SHOW) {
    return slotEndAt.getTime() > now.getTime();
  }
  return false;
}

/** The §8.6 live-hold predicate: unreleased AND unexpired is a live hold. */
export function holdIsLive(hold: { readonly releasedAt: Date | null; readonly expiresAt: Date }, now: Date): boolean {
  return hold.releasedAt === null && hold.expiresAt.getTime() > now.getTime();
}

/**
 * §8.6's expiry formula, taken whole: `min(now + holdDuration, slot.startAt)`.
 * The cap is why "a hold never extends into a running slot" needs no separate
 * rule at release time (schema.prisma:675) — a hold on a slot starting in two
 * minutes is a two-minute hold. Day 24's hold transaction writes whatever this
 * returns; `now` is the transaction's own clock, never a client-supplied one.
 */
export function holdExpiresAt(now: Date, holdDurationMs: number, slotStartAt: Date): Date {
  return new Date(Math.min(now.getTime() + holdDurationMs, slotStartAt.getTime()));
}

/** The seat-or-hold test (loophole B3): any holding appointment or live hold? */
export function slotHoldsSeatOrLiveHold(
  appointments: readonly { readonly status: $Enums.AppointmentStatus; readonly slotEndAt: Date }[],
  holds: readonly { readonly releasedAt: Date | null; readonly expiresAt: Date }[],
  now: Date,
): boolean {
  const anySeat = appointments.some((appointment) => statusHoldsSeat(appointment.status, appointment.slotEndAt, now));
  const anyHold = holds.some((hold) => holdIsLive(hold, now));
  return anySeat || anyHold;
}

/**
 * §8.4's seat-or-hold refusal, shared by time-edit and disable (decision 3).
 * Both prohibitions say the same thing: moving or removing a slot that still
 * promises a seat silently breaks a patient's booking, so staff must create a
 * new slot / reschedule first. One message reads naturally for either verb.
 */
export function assertNoSeatOrLiveHold(
  appointments: readonly { readonly status: $Enums.AppointmentStatus; readonly slotEndAt: Date }[],
  holds: readonly { readonly releasedAt: Date | null; readonly expiresAt: Date }[],
  now: Date,
): void {
  if (slotHoldsSeatOrLiveHold(appointments, holds, now)) {
    throw new AppError(
      409,
      "SLOT_HELD",
      "This slot still holds a seat or an active payment hold — reschedule or cancel the booking before changing it",
    );
  }
}

/**
 * §8.4's capacity-lower guard, keyed off the stored counters. Refuses a
 * `maxPatients` drop that would fall below `bookedCount + heldCount`, with the
 * plan's exact wording. Capacity-only edits are otherwise always allowed.
 */
export function assertCapacityNotBelowCounters(
  newMaxPatients: number,
  bookedCount: number,
  heldCount: number,
): void {
  if (newMaxPatients < bookedCount + heldCount) {
    throw new AppError(
      409,
      "CAPACITY_BELOW_BOOKED",
      `${bookedCount} patients booked and ${heldCount} awaiting payment for this slot`,
    );
  }
}