import { $Enums } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import type { DbClient } from "../../lib/prisma.js";
import { isUniqueConstraintViolation } from "../../lib/prisma.js";
import { AppError } from "../../lib/appError.js";
import {
  hashPassword,
  comparePassword,
  generateToken,
  looksLikeOtp,
  getEmailVerificationExpiry,
  getPasswordResetExpiry,
  generateOtp,
  hashToken,
} from "../../lib/auth.js";
import { normalizePhoneToE164, DEFAULT_COUNTRY_CALLING_CODE } from "../../lib/time.js";
import { signAccessToken } from "../../lib/jwt.js";
import { REFRESH_TOKEN_EXPIRY_MS } from "../../lib/cookies.js";
import {
  assertLoginAttemptAllowed,
  assertOtpSendAllowed,
  assertOtpVerifyAllowed,
  recordAttempt,
  recordFailureQuietly,
  UNKNOWN_IP_KEY,
} from "../rateLimit.service.js";
import { writeAudit, type AuditActor } from "../audit.service.js";
import { queueNotification } from "../notifications/notification.service.js";

// `DbClient` — root or transaction client — is exported from lib/prisma.ts;
// see the note there for why it moved out of this file on Day 11.

/**
 * The §6.3 identity key: a trimmed, lowercased email.
 *
 * One function, because this value is an identity and not a string. The lockout
 * counts failures grouped by it, and `User.email` is stored lowercased and unique
 * (§6.4), so any other spelling would put a user's failures under a second key —
 * `A@x.com` and `a@x.com` would each get their own 5-failure allowance, and the
 * lockout would be trivially bypassed by varying the case.
 */
function identityKey(email: string): string {
  return email.trim().toLowerCase();
}

/** plan.md §6.3 — 7 days. Matches REFRESH_TOKEN_EXPIRY_MS in lib/cookies.ts. */
function refreshExpiry(): Date {
  return new Date(Date.now() + REFRESH_TOKEN_EXPIRY_MS);
}

/**
 * A real bcrypt hash of a value nobody can supply, compared against when the
 * email does not exist. Without it, "no such user" returns in ~1ms while a
 * wrong password takes ~100ms of bcrypt work — a timing oracle that leaks
 * which emails are registered even though the message says nothing.
 */
const DUMMY_HASH = "$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";

export interface RegisterPatientInput {
  email: string;
  password: string;
  fullName: string;
  phone: string;
  ip?: string | null;
}

export interface EmailVerificationTokenResult {
  rawToken: string;
  tokenHash: string;
  expiresAt: Date;
}

export async function createEmailVerificationToken(
  client: DbClient,
  userId: string,
  ip?: string | null,
): Promise<EmailVerificationTokenResult> {
  const rawToken = generateToken(32);
  const tokenHash = hashToken(rawToken);
  const expiresAt = getEmailVerificationExpiry();

  await client.authToken.create({
    data: {
      userId,
      purpose: $Enums.AuthTokenPurpose.EMAIL_VERIFICATION,
      tokenHash,
      expiresAt,
      consumedAt: null,
      ip: ip ?? null,
    },
  });

  return { rawToken, tokenHash, expiresAt };
}

export interface RegisterPatientResult {
  readonly userId: string;
  readonly rawToken: string;
  readonly notificationId: string;
}

export async function registerPatient(input: RegisterPatientInput): Promise<RegisterPatientResult> {
  const email = input.email.toLowerCase().trim();
  const normalizedPhone = normalizePhoneToE164(input.phone, DEFAULT_COUNTRY_CALLING_CODE);

  const existingUserByEmail = await prisma.user.findUnique({
    where: { email },
  });
  if (existingUserByEmail) {
    throw new AppError(409, "EMAIL_ALREADY_EXISTS", "Email already registered");
  }

  const existingProfileByPhone = await prisma.patientProfile.findUnique({
    where: { phone: normalizedPhone },
  });
  if (existingProfileByPhone) {
    throw new AppError(409, "PHONE_ALREADY_EXISTS", "Phone number already registered");
  }

  const passwordHash = await hashPassword(input.password);

  const result = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        role: $Enums.UserRole.PATIENT,
        fullName: input.fullName.trim(),
        email,
        passwordHash,
        emailVerifiedAt: null,
        pendingEmail: null,
        isDeactivated: false,
      },
    });

    await tx.patientProfile.create({
      data: {
        userId: user.id,
        phone: normalizedPhone,
        phoneVerified: false,
        isProvisional: false,
      },
    });

    const token = await createEmailVerificationToken(tx, user.id, input.ip ?? null);

    const notification = await queueNotification(tx, {
      type: $Enums.NotificationType.ACCOUNT_EMAIL_VERIFICATION,
      recipient: email,
    });

    return { userId: user.id, rawToken: token.rawToken, notificationId: notification.id };
  });

  return result;
}

