import { isIP } from "node:net";
import type { Request } from "express";

/**
 * Returns a validated client IP for auth, refresh-token, and audit records.
 * Uses `req.ip` after Express proxy handling, never the untrusted forwarded header directly.
 * Missing or invalid addresses return null and use the shared unknown-IP rate-limit bucket.
 */
export function getClientIp(req: Request): string | null {
  const raw = req.ip ?? req.socket.remoteAddress;
  if (!raw) return null;

  const candidate = raw.replace(/^\[/, "").replace(/\]$/, "").split("%")[0] ?? "";
  return isIP(candidate) > 0 ? candidate : null;
}
