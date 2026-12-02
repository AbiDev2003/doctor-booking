import { $Enums } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import type { DbClient } from "../../lib/prisma.js";
import { selectOnlyConfirmed } from "../../lib/unavailability.js";
import { writeAudit } from "../audit.service.js";
import { queueNotification } from "../notifications/notification.service.js";
import { voidPendingPaymentForAppointment } from "../payments/offlinePayment.service.js";
import { queueRefundForAppointment } from "../payments/refund.service.js";
import type { ActorContext } from "../doctors/doctor.service.js";

/**
 * Handles unavailability and suspension/archive cascades.
 * Mark overlapping CONFIRMED appointments as clinic-caused and queue notices in the same transaction as the disruption.
 * After the slot ends, auto-cancel affected appointments and open the refund path.
 * Both paths select only CONFIRMED appointments; attendance and history are never overwritten.
 */

/** Sentinel end time for open-ended suspension/archive windows. */
export const OPEN_ENDED_WINDOW_END = new Date("9999-12-31T23:59:59.999Z");

export interface CascadeInput {
  readonly doctorId: string;
  /** Half-open `[startAt, endAt)` — a disruption's own window or `now → OPEN_ENDED`. */
  readonly window: { readonly startAt: Date; readonly endAt: Date };
  /**
   * The `DoctorUnavailability.id` to stamp on unmarked rows, or null when the
   * trigger has no such row (a suspension): the patients are still notified,
   * but there is no marker to set.
   */
  readonly disruptionId: string | null;
  readonly reason: string;
  readonly actor: ActorContext;
  readonly ip?: string | null | undefined;
  readonly requestId?: string | null | undefined;
}

export interface CascadeResult {
  readonly affectedAppointmentIds: readonly string[];
}

/**
 * Flags overlapping CONFIRMED appointments and queues patient notifications.
 * Keep the first disruption marker, but notify for each new overlapping disruption.
 * Call inside the transaction that creates the disruption.
 */
export async function applyUnavailabilityCascade(
  client: DbClient,
  input: CascadeInput,
): Promise<CascadeResult> {
  const overlapping = await client.appointment.findMany({
    where: {
      doctorId: input.doctorId,
      // The window test is the same half-open overlap the read model uses, in
      // SQL: `slot.startAt < end AND slot.endAt > start`.
      slot: { startAt: { lt: input.window.endAt }, endAt: { gt: input.window.startAt } },
    },
    select: {
      id: true,
      status: true,
      slotId: true,
      doctorUnavailabilityId: true,
      patient: { select: { email: true } },
    },
  });

  const affectedAppointmentIds: string[] = [];

  // The shared [T] predicate, applied even though the query could have filtered
  // — so the rule has exactly one implementation (lib/unavailability.ts).
  for (const appointment of selectOnlyConfirmed(overlapping)) {
    if (input.disruptionId !== null && appointment.doctorUnavailabilityId === null) {
      await client.appointment.update({
        where: { id: appointment.id },
        data: { doctorUnavailabilityId: input.disruptionId },
      });
    }

    // §16: a provisional desk patient may have no email; `recipient` is NOT
    // NULL, so a patient with nowhere to send is skipped rather than stored as
    // an empty address.
    if (appointment.patient.email) {
      await queueNotification(client, {
        type: $Enums.NotificationType.DOCTOR_UNAVAILABLE,
        recipient: appointment.patient.email,
        appointmentId: appointment.id,
        slotId: appointment.slotId,
      });
    }

    affectedAppointmentIds.push(appointment.id);
  }

  return { affectedAppointmentIds };
}

export interface AutoCancelResult {
  readonly cancelledAppointmentIds: readonly string[];
}

/**
 * The §12 auto-cancel job body. Cancels every flagged appointment whose slot
 * has ended, one appointment per transaction.
 *
 * Per-appointment transactions are deliberate: a single patient's slot end and
 * their refund seam must commit together, and one bad row must not roll back
 * the rest of a batch. The status is re-read and the update is conditional
 * (`WHERE status = CONFIRMED`) so a patient who cancelled a microsecond earlier
 * wins and the job quietly does nothing for that row.
 */
export async function autoCancelAfterSlotEnd(now: Date = new Date()): Promise<AutoCancelResult> {
  const due = await prisma.appointment.findMany({
    where: {
      status: $Enums.AppointmentStatus.CONFIRMED,
      doctorUnavailabilityId: { not: null },
      slot: { endAt: { lte: now } },
    },
    select: { id: true },
  });

  const cancelledAppointmentIds: string[] = [];
  for (const { id } of due) {
    if (await autoCancelOne(id, now)) {
      cancelledAppointmentIds.push(id);
    }
  }
  return { cancelledAppointmentIds };
}

async function autoCancelOne(appointmentId: string, now: Date): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const appointment = await tx.appointment.findUnique({
      where: { id: appointmentId },
      select: {
        id: true,
        status: true,
        slotId: true,
        doctorUnavailabilityId: true,
        patient: { select: { email: true } },
      },
    });

    // Re-read and re-apply the shared predicate inside the transaction: a row
    // that moved out of CONFIRMED between the batch read and now is not ours
    // to cancel.
    if (!appointment || selectOnlyConfirmed([appointment]).length === 0) {
      return false;
    }

    const updated = await tx.appointment.updateMany({
      where: { id: appointmentId, status: $Enums.AppointmentStatus.CONFIRMED },
      data: { status: $Enums.AppointmentStatus.CANCELLED },
    });
    if (updated.count !== 1) return false;

    // The seat the booking held is freed (§8.1). Guarded by `gt: 0` so a stale
    // counter can never drive it negative — the CHECK (booked_count >= 0) is
    // not something this job may rely on Postgres to catch.
    await tx.slot.updateMany({
      where: { id: appointment.slotId, bookedCount: { gt: 0 } },
      data: { bookedCount: { decrement: 1 } },
    });

    const reason = "Doctor unavailable — cancelled automatically at slot end (§12)";

    await tx.appointmentHistory.create({
      data: {
        appointmentId,
        eventType: $Enums.AppointmentEventType.CANCELLED,
        fromStatus: $Enums.AppointmentStatus.CONFIRMED,
        toStatus: $Enums.AppointmentStatus.CANCELLED,
        actorId: null,
        actorRole: null,
        actorName: "system",
        reason,
        metadata: { doctorUnavailabilityId: appointment.doctorUnavailabilityId, autoCancelledAt: now.toISOString() },
      },
    });

    if (appointment.patient.email) {
      await queueNotification(tx, {
        type: $Enums.NotificationType.APPOINTMENT_AUTO_CANCELLED,
        recipient: appointment.patient.email,
        appointmentId,
        slotId: appointment.slotId,
      });
    }

    // The clinic cancels an unpaid booking at slot end: void the receivable.
    // A PAID booking keeps its money row and queues a hand-back below.
    await voidPendingPaymentForAppointment(tx, {
      appointmentId,
      reason,
      actor: { name: "system" },
    });

    await queueRefundForAppointment(tx, {
      appointmentId,
      kind: $Enums.RefundKind.CLINIC_CAUSED,
      reason,
      actor: { name: "system" },
    });

    await writeAudit(tx, {
      action: "APPOINTMENT_AUTO_CANCELLED",
      targetType: "appointment",
      targetId: appointmentId,
      actor: { name: "system" },
      before: { status: $Enums.AppointmentStatus.CONFIRMED },
      after: { status: $Enums.AppointmentStatus.CANCELLED },
      reason,
    });

    return true;
  });
}