export async function verifyEmail(
  token: string,
  ip?: string | null,
): Promise<{ userId: string; email: string | null }> {
  const trimmedToken = token.trim();
  const tokenHash = hashToken(trimmedToken);
  const now = new Date();
  const ipKey = ip ?? UNKNOWN_IP_KEY;

  // §6.3 caps verification tries per OTP, and separately caps guessing per IP —
  // the second term is the one that bounds brute force, since each wrong code would
  // otherwise hash to a fresh per-OTP key. Asserted before the lookup below so a
  // spent budget costs one indexed read rather than a token fetch — and before any
  // row is written, so a locked-out caller cannot extend its own budget by
  // generating more attempts.
  await assertOtpVerifyAllowed(tokenHash, ipKey);

  const attempt = {
    identifierKey: tokenHash,
    ipKey,
    purpose: $Enums.AuthAttemptPurpose.OTP_VERIFY,
  };

  const authToken = await prisma.authToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  // Every rejection records a failed try. The four invalid-token cases are one
  // `INVALID_OR_EXPIRED_TOKEN` for the same reason login has one
  // `INVALID_CREDENTIALS`: distinguishing "no such token" from "already used"
  // tells an attacker which of their guesses was real.
  const rejectInvalidToken = async (): Promise<never> => {
    await recordFailureQuietly(attempt);
    throw new AppError(400, "INVALID_OR_EXPIRED_TOKEN", "Invalid or expired verification token");
  };

  if (!authToken) {
    return rejectInvalidToken();
  }

  if (authToken.purpose !== $Enums.AuthTokenPurpose.EMAIL_VERIFICATION) {
    return rejectInvalidToken();
  }

  if (authToken.consumedAt !== null) {
    return rejectInvalidToken();
  }

  if (authToken.expiresAt < now) {
    return rejectInvalidToken();
  }

  if (authToken.user.isDeactivated) {
    await recordFailureQuietly(attempt);
    throw new AppError(403, "ACCOUNT_DEACTIVATED", "Account is deactivated");
  }

  // The token is single-use, so a success can only ever happen once per token —
  // which is why OTP_VERIFY_LIMIT counts *every* interaction with a token rather
  // than only the failures. The budget is "five looks at this code", and the one
  // legitimate look is one of them.
  await recordAttempt({ ...attempt, succeeded: true });

  await prisma.$transaction(async (tx) => {
    await tx.authToken.update({
      where: { id: authToken.id },
      data: { consumedAt: now },
    });

    if (authToken.user.emailVerifiedAt === null) {
      await tx.user.update({
        where: { id: authToken.userId },
        data: { emailVerifiedAt: now },
      });
    }
  });

  return {
    userId: authToken.userId,
    email: authToken.user.email,
  };
}

/* ------------------------------------------------------------------ */
/* Day 8 — sessions                                                    */
/* ------------------------------------------------------------------ */

export interface SessionMeta {
  ip?: string | null;
  userAgent?: string | null;
}

export interface LoginInput extends SessionMeta {
  email: string;
  password: string;
}

export interface Session {
  accessToken: string;
  refreshToken: string;
  userId: string;
  role: string;
  emailVerified: boolean;
}

/**
 * Issues an access token (stateless JWT) and a refresh token (opaque random
 * string, stored only as SHA-256). Takes the client so login can create its
 * session row inside the caller's transaction, and refresh can rotate inside
 * its own.
 */
