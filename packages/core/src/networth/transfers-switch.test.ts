import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import type { Account, DatedBalance, OwnTransfer, Transaction } from "../domain.ts";
import { netWorthSeries } from "./index.ts";
import { netWorthView } from "./view.ts";

const TODAY = "2030-12-21";
const START = "2030-11-01";
const SWITCH = "2030-12-01";
const RANGE_START = "2030-11-21";

const account = (id: string, balanceCents: number, more: Partial<Account> = {}): Account => ({
  id,
  source: id.startsWith("monarch:") ? "monarch" : "plaid",
  externalId: id,
  name: id,
  institution: "Example Bank",
  type: "cash",
  subtype: "",
  balanceCents,
  updatedAt: `${TODAY}T08:00:00Z`,
  ...more,
});

const between = (from: string, to: string): string[] =>
  from > to ? [] : [from, ...between(addDays(from, 1), to)];

const steps = (accountId: string, from: string, ...changes: [string, number][]): DatedBalance[] =>
  between(from, TODAY).map((date) => ({
    accountId,
    date,
    balanceCents: changes.findLast(([day]) => day <= date)?.[1] ?? 0,
  }));

const move = (from: string, to: string, cents: number, outDate: string, inDate = outDate) => ({
  out: { accountId: from, date: outDate, cents: -cents },
  into: { accountId: to, date: inDate, cents },
});

const row = (id: string, accountId: string, date: string, amountCents: number): Transaction => ({
  id,
  accountId,
  date,
  amountCents,
  merchant: "Example",
  rawDescription: "Example",
  categoryId: null,
  notes: "",
  pending: false,
  reviewed: true,
});

const view = (
  accounts: Account[],
  balances: DatedBalance[],
  transfers: OwnTransfer[],
  { backfill = false, range = "ALL" as "ALL" | "1M", charges = [] as Transaction[] } = {},
) => {
  const transactions = [
    ...charges,
    ...transfers
      .flatMap((t) => [t.out, t.into])
      .map((leg, i) => row(`t${i}`, leg.accountId, leg.date, leg.cents)),
  ];
  const points = netWorthSeries({ accounts, balances, transactions, transfers }, START, TODAY, {
    backfill,
    liveEnd: true,
    perAccount: true,
  });
  return { points, ...netWorthView(points, accounts, TODAY, range, { whole: false }) };
};

const total = account("monarch:history-assets", 3_000_000, { type: "other", closedOn: SWITCH });
const history: DatedBalance[] = between(START, addDays(SWITCH, -1)).map((date) => ({
  accountId: total.id,
  date,
  balanceCents: 3_000_000,
}));

describe("net worth change after imported totals, with money moved between own accounts", () => {
  const join = addDays(SWITCH, 5);
  const checking = account("checking", 2_500_000);
  const savings = account("savings", 500_000);

  for (const backfill of [true, false])
    for (const posted of [join, addDays(join, 1)])
      it(`is 0 for a transfer into an account that joins later (backfill ${backfill}, shown ${posted})`, () => {
        const balances = [
          ...history,
          ...steps("checking", SWITCH, [SWITCH, 3_000_000], [posted, 2_500_000]),
          ...steps("savings", join, [join, 0], [posted, 500_000]),
        ];
        const moved = [move("checking", "savings", 500_000, join)];
        expect(view([total, checking, savings], balances, moved, { backfill }).changeCents).toBe(0);
      });

  for (const backfill of [true, false])
    for (const date of [addDays(SWITCH, -20), SWITCH])
      it(`is not moved by a pair dated ${date} (backfill ${backfill})`, () => {
        const balances = [
          ...history,
          ...steps("checking", SWITCH, [SWITCH, 2_500_000]),
          ...steps("savings", SWITCH, [SWITCH, 500_000]),
          ...steps("late", join, [join, 100_000]),
        ];
        const accounts = [total, checking, savings, account("late", 100_000)];
        const moved = [
          move("checking", "savings", 500_000, date),
          move("checking", "late", 100_000, date),
        ];
        expect(view(accounts, balances, moved, { backfill }).changeCents).toBe(0);
      });

  it("leaves a removed bank's account out after it joined on the switch day", () => {
    const gone = account("savings", 500_000, {
      closedOn: addDays(SWITCH, 10),
      disconnected: true,
    });
    const balances = [
      ...history,
      ...steps("checking", SWITCH, [SWITCH, 2_500_000]),
      ...steps("savings", SWITCH, [SWITCH, 500_000]),
    ];
    expect(view([total, checking, gone], balances, []).changeCents).toBe(0);
  });
});

