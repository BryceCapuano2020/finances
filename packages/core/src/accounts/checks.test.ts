import { expect, it } from "vitest";
import type { Account } from "../domain.ts";
import { accountCheckAt, banksToReconnect, latestCheckAt } from "./checks.ts";

const account = (institution: string, source: Account["source"] = "plaid") =>
  ({ source, institution, updatedAt: "2030-01-01T00:00:00Z" }) as Account;

const items = [
  { institutionName: "Old", error: "ITEM_LOGIN_REQUIRED", lastSyncedAt: "2030-08-04T00:00:00Z" },
  { institutionName: "Down", error: "INSTITUTION_DOWN", lastSyncedAt: "2030-09-09T00:00:00Z" },
  { institutionName: "Good", error: null, lastSyncedAt: "2030-09-10T00:00:00Z" },
];

it("takes each account's check from its own connection", () => {
  expect(accountCheckAt(account("Old"), items)).toBe("2030-08-04T00:00:00Z");
  expect(accountCheckAt(account("Old", "manual"), items)).toBe("2030-01-01T00:00:00Z");
  expect(latestCheckAt(items)).toBe("2030-09-10T00:00:00Z");
});

it("names the banks the owner has to sign in to, not ones that are down", () => {
  expect(banksToReconnect(items)).toEqual(["Old"]);
});

it("dates a balance the bank has stopped giving by its own day", () => {
  const stale = { ...account("Good"), balanceMissing: "stale" as const };
  expect(accountCheckAt(stale, items)).toBe("2030-01-01T00:00:00Z");
});