async function issueSession(
  client: DbClient,
  user: { id: string; role: string; emailVerifiedAt: Date | null },
  meta: SessionMeta,
): Promise<Session> {
  const rawRefreshToken = generateToken(32);

  await client.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(rawRefreshToken),
      expiresAt: refreshExpiry(),
      revokedAt: null,
      ip: meta.ip ?? null,
      userAgent: meta.userAgent ?? null,
    },
  });

  return {
    accessToken: await signAccessToken({ userId: user.id, role: user.role }),
    refreshToken: rawRefreshToken,
    userId: user.id,
    role: user.role,
    emailVerified: user.emailVerifiedAt !== null,
  };
}

/**
 * §6.3 blocks BOOKING until the email is verified, not login. Rejecting here
 * would strand every unverified patient: they cannot register again (409),
 * cannot log in, and no resend endpoint exists yet.
 *
 * The lockout is asserted BEFORE the bcrypt comparison, not after — see
 * `assertLoginAttemptAllowed`. Both outcomes are recorded, because a success is
 * what breaks a run of failures: `auth_attempts` could not implement "consecutive"
 * at all if it only stored failures.
 */
export async function login(input: LoginInput): Promise<Session> {
  const email = identityKey(input.email);
  const ipKey = input.ip ?? UNKNOWN_IP_KEY;
  const attempt = { identifierKey: email, ipKey, purpose: $Enums.AuthAttemptPurpose.LOGIN };

  await assertLoginAttemptAllowed(email, ipKey);

  const user = await prisma.user.findUnique({ where: { email } });

  // Provisioned accounts (seeded admin/staff/doctor) have no passwordHash yet.
  const passwordMatches = user?.passwordHash
    ? await comparePassword(input.password, user.passwordHash)
    : await comparePassword(input.password, DUMMY_HASH).then(() => false);

  // One code for "no such email" and "wrong password" — otherwise /login
  // becomes a way to enumerate registered addresses.
  if (!user || !passwordMatches) {
    await recordFailureQuietly(attempt);
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  }

  if (user.isDeactivated) {
    // Recorded as a failure. A deactivated account is a closed door, and letting
    // an attacker keep hammering it costs the owner nothing but the attempts —
    // while *not* recording it would make deactivation a way to probe an address
    // for free, since the 401 here is indistinguishable from a wrong password.
    await recordFailureQuietly(attempt);
    throw new AppError(403, "ACCOUNT_DEACTIVATED", "Account is deactivated");
  }

  await recordAttempt({ ...attempt, succeeded: true });

  return issueSession(prisma, user, input);
}

/**
 * Rotation: the presented token is revoked and a new one issued in the same
 * transaction, so a stolen token is usable at most once (§6.3). A revoked
 * token presented again is how reuse would show up; family detection is out
 * of MVP (schema.prisma:1078), so it simply fails.
 */
export async function rotateRefreshToken(rawToken: string, meta: SessionMeta): Promise<Session> {
  const tokenHash = hashToken(rawToken.trim());

  const existing = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!existing || existing.revokedAt !== null || existing.expiresAt < new Date()) {
    throw new AppError(401, "INVALID_REFRESH_TOKEN", "Invalid or expired session");
  }

  if (existing.user.isDeactivated) {
    throw new AppError(403, "ACCOUNT_DEACTIVATED", "Account is deactivated");
  }

  return prisma.$transaction(async (tx) => {
    // The conditional write is the lock, not the read above: two refreshes
    // racing on the same token both read revokedAt = null, and only one can
    // flip it. Without this, a token redeemed twice in the same moment mints
    // two live sessions, which is the one case rotation exists to prevent.
    const claimed = await tx.refreshToken.updateMany({
      where: { id: existing.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    if (claimed.count !== 1) {
      throw new AppError(401, "INVALID_REFRESH_TOKEN", "Invalid or expired session");
    }

    return issueSession(tx, existing.user, meta);
  });
}

/** Idempotent: logging out twice, or with a token that never existed, is fine. */
export async function logout(rawToken: string): Promise<void> {
  if (!rawToken) return;

  const existing = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(rawToken.trim()) },
    select: { id: true, revokedAt: true },
  });

  if (!existing || existing.revokedAt !== null) return;

  await prisma.refreshToken.update({
    where: { id: existing.id },
    data: { revokedAt: new Date() },
  });
}

