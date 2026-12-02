import type { CookieOptions, Response } from "express";
import { config } from "../config.js";

/** Shared refresh-cookie name and options for login, refresh, and logout. */

export const REFRESH_COOKIE_NAME = "refresh_token";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

const isProduction = config.NODE_ENV === "production";

/**
 * Scope the refresh cookie to `/auth` so business endpoints never receive it.
 * Use `SameSite=None; Secure` in production for split frontend/API domains; localhost remains same-site.
 */
export const REFRESH_COOKIE_OPTIONS: CookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: isProduction ? "none" : "lax",
  path: "/api/v1/auth",
};

export function setRefreshCookie(res: Response, token: string): void {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    ...REFRESH_COOKIE_OPTIONS,
    maxAge: SEVEN_DAYS_MS,
  });
}

export function clearRefreshCookie(res: Response): void {
  // No maxAge: clearing only needs the cookie to match on name and path.
  res.clearCookie(REFRESH_COOKIE_NAME, REFRESH_COOKIE_OPTIONS);
}

export const REFRESH_TOKEN_EXPIRY_MS = SEVEN_DAYS_MS;
