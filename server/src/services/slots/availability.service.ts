import { prisma } from "../../lib/prisma.js";
import { addCalendarDays, localDateTimeToUtc, utcToLocalDateTime } from "../../lib/time.js";
import {
  bookingHorizon,
  isSlotBookable,
  isWithinHorizon,
  remainingSeats,
} from "../../lib/availability.js";
import type { BookabilityContext } from "../../lib/availability.js";
import { getClinicSettings } from "../clinic.service.js";
import { assertBookableDoctor } from "../public.service.js";

/**
 * Read model for bookable slots on a clinic-local date.
 * Uses the shared availability predicate and stored counters; booking rechecks live rules and capacity.
 * Dates outside the booking horizon return an empty list.
 */

export interface AvailableSlot {
  readonly slotId: string;
  /** Clinic-local `YYYY-MM-DD` — the date the caller asked about. */
  readonly slotDate: string;
  /** Clinic-local `HH:MM` wall clock (the display value). */
  readonly startTime: string;
  readonly endTime: string;
  /** Free seats per the stored counters — a UX hint, floored at zero. */
  readonly remaining: number;
}

/** `@db.Time(0)` read back as a 1970-01-01 Date → the `HH:MM` a client renders. */
function hhmm(value: Date): string {
  return value.toISOString().slice(11, 16);
}

/** `@db.Date` write value: the clinic-local calendar date as a UTC midnight. */
function dateValue(date: string): Date {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  return new Date(Date.UTC(year, month - 1, day));
}

export async function listDoctorAvailability(
  doctorId: string,
  date: string,
  now: Date = new Date(),
): Promise<AvailableSlot[]> {
  const clinic = await getClinicSettings();
  await assertBookableDoctor(doctorId);

  const today = utcToLocalDateTime(now, clinic.timezone).date;
  const horizon = bookingHorizon(today, clinic.bookingHorizonDays);

  // Locked decision 6: outside the horizon there is nothing to show — empty,
  // not an error. Short-circuit before touching the slot tables.
  if (!isWithinHorizon(date, horizon)) {
    return [];
  }

  // The instants bounding the requested clinic-local day, so the unavailability
  // read is scoped to disruptions that could touch this date at all.
  const dayStart = localDateTimeToUtc({ date, time: "00:00:00" }, clinic.timezone);
  const dayEnd = localDateTimeToUtc({ date: addCalendarDays(date, 1), time: "00:00:00" }, clinic.timezone);

  const [slots, unavailabilities] = await Promise.all([
    prisma.slot.findMany({
      where: { doctorId, slotDate: dateValue(date) },
      orderBy: { startTime: "asc" },
      select: {
        id: true,
        slotDate: true,
        startTime: true,
        endTime: true,
        startAt: true,
        endAt: true,
        isDisabled: true,
        maxPatients: true,
        bookedCount: true,
        heldCount: true,
      },
    }),
    prisma.doctorUnavailability.findMany({
      where: { doctorId, startAt: { lt: dayEnd }, endAt: { gt: dayStart } },
      select: { startAt: true, endAt: true },
    }),
  ]);

  const context: BookabilityContext = {
    now,
    minLeadMinutes: clinic.minLeadMinutes,
    horizon,
    unavailabilities,
  };

  return slots
    .filter((slot) =>
      isSlotBookable(
        {
          slotDate: slot.slotDate.toISOString().slice(0, 10),
          startAt: slot.startAt,
          endAt: slot.endAt,
          isDisabled: slot.isDisabled,
          maxPatients: slot.maxPatients,
          bookedCount: slot.bookedCount,
          heldCount: slot.heldCount,
        },
        context,
      ),
    )
    .map((slot) => ({
      slotId: slot.id,
      slotDate: date,
      startTime: hhmm(slot.startTime),
      endTime: hhmm(slot.endTime),
      remaining: remainingSeats(slot),
    }));
}
