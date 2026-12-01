import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { assertResetTargetIsNotProduction } from "../scripts/guard-db-reset.js";

const SAFE_HOST = "ep-example.c-5.ap-southeast-1.aws.neon.tech";
const PRODUCTION_HOST = "ep-bitter-resonance-bixuw1a9.c-5.ap-southeast-1.aws.neon.tech";

describe("db:reset production guard", () => {
  it("allows a non-production branch and host", () => {
    assert.doesNotThrow(() =>
      assertResetTargetIsNotProduction({
        NEON_BRANCH: "staging-load-20261130",
        DATABASE_URL: `postgresql://user@${SAFE_HOST}/neondb?sslmode=require`,
      }),
    );
  });

  it("refuses the production branch marker", () => {
    assert.throws(
      () => assertResetTargetIsNotProduction({ NEON_BRANCH: "production" }),
      /target branch is production/,
    );
  });

  it("refuses the production branch id", () => {
    assert.throws(
      () => assertResetTargetIsNotProduction({ NEON_BRANCH_ID: "br-dry-mountain-bii8gkw1" }),
      /target branch is production/,
    );
  });

  it("refuses a connection string aimed at the production host", () => {
    assert.throws(
      () =>
        assertResetTargetIsNotProduction({
          DATABASE_URL: `postgresql://user@${PRODUCTION_HOST}/neondb?sslmode=require`,
        }),
      /points at the production database/,
    );
  });

  it("refuses a malformed connection string rather than guessing", () => {
    assert.throws(
      () => assertResetTargetIsNotProduction({ DATABASE_URL: "not-a-url" }),
      /is not a valid URL/,
    );
  });
});
