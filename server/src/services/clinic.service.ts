import { $Enums } from "../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/appError.js";
import { writeAudit } from "./audit.service.js";
import { materializeSlots } from "./slots/slotGeneration.service.js";
import type { ActorContext } from "./doctors/doctor.service.js";

/**
 * Reads the single seeded Clinic settings row through one shared accessor.
 * `Clinic.timezone` is the runtime authority; `APP_TIMEZONE` only bootstraps the row.
 * A missing row is a server configuration error, not a missing clinic response.
 */
export interface ClinicSettings {
  readonly id: string;
  readonly name: string;
  readonly timezone: string;
  readonly currency: string;
  readonly defaultConsultationFee: number;
  readonly bookingHorizonDays: number;
  readonly cancelCutoffMinutes: number;
  readonly holdDurationMinutes: number;
  readonly minLeadMinutes: number;
  readonly reminderLeadMinutes: number;
  readonly maxActiveBookingsPerPatient: number;
  readonly unclosedBookingReminderMinutes: number;
}

export async function getClinicSettings(): Promise<ClinicSettings> {
  const clinic = await prisma.clinic.findFirst({
    select: {
      id: true,
      name: true,
      timezone: true,
      currency: true,
      defaultConsultationFee: true,
      bookingHorizonDays: true,
      cancelCutoffMinutes: true,
      holdDurationMinutes: true,
      minLeadMinutes: true,
      reminderLeadMinutes: true,
      maxActiveBookingsPerPatient: true,
      unclosedBookingReminderMinutes: true,
    },
  });

  if (!clinic) {
    throw new AppError(500, "CLINIC_NOT_CONFIGURED", "Clinic configuration is missing — run the database seed");
  }

  return clinic;
}

/** The §3.2/decision 9 surface: exactly the six scheduling tunables. */
export interface ClinicSettingsPatch {
  readonly bookingHorizonDays?: number | undefined;
  readonly cancelCutoffMinutes?: number | undefined;
  readonly holdDurationMinutes?: number | undefined;
  readonly minLeadMinutes?: number | undefined;
  readonly reminderLeadMinutes?: number | undefined;
  readonly maxActiveBookingsPerPatient?: number | undefined;
  readonly unclosedBookingReminderMinutes?: number | undefined;
}

/** The §20 before/after snapshot of the tunables, cast to JSON-friendly objects. */
type SchedulingTunables = Pick<
  ClinicSettings,
  | "bookingHorizonDays"
  | "cancelCutoffMinutes"
  | "holdDurationMinutes"
  | "minLeadMinutes"
  | "reminderLeadMinutes"
  | "maxActiveBookingsPerPatient"
  | "unclosedBookingReminderMinutes"
>;

function snapshotTunables(settings: SchedulingTunables): Record<string, number> {
  return {
    bookingHorizonDays: settings.bookingHorizonDays,
    cancelCutoffMinutes: settings.cancelCutoffMinutes,
    holdDurationMinutes: settings.holdDurationMinutes,
    minLeadMinutes: settings.minLeadMinutes,
    reminderLeadMinutes: settings.reminderLeadMinutes,
    maxActiveBookingsPerPatient: settings.maxActiveBookingsPerPatient,
    unclosedBookingReminderMinutes: settings.unclosedBookingReminderMinutes,
  };
}

export interface UpdateClinicSettingsInput {
  readonly actor: ActorContext;
  readonly patch: ClinicSettingsPatch;
  readonly reason?: string | null | undefined;
  readonly ip?: string | null | undefined;
  readonly requestId?: string | null | undefined;
}

/**
 * Updates approved scheduling settings for ADMIN and writes before/after audit snapshots in the same transaction.
 * If the booking horizon changes, materialize slots after commit; a shorter horizon does not delete existing slots.
 */
export async function updateClinicSettings(input: UpdateClinicSettingsInput): Promise<ClinicSettings> {
  // Recheck the ADMIN-only rule in the service in case route middleware is misconfigured.
  if (input.actor.role !== $Enums.UserRole.ADMIN) {
    throw new AppError(403, "FORBIDDEN", "Only an admin can change clinic settings");
  }

  const before = await getClinicSettings();

  const unchanged = Object.entries(input.patch).every(([key, value]) => before[key as keyof ClinicSettingsPatch] === value);
  if (unchanged) {
    // A no-op write would still manufacture an audit row claiming a change
    // that did not happen. Fail instead.
    throw new AppError(409, "NO_CHANGES", "No settings changed");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.clinic.findFirst({
      select: { id: true, bookingHorizonDays: true, cancelCutoffMinutes: true, holdDurationMinutes: true, minLeadMinutes: true, reminderLeadMinutes: true, maxActiveBookingsPerPatient: true, unclosedBookingReminderMinutes: true },
    });
    if (!row) {
      throw new AppError(500, "CLINIC_NOT_CONFIGURED", "Clinic configuration is missing — run the database seed");
    }

    const written = await tx.clinic.update({
      where: { id: row.id },
      data: {
        ...(input.patch.bookingHorizonDays !== undefined && { bookingHorizonDays: input.patch.bookingHorizonDays }),
        ...(input.patch.cancelCutoffMinutes !== undefined && { cancelCutoffMinutes: input.patch.cancelCutoffMinutes }),
        ...(input.patch.holdDurationMinutes !== undefined && { holdDurationMinutes: input.patch.holdDurationMinutes }),
        ...(input.patch.minLeadMinutes !== undefined && { minLeadMinutes: input.patch.minLeadMinutes }),
        ...(input.patch.reminderLeadMinutes !== undefined && { reminderLeadMinutes: input.patch.reminderLeadMinutes }),
        ...(input.patch.maxActiveBookingsPerPatient !== undefined && { maxActiveBookingsPerPatient: input.patch.maxActiveBookingsPerPatient }),
        ...(input.patch.unclosedBookingReminderMinutes !== undefined && { unclosedBookingReminderMinutes: input.patch.unclosedBookingReminderMinutes }),
      },
      select: {
        id: true,
        name: true,
        timezone: true,
        currency: true,
        defaultConsultationFee: true,
        bookingHorizonDays: true,
        cancelCutoffMinutes: true,
        holdDurationMinutes: true,
        minLeadMinutes: true,
        reminderLeadMinutes: true,
        maxActiveBookingsPerPatient: true,
      unclosedBookingReminderMinutes: true,
      },
    });

    await writeAudit(tx, {
      action: "CLINIC_SETTINGS_UPDATED",
      targetType: "clinic",
      targetId: written.id,
      actor: input.actor,
      before: snapshotTunables(row),
      after: snapshotTunables(written),
      reason: input.reason ?? null,
      ip: input.ip ?? null,
      requestId: input.requestId ?? null,
    });

    return written;
  });

  // Decision 10: widening the horizon must stock it — AFTER the audit commits.
  // Narrowing writes nothing (idempotent), which is the point of the re-run.
  if (input.patch.bookingHorizonDays !== undefined && input.patch.bookingHorizonDays !== before.bookingHorizonDays) {
    await materializeSlots();
  }

  return updated;
}
