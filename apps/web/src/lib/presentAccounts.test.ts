import type { Account } from "@finances/core";
import { describe, expect, it } from "vitest";
import type { Snapshot } from "./merchant.ts";
import { presentAccounts } from "./presentAccounts.ts";

const account = (id: string, extra: Partial<Account> = {}): Account => ({
  id,
  source: "plaid",
  externalId: id,
  name: "Plaid Checking",
  institution: "Example Bank",
  type: "cash",
  subtype: "",
  balanceCents: 100,
  updatedAt: "2030-01-01T00:00:00Z",
  ...extra,
});

const snapshot = (accounts: Account[]) => ({ accounts, transactions: [] }) as unknown as Snapshot;

describe("presentAccounts", () => {
  it("leaves hidden accounts out", () => {
    const out = presentAccounts(snapshot([account("a"), account("b", { hidden: true })]));
    expect(out.accounts.map((a) => a.id)).toEqual(["a"]);
  });

  it("uses the clean name, and the owner's name when set", () => {
    const out = presentAccounts(
      snapshot([account("a", { mask: "0000" }), account("b", { userName: "Joint" })]),
    );
    expect(out.accounts.map((a) => a.name)).toEqual(["Example Bank 0000", "Joint"]);
  });
});
