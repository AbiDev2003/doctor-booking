import path from "node:path";
import { pathToFileURL } from "node:url";

import "../src/lib/env.js";

/**
 * `db:reset` drops every table and re-seeds. This guard exists because the
 * repository-root `.env.local` may point at Neon's production branch even
 * when the caller believes they are on a scratch branch. The root loader wins
 * over `server/.env`, so the only safe default is to refuse production.
 */
const PRODUCTION_BRANCH_MARKERS = new Set([
  "br-dry-mountain-bii8gkw1",
  "production",
]);

const PRODUCTION_HOSTS = new Set([
  "ep-bitter-resonance-bixuw1a9.c-5.ap-southeast-1.aws.neon.tech",
]);

const URL_KEYS = ["DATABASE_URL", "DATABASE_URL_UNPOOLED", "MIGRATION_DATABASE_URL"] as const;

export function assertResetTargetIsNotProduction(env: NodeJS.ProcessEnv = process.env): void {
  const branch = (env.NEON_BRANCH_ID ?? env.NEON_BRANCH ?? "").trim().toLowerCase();
  if (branch && PRODUCTION_BRANCH_MARKERS.has(branch)) {
    throw new Error("db:reset refused: the target branch is production");
  }

  for (const key of URL_KEYS) {
    const raw = env[key];
    if (!raw?.trim()) continue;

    let host: string;
    try {
      host = new URL(raw).hostname.toLowerCase();
    } catch {
      throw new Error(`db:reset refused: ${key} is not a valid URL`);
    }
    if (PRODUCTION_HOSTS.has(host)) {
      throw new Error(`db:reset refused: ${key} points at the production database`);
    }
  }
}

const invokedDirectly = process.argv[1]
  ? import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
  : false;

if (invokedDirectly) {
  try {
    assertResetTargetIsNotProduction();
    console.log("db:reset target check passed: not production");
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
