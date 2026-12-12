import { PlaidError } from "./client.ts";

const NEEDS_USER = new Set([
  "ITEM_LOGIN_REQUIRED",
  "ITEM_LOCKED",
  "ITEM_NO_VERIFICATION",
  "ITEM_NOT_SUPPORTED",
  "INVALID_CREDENTIALS",
  "INVALID_MFA",
  "INSUFFICIENT_CREDENTIALS",
  "USER_SETUP_REQUIRED",
  "NO_ACCOUNTS",
  "ACCESS_NOT_GRANTED",
  "PENDING_EXPIRATION",
  "USER_PERMISSION_REVOKED",
]);

export const itemErrorCode = (e: unknown): string | null =>
  e instanceof PlaidError && NEEDS_USER.has(e.code) ? e.code : null;
