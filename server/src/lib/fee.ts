/**
 * Returns the doctor's consultation fee or the clinic default when it is null.
 * Zero is a valid fee; callers enforce any payment-specific minimum.
 */
export function deriveConsultationFee(
  consultationFee: number | null | undefined,
  clinicDefaultFee: number,
): number {
  return consultationFee ?? clinicDefaultFee;
}