/**
 * §6.3: "Revoke every session" is one statement, used inside the same
 * transaction as a suspension, deactivation or password reset.
 *
 * It runs ahead of its first caller (Day 9) because it is what makes those
 * immediate.
 */
export async function revokeAllSessions(client: DbClient, userId: string): Promise<void> {
  await client.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export interface RevokeUserSessionsInput {
  readonly actor: AuditActor;
  readonly userId: string;
  readonly reason?: string | null | undefined;
  readonly ip?: string | null | undefined;
  readonly requestId?: string | null | undefined;
}

export interface RevokeUserSessionsResult {
  readonly userId: string;
  readonly fullName: string;
  readonly revokedCount: number;
  /** Present only when at least one live session existed and the address is usable. */
  readonly notificationId: string | null;
}

/**
 * Revokes all refresh tokens for an account and records the audit event and notice in one transaction.
 * Already-issued access tokens remain valid until their 15-minute expiry.
 * Repeated calls are no-ops; send a notice only when a live session was revoked.
 */
export async function revokeUserSessions(
  input: RevokeUserSessionsInput,
): Promise<RevokeUserSessionsResult> {
  const reason = input.reason?.trim() || null;

  return prisma.$transaction(async (tx) => {
    const target = await tx.user.findUnique({
      where: { id: input.userId },
      select: { id: true, email: true, fullName: true },
    });

    if (target === null) {
      throw new AppError(404, "USER_NOT_FOUND", "User not found");
    }

    const revoked = await tx.refreshToken.updateMany({
      where: { userId: target.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    const notification =
      revoked.count > 0 && target.email !== null
        ? await queueNotification(tx, {
            type: $Enums.NotificationType.ACCOUNT_ALL_SESSIONS_REVOKED,
            recipient: target.email,
          })
        : null;

    await writeAudit(tx, {
      action: "USER_SESSIONS_REVOKED",
      targetType: "user",
      targetId: target.id,
      actor: input.actor,
      before: { activeSessions: revoked.count },
      after: { activeSessions: 0 },
      reason,
      ip: input.ip ?? null,
      requestId: input.requestId ?? null,
    });

    return {
      userId: target.id,
      fullName: target.fullName,
      revokedCount: revoked.count,
      notificationId: notification?.id ?? null,
    };
  });
}

/**
 * Deactivates a user and revokes refresh sessions atomically.
 * Auth middleware also rejects existing access tokens by checking account status on each request.
 * The operation is idempotent; an admin route must supply actor, reason, and audit details.
 */
export async function deactivateUser(userId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: userId }, select: { id: true } });

    if (!user) {
      throw new AppError(404, "USER_NOT_FOUND", "User not found");
    }

    await tx.user.update({
      where: { id: userId },
      data: { isDeactivated: true },
    });

    await revokeAllSessions(tx, userId);
  });
}

/**
 * Throws if the user's email is not verified.
 * Used to block booking until verified (§6.3).
 */
export async function ensureEmailVerified(userId: string): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { emailVerifiedAt: true, isDeactivated: true },
  });

  if (!user) {
    throw new AppError(404, "USER_NOT_FOUND", "User not found");
  }

  if (user.isDeactivated) {
    throw new AppError(403, "ACCOUNT_DEACTIVATED", "Account is deactivated");
  }

  if (user.emailVerifiedAt === null) {
    throw new AppError(403, "EMAIL_NOT_VERIFIED", "Email not verified");
  }
}

/* ------------------------------------------------------------------ */
/* Day 11 — password recovery (plan.md §6.2)                           */
/* ------------------------------------------------------------------ */

/** How §6.2's ownership proof travelled: a link, or a 6-digit code. */
export type ResetMethod = "LINK" | "OTP";