describe("net worth change for a removed account that had been linked again", () => {
  it("leaves it out once when it first joined on the switch day", () => {
    const relinked = addDays(SWITCH, 5);
    const accounts = [
      total,
      account("checking", 2_500_000),
      account("first", 500_000, { closedOn: relinked, replacedById: "savings" }),
      account("savings", 500_000, { closedOn: addDays(SWITCH, 10), disconnected: true }),
    ];
    const balances = [
      ...history,
      ...steps("checking", SWITCH, [SWITCH, 2_500_000]),
      ...steps("first", SWITCH, [SWITCH, 500_000]),
      ...steps("savings", relinked, [relinked, 500_000]),
    ];
    expect(view(accounts, balances, []).changeCents).toBe(0);
  });
});

describe("net worth change between accounts held for the whole range", () => {
  const three = (checking: number, savings: number, other = 100) => [
    account("checking", checking),
    account("savings", savings),
    account("other", other),
  ];
  const next = addDays(RANGE_START, 1);
  const options = { range: "1M" as const };

  it("shows a charge when balances were read before it and a transfer posted", () => {
    const balances = [
      ...steps("checking", START, [START, 1_000_000], [next, 499_500]),
      ...steps("savings", START, [START, 0], [next, 500_000]),
    ];
    const moved = [move("checking", "savings", 500_000, RANGE_START)];
    const charges = [row("coffee", "checking", RANGE_START, -500)];
    const got = view(three(499_500, 500_000), balances, moved, { ...options, charges });
    expect(got.changeCents).toBe(-500);
  });

  it("is 0 when a day reads only a third account before the transfer posts", () => {
    const balances = [
      ...steps("checking", START, [START, 1_000_000], [addDays(next, 1), 500_000]),
      ...steps("savings", START, [START, 0], [addDays(next, 1), 500_000]),
      ...steps("other", START, [START, 100], [next, 200]),
    ];
    const moved = [move("checking", "savings", 500_000, RANGE_START)];
    expect(view(three(500_000, 500_000, 200), balances, moved, options).changeCents).toBe(100);
  });

  it("is 0 when the balances hold a transfer whose sending row is dated a day later", () => {
    const balances = [
      ...steps("checking", START, [START, 1_000_000], [RANGE_START, 500_000]),
      ...steps("savings", START, [START, 0], [RANGE_START, 500_000]),
    ];
    const moved = [move("checking", "savings", 500_000, next, RANGE_START)];
    expect(view(three(500_000, 500_000), balances, moved, options).changeCents).toBe(0);
  });

  it("keeps a charge that reaches the balance a day before its posted date", () => {
    const balances = [
      ...steps("checking", START, [START, 1_500_000], [next, 500_000]),
      ...steps("savings", START, [START, 0], [next, 500_000]),
    ];
    const moved = [move("checking", "savings", 500_000, next)];
    const charges = [row("rent", "checking", addDays(next, 1), -500_000)];
    const got = view(three(500_000, 500_000), balances, moved, { ...options, charges });
    expect(got.changeCents).toBe(-500_000);
  });

  it("does not shift drawn back history for two charges of one amount", () => {
    const first = addDays(START, 10);
    const balances = steps("checking", first, [first, 10_000], [addDays(first, 1), 8_401]);
    const charges = [first, addDays(first, 2)].map((date, i) =>
      row(`c${i}`, "checking", date, -1599),
    );
    const got = view([account("checking", 8_401)], balances, [], { backfill: true, charges });
    expect(got.points.find((p) => p.date === START)?.accountCents?.checking).toBe(11_599);
  });
});

describe("net worth change when a joined account spends a transfer the day it arrives", () => {
  const link = "2030-11-20";
  const balances = (date: string) => [
    ...steps("checking", START, [START, 2_000_000], [date, 1_950_000]),
    ...steps("savings", link, [link, 100_000]),
  ];

  for (const backfill of [true, false])
    for (const type of ["cash", "investment"] as const)
      for (const date of [TODAY, "2030-12-01"])
        it(`shows the bill (backfill ${backfill}, ${type}, ${date})`, () => {
          const accounts = [account("checking", 1_950_000), account("savings", 100_000, { type })];
          const moved = [move("checking", "savings", 50_000, date)];
          const charges = [row("bill", "savings", date, -50_000)];
          expect(view(accounts, balances(date), moved, { backfill, charges }).changeCents).toBe(
            -50_000,
          );
        });
});
