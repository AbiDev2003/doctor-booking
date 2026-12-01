import { pino } from "pino";

/**
 * Query parameters whose VALUE is a credential.
 *
 * Email links carry the token in the query string (`/verify-email?token=...`),
 * so the request logger would otherwise write a live single-use credential into
 * the access log — the same leak the route-level log lines had, arriving through
 * a different door. The list is explicit rather than a regex because a redacted
 * `?page=2` helps nobody and a missed `?token=` is a security incident.
 */
const SENSITIVE_QUERY_PARAMS = new Set([
  "token",
  "otp",
  "code",
  "access_token",
  "refresh_token",
  "signature",
]);

/** Replace credential query values while keeping the rest of the URL readable. */
export function sanitizeRequestUrl(url: string): string {
  const queryStart = url.indexOf("?");
  if (queryStart === -1) return url;

  const path = url.slice(0, queryStart);
  let changed = false;

  // Rebuild the query manually rather than through URLSearchParams: the
  // redaction marker must reach logs verbatim as `[redacted]`, and encoding it
  // as `%5Bredacted%5D` would make log grep rules miss the credential marker.
  const query = url
    .slice(queryStart + 1)
    .split("&")
    .map((part) => {
      const equals = part.indexOf("=");
      const rawKey = equals === -1 ? part : part.slice(0, equals);
      let key = rawKey;
      try {
        key = decodeURIComponent(rawKey.replace(/\+/g, " "));
      } catch {
        // Malformed encodings stay comparable as written.
      }
      if (!SENSITIVE_QUERY_PARAMS.has(key.toLowerCase())) return part;
      changed = true;
      return `${rawKey}=[redacted]`;
    })
    .join("&");

  return changed ? `${path}?${query}` : url;
}

export const logger = pino({
  level: "info",
  base: { service: "doctor-booking-api" },
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "res.headers[\"set-cookie\"]",
      "password",
      "*.password",
      "token",
      "*.token",
      "rawToken",
      "*.rawToken",
      "otp",
      "*.otp",
      "accessToken",
      "*.accessToken",
      "refreshToken",
      "*.refreshToken",
    ],
    censor: "[redacted]",
  },
});