export interface ForgotPasswordInput {
  email: string;
  method: ResetMethod;
  ip?: string | null;
}

/**
 * The send outcome. `sent: false` is the ONLY thing the endpoint needs to know
 * to stay silent on — the response body it produces is identical either way
 * (§6.2: responses are generic so existence is never leaked); the split exists
 * so the route does not log a recovery link for an address that has none.
 */
export type ForgotPasswordResult =
  | { readonly sent: false }
  | {
      readonly sent: true;
      readonly userId: string;
      readonly rawToken: string;
      readonly method: ResetMethod;
      readonly notificationId: string;
      readonly fullName: string;
    };

/** How many fresh OTP draws a collision regenerates before giving up. See issueResetToken. */
const MAX_OTP_DRAW_ATTEMPTS = 5;

/**
 * Creates a reset token, retrying unique collisions only for six-digit OTPs.
 * OTP hashes share a global unique index; a collision is possible, while link-token collisions should surface.
 * Run outside a transaction so a unique violation does not leave an aborted transaction to retry.
 */
async function issueResetToken(
  client: DbClient,
  userId: string,
  method: ResetMethod,
  ip: string | null,
): Promise<string> {
  let lastError: unknown;

  for (let draw = 0; draw < MAX_OTP_DRAW_ATTEMPTS; draw++) {
    const rawToken = method === "OTP" ? generateOtp() : generateToken(32);

    try {
      await client.authToken.create({
        data: {
          userId,
          purpose: $Enums.AuthTokenPurpose.PASSWORD_RESET,
          tokenHash: hashToken(rawToken),
          expiresAt: getPasswordResetExpiry(method),
          consumedAt: null,
          ip,
        },
      });
      return rawToken;
    } catch (err) {
      lastError = err;
      if (!isUniqueConstraintViolation(err) || method !== "OTP") throw err;
    }
  }

  // Unreachable in practice: five draws all colliding with live tokens is a
  // ~10^-27 event at realistic concurrency. Surfacing the real error beats
  // inventing a friendly message for a condition nobody can act on.
  throw lastError;
}

/**
 * Requests a reset link or OTP without revealing whether the account exists.
 * Apply the send limit and record every request to prevent enumeration through response or rate-limit differences.
 * Unknown and deactivated accounts receive no email; resending consumes prior tokens before issuing a replacement.
 * Keep the writes ordered because OTP collision retries cannot run inside an aborted transaction.
 */
export async function forgotPassword(input: ForgotPasswordInput): Promise<ForgotPasswordResult> {
  const email = identityKey(input.email);
  const ipKey = input.ip ?? UNKNOWN_IP_KEY;

  await assertOtpSendAllowed(email, ipKey);

  await recordAttempt({
    identifierKey: email,
    ipKey,
    purpose: $Enums.AuthAttemptPurpose.OTP_SEND,
    succeeded: true,
  });

  const user = await prisma.user.findUnique({ where: { email } });

  // A null email is the anonymised half of §6.1 deletion; the deactivated flag
  // already catches it, but the sender needs a non-null recipient.
  if (!user || user.isDeactivated || user.email === null) {
    return { sent: false };
  }

  await prisma.authToken.updateMany({
    where: { userId: user.id, purpose: $Enums.AuthTokenPurpose.PASSWORD_RESET, consumedAt: null },
    data: { consumedAt: new Date() },
  });

  const rawToken = await issueResetToken(prisma, user.id, input.method, input.ip ?? null);

  const notification = await queueNotification(prisma, {
    type: $Enums.NotificationType.ACCOUNT_PASSWORD_RESET_REQUESTED,
    recipient: user.email,
  });

  return {
    sent: true,
    userId: user.id,
    rawToken,
    method: input.method,
    notificationId: notification.id,
    fullName: user.fullName,
  };
}

export interface ResetPasswordInput {
  token: string;
  password: string;
  ip?: string | null;
  requestId?: string | null;
}

/**
 * Resets the password, consumes the token, revokes sessions, and writes the audit in one transaction.
 * Return the same invalid-token error for all token failures and infer the method from the token format.
 * Provisioned accounts may use this flow to claim access without a temporary password.
 */
