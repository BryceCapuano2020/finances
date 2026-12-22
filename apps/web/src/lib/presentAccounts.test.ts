import { type Account, findTransferPairs } from "@finances/core";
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

  it("still pairs a transfer named only by the other account's raw name", () => {
    const row = (id: string, accountId: string, cents: number, counterparty: string) => ({
      id,
      accountId,
      date: "2030-01-05",
      amountCents: cents,
      merchant: "Move money",
      counterparty,
      pending: false,
    });
    const snap = {
      accounts: [
        account("chk", { name: "Checking", mask: "1001" }),
        account("sav", { name: "Savings", mask: "1002" }),
      ],
      categories: [],
      rules: [],
      transactions: [row("o", "chk", -25000, "Savings"), row("i", "sav", 25000, "Checking")],
    } as unknown as Snapshot;
    const pairs = findTransferPairs(presentAccounts(snap) as never);
    expect(pairs.map((p) => p.id)).toEqual(["pair:o:i"]);
  });
});
