import { MemoryStore, rateLimit } from "express-rate-limit";
import { rateLimitedError } from "../services/rateLimit.service.js";

/**
 * Coarse in-memory burst guard for auth routes; the database-backed limits remain authoritative and shared across instances.
 * Keep this limit looser than policy limits so it sheds floods without blocking legitimate requests.
 * Use Express's trusted `req.ip`; do not parse forwarding headers a second time.
 */

const BURST_WINDOW_MS = 60_000;
const BURST_LIMIT = 100;

/**
 * Explicit per-process store; actual limits are configured by `rateLimit()` below.
 * Keep the database-backed limiter: MemoryStore cannot enforce shared limits across instances.
 */
const burstStore = new MemoryStore();

export const authBurstGuard = rateLimit({
  windowMs: BURST_WINDOW_MS,
  limit: BURST_LIMIT,
  store: burstStore,

  // `draft-7` emits the standard `RateLimit` header. `legacyHeaders: false` stops
  // the pre-standard `X-RateLimit-*` trio, which some clients still read and which
  // duplicates it.
  standardHeaders: "draft-7",
  legacyHeaders: false,

  /**
   * Refuse through `next(AppError)` rather than the library's default handler, so
   * a 429 from this layer is byte-identical to a 429 from the DB-backed caps —
   * same body, same `requestId`, same `Retry-After`. A client cannot tell which
   * layer stopped it, which is also what stops the response from revealing whether
   * an address exists.
   */
  handler: (_req, _res, next, options) => {
    next(rateLimitedError(Math.max(1, Math.ceil(options.windowMs / 1000))));
  },
});