export interface ResetPasswordResult {
  readonly notificationId: string | null;
  readonly fullName: string;
}

export async function resetPassword(input: ResetPasswordInput): Promise<ResetPasswordResult> {
  const submittedToken = input.token.trim();
  const tokenHash = hashToken(submittedToken);
  const ipKey = input.ip ?? UNKNOWN_IP_KEY;

  await assertOtpVerifyAllowed(tokenHash, ipKey);

  const attempt = {
    identifierKey: tokenHash,
    ipKey,
    purpose: $Enums.AuthAttemptPurpose.OTP_VERIFY,
  };

  const authToken = await prisma.authToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  // Every invalid case records a failed try and returns the same error — see
  // verifyEmail for the full reasoning.
  const rejectInvalidToken = async (): Promise<never> => {
    await recordFailureQuietly(attempt);
    throw new AppError(400, "INVALID_OR_EXPIRED_TOKEN", "Invalid or expired reset token");
  };

  if (!authToken) {
    return rejectInvalidToken();
  }

  if (authToken.purpose !== $Enums.AuthTokenPurpose.PASSWORD_RESET) {
    return rejectInvalidToken();
  }

  if (authToken.consumedAt !== null) {
    return rejectInvalidToken();
  }

  if (authToken.expiresAt < new Date()) {
    return rejectInvalidToken();
  }

  if (authToken.user.isDeactivated) {
    await recordFailureQuietly(attempt);
    throw new AppError(403, "ACCOUNT_DEACTIVATED", "Account is deactivated");
  }

  // A success breaks the failure run for this key (readIdentityRun cuts on the
  // most recent success), and the five-try budget counts every interaction —
  // including the one legitimate submission.
  await recordAttempt({ ...attempt, succeeded: true });

  // bcrypt BEFORE the transaction: ~100ms of hashing must not hold a database connection open. The hash is a pure value by the time the write begins.
  const passwordHash = await hashPassword(input.password);
  const now = new Date();
  const method: ResetMethod = looksLikeOtp(submittedToken) ? "OTP" : "LINK";

  const notificationId = await prisma.$transaction(async (tx) => {
    // The conditional claim IS the single-use lock, not the read above: two
    // racing submits both read `consumedAt = null`, and only one can flip it.
    // Same pattern as rotateRefreshToken's claimed update (Day 8).
    const claimed = await tx.authToken.updateMany({
      where: { id: authToken.id, consumedAt: null },
      data: { consumedAt: now },
    });

    if (claimed.count !== 1) {
      throw new AppError(400, "INVALID_OR_EXPIRED_TOKEN", "Invalid or expired reset token");
    }

    // Sweep every other outstanding reset token for this account: a resend
    // issued a second code, and §6.2 makes a successful reset the end of all of
    // them — the loser of the claim above must not still be live.
    await tx.authToken.updateMany({
      where: { userId: authToken.userId, purpose: $Enums.AuthTokenPurpose.PASSWORD_RESET, consumedAt: null },
      data: { consumedAt: now },
    });

    await tx.user.update({
      where: { id: authToken.userId },
      data: { passwordHash },
    });

    // §6.3: "forces re-login everywhere". Revoking the refresh tokens stops the
    // session renewing; middleware/auth.ts's per-request re-check stops the
    // access token the client already holds.
    await revokeAllSessions(tx, authToken.userId);

    // §6.2: audited with actor, method and timestamp — inside the same
    // transaction as the reset itself, so the change and its audit row commit
    // together (audit.service.ts). `before` is deliberately absent: there is no
    // honest snapshot of a password, and a hash is not something an audit row
    // should carry around.
    await writeAudit(tx, {
      action: "PASSWORD_RESET",
      targetType: "user",
      targetId: authToken.userId,
      actor: {
        id: authToken.user.id,
        role: authToken.user.role,
        name: authToken.user.fullName,
      },
      after: { method },
      ip: input.ip ?? null,
      requestId: input.requestId ?? null,
    });

    // §18's "password reset completed" notice, queued in the same transaction
    // as the reset so a successful reset cannot exist without its record. The
    // email address is still on the row here; deletion is a different flow.
    if (authToken.user.email === null) {
      return null;
    }

    const notification = await queueNotification(tx, {
      type: $Enums.NotificationType.ACCOUNT_PASSWORD_RESET_COMPLETED,
      recipient: authToken.user.email,
    });

    return notification.id;
  });

  return { notificationId, fullName: authToken.user.fullName };
}

