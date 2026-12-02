import { $Enums } from "../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/appError.js";

/**
 * Public doctor listing uses the shared bookability rule, an explicit allow-list DTO, and server-resolved fees.
 * Never expose private fields such as email or license details to anonymous callers.
 */

interface PublicDoctorRow {
  id: string;
  fullName: string;
  doctorProfile: {
    verificationStatus: $Enums.DoctorVerificationStatus;
    suspendedAt: Date | null;
    qualification: string | null;
    licenseNumber: string | null;
    experience: string | null;
    clinicAssociation: string | null;
    specialization: string | null;
    consultationFee: number | null;
    profileImageUrl: string | null;
  } | null;
}

export interface PublicDoctor {
  readonly id: string;
  readonly fullName: string;
  readonly qualification: string | null;
  readonly experience: string | null;
  readonly clinicAssociation: string | null;
  readonly specialization: string | null;
  /** Paise, with the Clinic default applied where the doctor has no fee (§3.2). */
  readonly consultationFee: number;
  readonly profileImageUrl: string | null;
}

function toPublicDoctorDto(row: PublicDoctorRow, defaultFee: number): PublicDoctor {
  const profile = row.doctorProfile;
  if (!profile) {
    // Unreachable through every write path (inviteDoctor creates the profile in
    // the same transaction) — a data answer, not a 500, for a public caller.
    throw new AppError(404, "DOCTOR_NOT_FOUND", "Doctor not found");
  }
  return {
    id: row.id,
    fullName: row.fullName,
    qualification: profile.qualification,
    experience: profile.experience,
    clinicAssociation: profile.clinicAssociation,
    specialization: profile.specialization,
    consultationFee: profile.consultationFee ?? defaultFee,
    profileImageUrl: profile.profileImageUrl ?? null,
  };
}

/**
 * The §5 bookability rule expressed as the public list's WHERE clause. Kept
 * inline with a pointer to `isBookable` rather than a second helper so the two
 * cannot disagree: one rule, two spellings of it is exactly how a suspended
 * doctor slips back onto the site.
 */
const bookableFilter = {
  role: $Enums.UserRole.DOCTOR,
  doctorProfile: {
    verificationStatus: $Enums.DoctorVerificationStatus.VERIFIED,
    suspendedAt: null,
  },
} as const;

const doctorSelect = {
  id: true,
  fullName: true,
  doctorProfile: true,
} as const;

async function loadDefaultFee(): Promise<number> {
  const clinic = await prisma.clinic.findFirst({ select: { defaultConsultationFee: true } });
  return clinic?.defaultConsultationFee ?? 0;
}

export async function listPublicDoctors(): Promise<PublicDoctor[]> {
  const [defaultFee, users] = await Promise.all([
    loadDefaultFee(),
    prisma.user.findMany({
      where: bookableFilter,
      select: doctorSelect,
      // Public display order, not the roster's recency order.
      orderBy: { fullName: "asc" },
    }),
  ]);
  return users.map((user) => toPublicDoctorDto(user, defaultFee));
}

export async function getPublicDoctor(doctorId: string): Promise<PublicDoctor> {
  const [defaultFee, user] = await Promise.all([
    loadDefaultFee(),
    prisma.user.findUnique({
      where: { id: doctorId },
      select: doctorSelect,
    }),
  ]);

  // One generic miss: a suspended, unverified, archived or never-existed
  // doctor all answer 404, exactly as §26's "suspended hidden" requires — a
  // 403 would confirm that a hidden doctor exists.
  if (!user || !user.doctorProfile || user.doctorProfile.verificationStatus !== $Enums.DoctorVerificationStatus.VERIFIED || user.doctorProfile.suspendedAt !== null) {
    throw new AppError(404, "DOCTOR_NOT_FOUND", "Doctor not found");
  }

  return toPublicDoctorDto(user, defaultFee);
}

/**
 * A 404 unless `doctorId` names a bookable doctor — the §5 rule, spelled the
 * same `bookableFilter` way. Day 17's availability endpoint calls this so
 * "whose slots may we list?" and "who is on the public site?" can never
 * disagree: a suspended or unverified doctor answers the same generic
 * `DOCTOR_NOT_FOUND` everywhere, revealing nothing about what exists.
 */
export async function assertBookableDoctor(doctorId: string): Promise<void> {
  const user = await prisma.user.findFirst({
    where: { id: doctorId, ...bookableFilter },
    select: { id: true },
  });
  if (!user) {
    throw new AppError(404, "DOCTOR_NOT_FOUND", "Doctor not found");
  }
}

export interface PublicClinic {
  readonly name: string;
  readonly timezone: string;
  readonly currency: string;
  /**
   * §10's booking horizon, exposed so the storefront can bound its date input
   * to `[today, today + horizon]` — the client cannot learn this any other way,
   * and a request outside the window is simply empty rather than an error.
   */
  readonly bookingHorizonDays: number;
}

export interface PublicClinicStats {
  /** Verified and not suspended — the same `bookableFilter` the list uses. */
  readonly doctorCount: number;
  /** Distinct non-empty specializations among bookable doctors (§30). */
  readonly specializationCount: number;
}

export interface PublicClinicResult {
  readonly clinic: PublicClinic;
  /** §26's "truthful statistics … derived from real data". No invented metrics. */
  readonly stats: PublicClinicStats;
}

export async function getPublicClinic(): Promise<PublicClinicResult> {
  const [clinic, doctorCount, specializations] = await Promise.all([
    prisma.clinic.findFirst({ select: { name: true, timezone: true, currency: true, bookingHorizonDays: true } }),
    prisma.user.count({ where: bookableFilter }),
    prisma.doctorProfile.findMany({
      where: {
        verificationStatus: $Enums.DoctorVerificationStatus.VERIFIED,
        suspendedAt: null,
        specialization: { not: null },
      },
      select: { specialization: true },
      distinct: ["specialization"],
    }),
  ]);

  if (!clinic) {
    throw new AppError(500, "CLINIC_NOT_CONFIGURED", "Clinic settings are not configured");
  }

  return {
    clinic: {
      name: clinic.name,
      timezone: clinic.timezone,
      currency: clinic.currency,
      bookingHorizonDays: clinic.bookingHorizonDays,
    },
    stats: { doctorCount, specializationCount: specializations.length },
  };
}