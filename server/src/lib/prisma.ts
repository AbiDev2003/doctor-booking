import { PrismaPg } from "@prisma/adapter-pg";
import { config } from "../config.js";
import { Prisma, PrismaClient } from "../generated/prisma/client.js";

// pg defaults to connectionTimeoutMillis: 0, meaning it waits forever.
// Prisma 6 defaulted to 5s, so leaving this unset would turn a stopped
// database into a hung request instead of the 503 the health check reports.
const adapter = new PrismaPg({
  connectionString: config.DATABASE_URL,
  connectionTimeoutMillis: 5_000,
});

export const prisma = new PrismaClient({ adapter });

/**
 * Root or transaction-scoped Prisma client accepted by shared helpers.
 * Use the transaction client inside a transaction; the root client uses a separate connection and cannot see uncommitted rows.
 */
export type DbClient = PrismaClient | Prisma.TransactionClient;

/** Identifies Prisma unique-constraint errors so callers can handle races without masking database failures. */
export function isUniqueConstraintViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}
