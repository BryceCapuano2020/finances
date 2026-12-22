import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import type { Account, DatedBalance } from "../domain.ts";
import { netWorthSeries } from "./index.ts";
import { type NetWorthRange, netWorthView } from "./view.ts";

const TODAY = "2030-12-21";
const START = "2030-05-01";

const account = (id: string, balanceCents: number, more: Partial<Account> = {}): Account => ({
  id,
  source: id.startsWith("monarch:") ? "monarch" : "plaid",
  externalId: id,
  name: id,
  institution: id.startsWith("monarch:") ? "Imported" : "Linked",
  type: "cash",
  subtype: "",
  balanceCents,
  updatedAt: `${TODAY}T08:00:00Z`,
  ...more,
});

const between = (from: string, to: string): string[] =>
  from > to ? [] : [from, ...between(addDays(from, 1), to)];

const daily = (accountId: string, from: string, to: string, cents: (i: number) => number) =>
  between(from, to).map((date, i): DatedBalance => ({ accountId, date, balanceCents: cents(i) }));

const viewOf = (
  accounts: Account[],
  balances: DatedBalance[],
  range: NetWorthRange,
  backfill = false,
) => {
  const points = netWorthSeries({ accounts, balances, transactions: [] }, START, TODAY, {
    backfill,
    liveEnd: true,
    perAccount: true,
  });
  const totals = points.map(({ accountCents: _, ...p }) => p);
  return {
    split: netWorthView(points, accounts, TODAY, range, { whole: false }),
    plain: netWorthView(totals, accounts, TODAY, range, { whole: false }),
  };
};

const household = (ago: number) => {
  const day = addDays(TODAY, -ago);
  const before = addDays(day, -1);
  return {
    day,
    accounts: [
      account("monarch:a", 5_000_000, { closedOn: day }),
      account("monarch:b", 3_000_000, { closedOn: day }),
      account("plaid:main", 5_100_000),
      account("plaid:second", 3_100_000),
    ],
    balances: [
      ...daily("monarch:a", START, before, () => 5_000_000),
      ...daily("monarch:b", START, before, () => 3_000_000),
      ...daily("plaid:main", day, TODAY, (i) => 5_000_000 + (i === ago ? 100_000 : 0)),
      ...daily("plaid:second", day, TODAY, (i) => 3_000_000 + (i === ago ? 100_000 : 0)),
    ],
  };
};

describe("net worth change when imported accounts hand over to linked ones", () => {
  for (const ago of [10, 45, 200])
    for (const range of ["1M", "6M", "ALL"] as const)
      it(`is the plain difference, whatever the names (${ago} days ago, ${range})`, () => {
        const { accounts, balances } = household(ago);
        const { split, plain } = viewOf(accounts, balances, range);
        expect(split.changeCents).toBe(200_000);
        expect(split.changeCents).toBe(plain.changeCents);
      });

  it("still leaves out an account that joins some days after the handover", () => {
    const { accounts, balances, day } = household(45);
    const later = addDays(day, 5);
    const { split } = viewOf(
      [...accounts, account("plaid:new", 900_000)],
      [...balances, ...daily("plaid:new", later, TODAY, () => 900_000)],
      "ALL",
    );
    expect(split.changeCents).toBe(200_000);
  });

  it("counts an imported account that closes on a day when nothing starts", () => {
    const { accounts, balances } = household(45);
    const closed = addDays(TODAY, -20);
    const { split } = viewOf(
      [...accounts, account("monarch:c", 700_000, { closedOn: closed })],
      [...balances, ...daily("monarch:c", START, addDays(closed, -1), () => 700_000)],
      "ALL",
    );
    expect(split.changeCents).toBe(200_000 - 700_000);
  });

  for (const backfill of [true, false])
    it(`leaves out a new account connected days after imported totals end (backfill ${backfill})`, () => {
      const day = addDays(TODAY, -45);
      const accounts = [
        account("monarch:history-assets", 8_000_000, { type: "other", closedOn: day }),
        account("plaid:main", 8_200_000),
        account("plaid:new", 800_000),
      ];
      const balances = [
        ...daily("monarch:history-assets", START, day, () => 8_000_000),
        ...daily("plaid:main", day, TODAY, (i) => 8_000_000 + (i === 45 ? 200_000 : 0)),
        ...daily("plaid:new", addDays(day, 4), TODAY, () => 800_000),
      ];
      expect(viewOf(accounts, balances, "ALL", backfill).split.changeCents).toBe(200_000);
    });

  for (const backfill of [true, false])
    it(`does not count a copy that closes after the handover twice (backfill ${backfill})`, () => {
      const day = addDays(TODAY, -45);
      const closed = addDays(day, 4);
      const accounts = [
        account("monarch:history-assets", 8_000_000, { type: "other", closedOn: day }),
        account("monarch:copy", 3_000_000, { closedOn: closed, replacedById: "plaid:late" }),
        account("plaid:main", 5_200_000),
        account("plaid:late", 3_000_000),
      ];
      const balances = [
        ...daily("monarch:history-assets", START, day, () => 8_000_000),
        ...daily("plaid:main", day, TODAY, (i) => 5_000_000 + (i === 45 ? 200_000 : 0)),
        ...daily("monarch:copy", day, addDays(closed, -1), () => 3_000_000),
        ...daily("plaid:late", closed, TODAY, () => 3_000_000),
      ];
      expect(viewOf(accounts, balances, "ALL", backfill).split.changeCents).toBe(200_000);
    });
});
