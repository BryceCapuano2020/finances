import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import type { Account, DatedBalance, OwnTransfer, Transaction } from "../domain.ts";
import { netWorthSeries } from "./index.ts";
import { type NetWorthRange, netWorthView } from "./view.ts";

const TODAY = "2030-12-21";
const START = "2030-09-01";
const SENT = "2030-10-15";
const SWITCH = "2030-11-01";
const LINKED = "2030-12-01";

const account = (id: string, balanceCents: number, more: Partial<Account> = {}): Account => ({
  id,
  source: id.startsWith("monarch:") ? "monarch" : "plaid",
  externalId: id,
  name: id.replace("monarch:", ""),
  institution: "Example Bank",
  type: "cash",
  subtype: "",
  balanceCents,
  updatedAt: `${TODAY}T08:00:00Z`,
  ...more,
});

const between = (from: string, to: string): string[] =>
  from > to ? [] : [from, ...between(addDays(from, 1), to)];

const daily = (accountId: string, from: string, to: string, cents: (date: string) => number) =>
  between(from, to).map((date): DatedBalance => ({ accountId, date, balanceCents: cents(date) }));

const sent = (from: string, to: string, date: string): OwnTransfer => ({
  out: { accountId: from, date, cents: -300_000 },
  into: { accountId: to, date, cents: 300_000 },
});

const rows = (moves: OwnTransfer[]): Transaction[] =>
  moves
    .flatMap((t) => [t.out, t.into])
    .map((leg, i) => ({
      id: `t${i}`,
      accountId: leg.accountId,
      date: leg.date,
      amountCents: leg.cents,
      merchant: "Transfer",
      rawDescription: "Transfer",
      categoryId: null,
      notes: "",
      pending: false,
      reviewed: true,
    }));

interface Options {
  date?: string;
  linked?: string;
  range?: NetWorthRange;
  backfill?: boolean;
}

/** Checking has an imported copy. Savings was never imported and is linked later. */
const household = (
  direction: "to savings" | "from savings",
  { date = SENT, linked = LINKED, range = "ALL", backfill = true }: Options = {},
) => {
  const out = direction === "to savings";
  const before = 1_000_000;
  const after = out ? 700_000 : 1_300_000;
  const savings = out ? 300_000 : 0;
  const accounts = [
    account("monarch:checking", before, { closedOn: SWITCH, replacedById: "checking" }),
    account("checking", after),
    account("savings", savings),
  ];
  const balances = [
    ...daily("monarch:checking", START, addDays(SWITCH, -1), (d) => (d < date ? before : after)),
    ...daily("checking", SWITCH, TODAY, (d) => (d < date ? before : after)),
    ...daily("savings", linked, TODAY, () => savings),
  ];
  const moves = [out ? sent("checking", "savings", date) : sent("savings", "checking", date)];
  return { accounts, balances, moves, range, backfill };
};

const change = ({
  accounts,
  balances,
  moves,
  range,
  backfill,
}: ReturnType<typeof household>): number => {
  const points = netWorthSeries(
    { accounts, balances, transactions: rows(moves), transfers: moves },
    START,
    TODAY,
    { backfill, liveEnd: true, perAccount: true },
  );
  return netWorthView(points, accounts, TODAY, range, { whole: false }).changeCents;
};

describe("net worth change for money sent before the import switch to an account linked later", () => {
  for (const backfill of [true, false])
    for (const linked of [LINKED, SWITCH])
      for (const range of ["ALL", "3M"] as const)
        it(`is 0 (backfill ${backfill}, linked ${linked}, ${range})`, () => {
          expect(change(household("to savings", { backfill, linked, range }))).toBe(0);
        });

  for (const backfill of [true, false])
    it(`is 0 for money received from that account (backfill ${backfill})`, () => {
      expect(change(household("from savings", { backfill }))).toBe(0);
    });

  it("is 0 for money sent on the switch day itself", () => {
    expect(change(household("to savings", { date: SWITCH }))).toBe(0);
  });

  it("is 0 when the last imported balance was read before the money left", () => {
    const home = household("to savings", { date: addDays(SWITCH, -1) });
    const balances = home.balances.map((b) =>
      b.accountId === "monarch:checking" ? { ...b, balanceCents: 1_000_000 } : b,
    );
    const earlier = sent("checking", "savings", addDays(SWITCH, -1));
    const accounts = home.accounts;
    expect(change({ ...home, accounts, balances, moves: [earlier] })).toBe(0);
  });

  it("is 0 for a range that starts after the money was sent", () => {
    expect(change(household("to savings", { range: "1M" }))).toBe(0);
  });

  it("is left as it was when the history is imported totals, which may have held savings", () => {
    const home = household("to savings");
    const total = account("monarch:history-assets", 1_000_000, { type: "other", closedOn: SWITCH });
    const balances = [
      ...home.balances.filter((b) => b.accountId !== "monarch:checking"),
      ...daily(total.id, START, addDays(SWITCH, -1), () => 1_000_000),
    ];
    const accounts = [total, ...home.accounts.slice(1)];
    expect(change({ ...home, accounts, balances })).toBe(-300_000);
  });

  it("is left as it was when an imported copy matches no linked account", () => {
    const home = household("to savings");
    const unmatched = account("monarch:old", 300_000, { closedOn: SWITCH });
    const balances = [
      ...home.balances,
      ...daily(unmatched.id, START, addDays(SWITCH, -1), (d) => (d < SENT ? 0 : 300_000)),
    ];
    const accounts = [...home.accounts, unmatched];
    expect(change({ ...home, accounts, balances })).toBe(-300_000);
  });
});
