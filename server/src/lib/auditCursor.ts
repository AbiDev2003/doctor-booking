import { AppError } from "./appError.js";

/**
 * Encodes and parses the audit-log keyset cursor; database reads stay in the service.
 * The cursor includes both `createdAt` and `id` so rows written in the same millisecond aren't skipped or repeated.
 */

/** The keyset position: the `(createdAt, id)` of the last row a page returned. */
export interface AuditCursor {
  readonly createdAt: Date;
  readonly id: string;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Mints the opaque cursor from a row the service just returned. */
export function encodeAuditCursor(row: { readonly createdAt: Date; readonly id: string }): string {
  return `${row.createdAt.toISOString()}|${row.id}`;
}

/**
 * Inverse of `encodeAuditCursor`. A cursor this API did not mint is a 422, not
 * a 500: the input is client-controlled, so it is validated like any other
 * request value rather than trusted into a query.
 */
export function parseAuditCursor(raw: string): AuditCursor {
  const separator = raw.indexOf("|");
  const iso = separator === -1 ? "" : raw.slice(0, separator);
  const id = separator === -1 ? "" : raw.slice(separator + 1);
  const createdAt = new Date(iso);

  if (separator === -1 || iso === "" || Number.isNaN(createdAt.getTime()) || !UUID_PATTERN.test(id)) {
    throw new AppError(422, "INVALID_AUDIT_CURSOR", "The pagination cursor is not a cursor this API minted.");
  }
  return { createdAt, id };
}
