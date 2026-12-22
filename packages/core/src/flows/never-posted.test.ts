import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Account, Snapshot, Transaction } from "../domain.ts";
import { countedTransactions } from "./counted.ts";
import { neverPostedIds } from "./never-posted.ts";

const account = (patch: Partial<Account> = {}): Account => ({
  id: "plaid:chk",
  source: "plaid",
  externalId: "chk",
  name: "Checking",
  institution: "Sample Bank",
  type: "cash",
  subtype: "",
  balanceCents: 0,
  updatedAt: "2030-11-30T00:00:00Z",
  ...patch,
});

const row = (id: string, day: number, patch: Partial<Transaction> = {}): Transaction => ({
  id,
  accountId: "plaid:chk",
  date: `2030-11-${String(day).padStart(2, "0")}`,
  amountCents: -10_000,
  merchant: "Gas Station",
  rawDescription: "GAS STATION",
  categoryId: "gas",
  notes: "",
  pending: false,
  reviewed: false,
  ...patch,
});

const hold = (patch: Partial<Transaction> = {}) => row("monarch:hold", 3, { pending: true, ...patch });
const feed = (day: number, cents = -4_300, patch: Partial<Transaction> = {}) =>
  row(`plaid:${day}:${cents}`, day, { amountCents: cents, ...patch });

const snapshot = (transactions: Transaction[], of: Account = account()): Snapshot => ({
  accounts: [of],
  categories: [
    { id: "gas", name: "Gas", group: "Auto", kind: "expense", variability: "variable" },
  ] as Snapshot["categories"],
  transactions,
  budgetLines: [],
  recurring: [],
  rules: [],
});

const never = (rows: Transaction[], of?: Account) => [...neverPostedIds(snapshot(rows, of))];
const spent = (rows: Transaction[]) =>
  countedTransactions(snapshot(rows), true).reduce((sum, t) => sum - t.amountCents, 0);

describe("an imported pending charge that never posted", () => {
  it("stops counting once the feed covers 4 days after it", () => {
    expect(never([hold(), feed(7)])).toEqual(["monarch:hold"]);
    expect(spent([hold(), feed(7)])).toBe(4_300);
  });

  it("still counts while the feed covers fewer days", () => {
    expect(never([hold(), feed(6)])).toEqual([]);
    expect(spent([hold(), feed(6)])).toBe(14_300);
  });

  it("still counts when a bank row pairs with it", () => {
    expect(never([hold(), feed(5, -10_000, { merchant: "Other" }), feed(20)])).toEqual([]);
  });

  it("pairs one bank row with one pending charge", () => {
    const twice = [hold(), row("monarch:two", 3, { pending: true }), feed(5, -10_000), feed(20)];
    expect(never(twice)).toHaveLength(1);
  });

  it.each([
    ["the account has no live feed", account({ source: "manual" })],
    ["the account is closed", account({ closedOn: "2030-11-20" })],
  ])("still counts when %s", (_, of) => {
    expect(never([hold(), feed(20)], of)).toEqual([]);
  });

  it("counts when the owner included it by hand", () => {
    expect(never([hold({ countAsSpending: true }), feed(20)])).toEqual([]);
    expect(spent([hold({ countAsSpending: true }), feed(20)])).toBe(14_300);
  });

  it.each([
    ["a bank pending row", row("plaid:p", 3, { pending: true })],
    ["a posted imported row", row("monarch:posted", 3)],
    ["a pending deposit", hold({ amountCents: 10_000 })],
  ])("is not %s", (_, other) => {
    expect(never([other, feed(20)])).toEqual([]);
  });

  it("takes nothing from another account's feed", () => {
    expect(never([hold(), feed(20, -4_300, { accountId: "plaid:other" })])).toEqual([]);
  });

  it("removes exactly itself from what counts, whatever else is there", () => {
    const others = fc.array(
      fc.record({ day: fc.integer({ min: 1, max: 28 }), cents: fc.integer({ min: -9_999, max: -1 }) }),
      { maxLength: 8 },
    );
    fc.assert(
      fc.property(others, (list) => {
        const bank = list.map((o, i) => feed(o.day, o.cents, { id: `plaid:${i}` }));
        const rows = [hold(), ...bank];
        const dropped = never(rows).length > 0;
        expect(dropped).toBe(bank.some((b) => b.date >= "2030-11-07"));
        expect(spent(rows)).toBe(spent(bank) + (dropped ? 0 : 10_000));
      }),
    );
  });
});
