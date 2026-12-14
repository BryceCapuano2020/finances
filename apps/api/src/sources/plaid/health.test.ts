import { expect, it } from "vitest";
import { webhookEffect } from "./health.ts";

const NOW = new Date("2030-11-10T12:00:00Z");
const effect = (type: string, code: string, extra: Record<string, unknown> = {}) =>
  webhookEffect({ webhook_type: type, webhook_code: code, item_id: "item-1", ...extra }, NOW);

it.each([
  ["TRANSACTIONS", "SYNC_UPDATES_AVAILABLE", {}, { sync: true, patch: {} }],
  [
    "TRANSACTIONS",
    "SYNC_UPDATES_AVAILABLE",
    { historical_update_complete: true },
    { sync: true, patch: { historyReady: true } },
  ],
  ["HOLDINGS", "DEFAULT_UPDATE", {}, { sync: true, patch: {} }],
  ["INVESTMENTS_TRANSACTIONS", "DEFAULT_UPDATE", {}, { sync: true, patch: {} }],
  [
    "ITEM",
    "ERROR",
    { error: { error_code: "ITEM_LOGIN_REQUIRED" } },
    { sync: false, patch: { error: "ITEM_LOGIN_REQUIRED" } },
  ],
  ["ITEM", "ERROR", {}, { sync: false, patch: { error: "ITEM_ERROR" } }],
  ["ITEM", "LOGIN_REPAIRED", {}, { sync: true, patch: { error: null } }],
  [
    "ITEM",
    "PENDING_EXPIRATION",
    { consent_expiration_time: "2030-12-01T00:00:00Z" },
    { sync: false, patch: { consentExpiresAt: "2030-12-01T00:00:00Z" } },
  ],
  [
    "ITEM",
    "PENDING_DISCONNECT",
    {},
    { sync: false, patch: { consentExpiresAt: "2030-11-17T12:00:00.000Z" } },
  ],
  [
    "ITEM",
    "USER_PERMISSION_REVOKED",
    {},
    { sync: false, patch: { error: "USER_PERMISSION_REVOKED" } },
  ],
  ["ITEM", "USER_ACCOUNT_REVOKED", {}, { sync: false, patch: { error: "USER_ACCOUNT_REVOKED" } }],
  ["ITEM", "NEW_ACCOUNTS_AVAILABLE", {}, { sync: false, patch: { newAccounts: true } }],
])("%s %s %j", (type, code, extra, expected) => {
  expect(effect(type, code, extra)).toEqual(expected);
});

it("ignores events with no effect", () => {
  expect(effect("TRANSACTIONS", "INITIAL_UPDATE")).toBeNull();
  expect(effect("TRANSACTIONS", "DEFAULT_UPDATE")).toBeNull();
  expect(effect("ITEM", "WEBHOOK_UPDATE_ACKNOWLEDGED")).toBeNull();
});
