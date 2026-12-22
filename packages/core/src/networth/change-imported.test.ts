import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import type { Account, DatedBalance } from "../domain.ts";
import { netWorthSeries } from "./index.ts";
import { type NetWorthRange, netWorthView } from "./view.ts";

const TODAY = "2030-12-21";
const SWITCH = "2030-12-11";

const account = (id: string, balanceCents: number, more: Partial<Account> = {}): Account => ({
  id,
  source: id.startsWith("monarch:") ? "monarch" : "plaid",
  externalId: id,
  name: id,
  institution: "x",
  type: "cash",
  subtype: "",
  balanceCents,
  updatedAt: `${TODAY}T08:00:00Z`,
  ...more,
});

const OLD = { updatedAt: `${SWITCH}T08:00:00Z`, type: "investment" } as const;
const total = (id: string, cents: number) =>
  account(`monarch:history-${id}`, cents, {
    type: "other",
    closedOn: SWITCH,
    ...{ updatedAt: OLD.updatedAt },
  });

const accounts = [
  total("assets", 9_000_000),
  total("liabilities", -500_000),
  account("monarch:checking", 2_000_000, {
    closedOn: "2030-12-15",
    replacedById: "plaid:checking",
  }),
  account("plaid:checking", 2_100_000),
  account("plaid:card", -480_000, { type: "credit" }),
  account("monarch:roth", 3_000_000, OLD),
  account("monarch:brokerage", 4_000_000, OLD),
];

const between = (from: string, to: string): string[] =>
  from > to ? [] : [from, ...between(addDays(from, 1), to)];

const balances: DatedBalance[] = [
  ...between("2030-11-01", SWITCH).flatMap((date, i) => [
    { accountId: "monarch:history-assets", date, balanceCents: 8_600_000 + i * 10_000 },
    { accountId: "monarch:history-liabilities", date, balanceCents: -500_000 },
  ]),
  ...between(SWITCH, TODAY).flatMap((date) => [
    { accountId: "plaid:checking", date, balanceCents: date < TODAY ? 2_000_000 : 2_100_000 },
    { accountId: "plaid:card", date, balanceCents: -480_000 },
    { accountId: "monarch:roth", date, balanceCents: 3_000_000 },
    { accountId: "monarch:brokerage", date, balanceCents: 4_000_000 },
  ]),
];

const change = (range: NetWorthRange, backfill: boolean) => {
  const points = netWorthSeries({ accounts, balances, transactions: [] }, "2030-01-01", TODAY, {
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

describe("net worth change across an imported total", () => {
  for (const backfill of [true, false])
    for (const range of ["1M", "YTD", "ALL"] as const)
      it(`does not take the split into accounts for accounts that joined (${range}, backfill ${backfill})`, () => {
        const { split, plain } = change(range, backfill);
        expect(split.currentCents).toBe(8_620_000);
        expect(split.changeCents).toBe(plain.changeCents);
        expect(Math.abs(split.changeCents)).toBeLessThan(1_000_000);
      });
});