/* ------------------------------------------------------------------ */
/* Day 12 — §5.1 account claim (the invitation's second half)          */
/* ------------------------------------------------------------------ */

export interface ClaimAccountInput {
  token: string;
  password: string;
  ip?: string | null;
  requestId?: string | null;
}

/**
 * Sets the first password for an invited account using its single-use claim token.
 * Claim tokens have a longer expiry than reset tokens and verify the delivered email address.
 * Unclaimed accounts cannot have active sessions; claim writes doctor history but does not change credential verification status.
 */
export async function claimAccount(input: ClaimAccountInput): Promise<{ userId: string }> {
  const submittedToken = input.token.trim();
  const tokenHash = hashToken(submittedToken);
  const ipKey = input.ip ?? UNKNOWN_IP_KEY;

  // Apply the shared per-token and per-IP limits used by other verification flows.
  await assertOtpVerifyAllowed(tokenHash, ipKey);

  const attempt = {
    identifierKey: tokenHash,
    ipKey,
    purpose: $Enums.AuthAttemptPurpose.OTP_VERIFY,
  };

  const rejectInvalidToken = async (): Promise<never> => {
    await recordFailureQuietly(attempt);
    throw new AppError(400, "INVALID_OR_EXPIRED_TOKEN", "Invalid or expired invitation token");
  };

  const now = new Date();

  /**
   * Claim-time provisioning: `PendingInvitation` is the primary path. The
   * account is created HERE, not when the inviter clicked send, so an address
   * that never claims leaves no User/DoctorProfile behind.
   */
  const pending = await prisma.pendingInvitation.findUnique({
    where: { tokenHash },
    include: { invitedBy: { select: { id: true, role: true, fullName: true } } },
  });

  if (pending !== null) {
    if (
      pending.consumedAt !== null ||
      pending.revokedAt !== null ||
      pending.expiresAt < now
    ) {
      return rejectInvalidToken();
    }

    await recordAttempt({ ...attempt, succeeded: true });

    // bcrypt BEFORE the transaction — ~100ms must not hold a connection open.
    const passwordHash = await hashPassword(input.password);

    const userId = await prisma.$transaction(async (tx) => {
      // The conditional claim IS the single-use lock: two racing submits both
      // read `consumedAt = null`, only one flips it.
      const claimed = await tx.pendingInvitation.updateMany({
        where: { id: pending.id, consumedAt: null, revokedAt: null, expiresAt: { gt: now } },
        data: { consumedAt: now },
      });
      if (claimed.count !== 1) {
        throw new AppError(400, "INVALID_OR_EXPIRED_TOKEN", "Invalid or expired invitation token");
      }

      // Backward compatibility with invitations created before this table
      // existed: the migration copied their tokens here, but their unclaimed
      // User row is still present. Adopt it rather than colliding on email.
      const existing = await tx.user.findUnique({ where: { email: pending.email } });
      let user;

      if (existing !== null) {
        if (existing.passwordHash !== null) {
          throw new AppError(400, "INVALID_OR_EXPIRED_TOKEN", "Invalid or expired invitation token");
        }
        user = await tx.user.update({
          where: { id: existing.id },
          data: {
            fullName: pending.fullName,
            passwordHash,
            emailVerifiedAt: now,
          },
        });
      } else {
        user = await tx.user.create({
          data: {
            role: pending.role,
            fullName: pending.fullName,
            email: pending.email,
            passwordHash,
            emailVerifiedAt: now,
          },
        });
      }

      if (pending.role === $Enums.UserRole.DOCTOR) {
        await tx.doctorProfile.upsert({
          where: { userId: user.id },
          create: { userId: user.id, verificationStatus: $Enums.DoctorVerificationStatus.INVITED },
          update: {},
        });
      }

      await tx.pendingInvitation.update({
        where: { id: pending.id },
        data: { claimedUserId: user.id },
      });

      // Legacy tokens for the same account are now superseded.
      await tx.authToken.updateMany({
        where: { userId: user.id, purpose: $Enums.AuthTokenPurpose.ACCOUNT_CLAIM, consumedAt: null },
        data: { consumedAt: now },
      });

      await writeAudit(tx, {
        action: "ACCOUNT_CLAIMED",
        targetType: "user",
        targetId: user.id,
        actor: { id: user.id, role: user.role, name: user.fullName },
        after: {
          passwordSet: true,
          emailVerified: true,
          invitationId: pending.id,
          invitedById: pending.invitedById,
        },
        ip: input.ip ?? null,
        requestId: input.requestId ?? null,
      });

      if (pending.role === $Enums.UserRole.DOCTOR) {
        await tx.doctorHistory.create({
          data: {
            doctorId: user.id,
            eventType: "INVITED",
            actorId: user.id,
            actorRole: user.role,
            actorName: user.fullName,
            ip: input.ip ?? null,
            requestId: input.requestId ?? null,
            metadata: { email: pending.email, invitationId: pending.id },
          },
        });
      }

      return user.id;
    });

    return { userId };
  }

  /**
   * Legacy fallback: an `AuthToken` with ACCOUNT_CLAIM for a User that already
   * exists. New invitations never take this path; it keeps links minted before
   * the PendingInvitation migration working.
   */
  const authToken = await prisma.authToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  // One refusal for every way a token can be wrong: distinguishing "no such
  // token" from "already claimed" would tell a prober which of their guesses
  // was real. Same doctrine as verifyEmail and resetPassword.
  if (!authToken) {
    return rejectInvalidToken();
  }
  if (authToken.purpose !== $Enums.AuthTokenPurpose.ACCOUNT_CLAIM) {
    return rejectInvalidToken();
  }
  if (authToken.consumedAt !== null) {
    return rejectInvalidToken();
  }
  if (authToken.expiresAt < now) {
    return rejectInvalidToken();
  }
  if (authToken.user.isDeactivated) {
    await recordFailureQuietly(attempt);
    throw new AppError(403, "ACCOUNT_DEACTIVATED", "Account is deactivated");
  }

  await recordAttempt({ ...attempt, succeeded: true });

  // bcrypt BEFORE the transaction — ~100ms must not hold a connection open.
  const passwordHash = await hashPassword(input.password);

  await prisma.$transaction(async (tx) => {
    // The conditional claim IS the single-use lock: two racing submits both
    // read `consumedAt = null`, only one flips it.
    const claimed = await tx.authToken.updateMany({
      where: { id: authToken.id, consumedAt: null },
      data: { consumedAt: now },
    });
    if (claimed.count !== 1) {
      throw new AppError(400, "INVALID_OR_EXPIRED_TOKEN", "Invalid or expired invitation token");
    }

    // A resend issues a fresh token; claiming with one must not leave any
    // earlier invitation still live — the same sweep resetPassword does for
    // PASSWORD_RESET, scoped to this purpose.
    await tx.authToken.updateMany({
      where: {
        userId: authToken.userId,
        purpose: $Enums.AuthTokenPurpose.ACCOUNT_CLAIM,
        consumedAt: null,
      },
      data: { consumedAt: now },
    });

    await tx.user.update({
      where: { id: authToken.userId },
      data: { passwordHash, emailVerifiedAt: now },
    });

    await writeAudit(tx, {
      action: "ACCOUNT_CLAIMED",
      targetType: "user",
      targetId: authToken.userId,
      actor: {
        id: authToken.user.id,
        role: authToken.user.role,
        name: authToken.user.fullName,
      },
      after: { passwordSet: true, emailVerified: true },
      ip: input.ip ?? null,
      requestId: input.requestId ?? null,
    });
  });

  return { userId: authToken.userId };
}
