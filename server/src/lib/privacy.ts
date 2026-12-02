/**
 * Masks phone numbers on the server before returning them to non-owners.
 * Show only the last four digits; full contact access belongs in a separate audited action.
 */
export function maskContact(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 4) {
    // Hide malformed numbers completely rather than risk exposing them.
    return "••••";
  }
  return `••••${digits.slice(-4)}`;
}