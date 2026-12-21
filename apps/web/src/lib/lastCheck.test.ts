import type { Account } from "@finances/core";
import { describe, expect, it } from "vitest";
import { accountCheckAt, latestCheckAt, needsSignIn } from "./lastCheck.ts";
import type { PlaidItem } from "./plaid.ts";

const item = (institutionName: string, lastSyncedAt: string | null): PlaidItem => ({
  itemId: institutionName,
  institutionName,
  error: null,
  createdAt: "2030-01-01T00:00:00Z",
  status: "live",
  consentExpiresAt: null,
  lastSyncedAt,
  syncRequested: false,
  historyReady: true,
  newAccounts: false,
});

const account = (over: Partial<Account>): Account => ({
  id: "a1",
  source: "plaid",
  externalId: "e1",
  name: "Checking",
  institution: "Bank A",
  type: "cash",
  subtype: "",
  balanceCents: 500,
  updatedAt: "2030-12-09T06:00:00Z",
  ...over,
});

const items = [
  item("Bank A", "2030-12-10T07:00:00Z"),
  item("Bank B", "2030-12-10T09:00:00Z"),
  item("Bank C", null),
];

describe("latestCheckAt", () => {
  it("is the newest successful check across banks", () => {
    expect(latestCheckAt(items)).toBe("2030-12-10T09:00:00Z");
  });
  it("is null when no bank has been checked", () => {
    expect(latestCheckAt([item("Bank C", null)])).toBeNull();
    expect(latestCheckAt([])).toBeNull();
  });
});

describe("accountCheckAt", () => {
  it("uses the bank's last check, not the last balance change", () => {
    expect(accountCheckAt(account({}), items)).toBe("2030-12-10T07:00:00Z");
  });
  it("falls back to the account's own stamp", () => {
    expect(accountCheckAt(account({ institution: "Bank C" }), items)).toBe("2030-12-09T06:00:00Z");
    expect(accountCheckAt(account({ source: "monarch" }), items)).toBe("2030-12-09T06:00:00Z");
  });
});

describe("needsSignIn", () => {
  const withError = (error: string | null) => [{ ...item("Bank A", null), error }];
  it("is true for a login error on the account's bank", () => {
    expect(needsSignIn(account({}), withError("ITEM_LOGIN_REQUIRED"))).toBe(true);
  });
  it("is false when the bank is fine, down, or the account is not linked", () => {
    expect(needsSignIn(account({}), withError(null))).toBe(false);
    expect(needsSignIn(account({}), withError("INSTITUTION_DOWN"))).toBe(false);
    expect(needsSignIn(account({ source: "monarch" }), withError("ITEM_LOGIN_REQUIRED"))).toBe(
      false,
    );
  });
});
