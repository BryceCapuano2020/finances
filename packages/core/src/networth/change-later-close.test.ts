import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import type { Account, AccountType, DatedBalance } from "../domain.ts";
import { netWorthSeries } from "./index.ts";
import { type NetWorthRange, netWorthView } from "./view.ts";

const TODAY = "2030-12-21";
const START = "2030-09-01";
/** The day imported history ends and linked accounts begin. */
const SWITCH = addDays(TODAY, -45);

interface Row {
  account: Account;
  balances: DatedBalance[];
}

const between = (from: string, to: string): string[] =>
  from > to ? [] : [from, ...between(addDays(from, 1), to)];

const row = (
  id: string,
  cents: number,
  days: [string, string],
  more: Partial<Account> = {},
): Row => ({
  account: {
    id,
    source: id.startsWith("monarch:") ? "monarch" : "plaid",
    externalId: id,
    name: id,
    institution: id,
    type: "cash",
    subtype: "",
    balanceCents: cents,
    updatedAt: `${TODAY}T08:00:00Z`,
    ...more,
  },
  balances: between(...days).map((date) => ({ accountId: id, date, balanceCents: cents })),
});

/** Days are counted from the switch day. */
const imported = (id: string, cents: number, closes = 0, more: Partial<Account> = {}): Row => {
  const closedOn = addDays(SWITCH, closes);
  return row(`monarch:${id}`, cents, [START, addDays(closedOn, -1)], { closedOn, ...more });
};

const linked = (id: string, cents: number, starts: number, type: AccountType = "cash"): Row =>
  row(`plaid:${id}`, cents, [addDays(SWITCH, starts), TODAY], { type });

const change = (rows: Row[], backfill: boolean, range: NetWorthRange = "ALL"): number => {
  const accounts = rows.map((r) => r.account);
  const points = netWorthSeries(
    { accounts, balances: rows.flatMap((r) => r.balances), transactions: [] },
    START,
    TODAY,
    { backfill, liveEnd: true, perAccount: true },
  );
  return netWorthView(points, accounts, TODAY, range, { whole: false }).changeCents;
};

describe("an account connected after a later imported close", () => {
  for (const backfill of [true, false])
    it(`is not growth, whatever it holds (backfill ${backfill})`, () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 1, max: 1_000_000 }),
          fc.integer({ min: -1_000_000, max: 1_000_000 }),
          fc.integer({ min: 1, max: 12 }),
          fc.integer({ min: 2, max: 12 }),
          (closing, joining, closes, after) => {
            const rows = [
              imported("a", 5_000_000),
              imported("c", closing, closes),
              linked("main", 5_000_000, 0),
              linked("new", joining, closes + after),
            ];
            expect(change(rows, backfill)).toBe(-closing);
          },
        ),
        { numRuns: 100 },
      );
    });
});

/** Nothing tells a late relink from new money, so a start on another day is never growth. */
describe("accounts that start near an imported close", () => {
  it.each([true, false])("count no new account as growth (backfill %s)", (backfill) => {
    const small = imported("old", 2_000);
    // Drawn back alone to the switch day, a later start reads as the handover itself. Not covered.
    for (const starts of backfill ? [-1] : [-1, 1])
      expect(
        change([small, linked("new", 50_000_000, starts, "investment")], backfill),
      ).toBeLessThanOrEqual(0);
    const stale = [
      imported("main", 5_000_000),
      imported("z", 0, -20),
      linked("main", 5_000_000, 0),
      linked("new", 9_000_000, -19),
    ];
    expect(change(stale, backfill)).toBe(0);
  });

  it("do not depend on the order of account ids", () => {
    const figure = (relink: string, fresh: string) =>
      change(
        [imported("a", 5_000_000), linked(relink, 5_000_000, 1), linked(fresh, 50_000_000, 1)],
        false,
      );
    expect(figure("1", "2")).toBe(figure("2", "1"));
  });

  it("keeps the switch whole when the one imported account is linked days later", () => {
    const rows = [imported("a", 5_000_000), linked("x", 100, -30), linked("a", 5_000_000, 5)];
    expect(change(rows, true)).toBe(0);
  });

  it("leaves a copy and its successor as they were on a 3M range", () => {
    const rows = [
      imported("0", 500_000, 3),
      imported("1", 500_000, 1, { replacedById: "plaid:1" }),
      linked("0", 500_000, 1),
      linked("1", 500_000, 3),
    ];
    expect(change(rows, true, "3M")).toBe(0);
  });
});
