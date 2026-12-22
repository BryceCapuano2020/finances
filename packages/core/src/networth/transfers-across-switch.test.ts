import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import type { Account, DatedBalance, OwnTransfer, Transaction } from "../domain.ts";
import { netWorthSeries } from "./index.ts";
import { netWorthView } from "./view.ts";

const TODAY = "2030-12-21";
const START = "2030-09-01";
const SWITCH = "2030-11-01";
const LINKED = "2030-12-01";
const CENTS = 300_000;

type Kind = "imported" | "linked later";

const between = (from: string, to: string): string[] =>
  from > to ? [] : [from, ...between(addDays(from, 1), to)];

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

const household = (from: Kind, to: Kind, sent: string, arrived: string) => {
  const move: OwnTransfer = {
    out: { accountId: "from", date: sent, cents: -CENTS },
    into: { accountId: "into", date: arrived, cents: CENTS },
  };
  const sides = [
    { kind: from, leg: move.out },
    { kind: to, leg: move.into },
  ];
  const accounts: Account[] = [];
  const balances: DatedBalance[] = [];
  for (const { kind, leg } of sides) {
    const cents = (date: string) => 1_000_000 + (date >= leg.date ? leg.cents : 0);
    const read = (id: string, first: string, last: string) =>
      balances.push(
        ...between(first, last).map((date) => ({
          accountId: id,
          date,
          balanceCents: cents(date),
        })),
      );
    accounts.push(account(leg.accountId, cents(TODAY)));
    if (kind === "imported") {
      const id = `monarch:${leg.accountId}`;
      accounts.push(account(id, 0, { closedOn: SWITCH, replacedById: leg.accountId }));
      read(id, START, addDays(SWITCH, -1));
      read(leg.accountId, SWITCH, TODAY);
    } else read(leg.accountId, LINKED, TODAY);
  }
  const transactions = [move.out, move.into].map(
    (leg, i): Transaction => ({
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
    }),
  );
  if (from === "linked later" && to === "linked later") {
    accounts.push(account("monarch:brk", 0, { closedOn: SWITCH, replacedById: "brk" }));
    accounts.push(account("brk", 0));
    balances.push({ accountId: "monarch:brk", date: START, balanceCents: 0 });
    balances.push({ accountId: "brk", date: SWITCH, balanceCents: 0 });
  }
  return { accounts, balances, transactions, transfers: [move] };
};

const changes = (home: ReturnType<typeof household>): number[] =>
  [true, false].flatMap((backfill) => {
    const points = netWorthSeries(home, START, TODAY, {
      backfill,
      liveEnd: true,
      perAccount: true,
    });
    return (["ALL", "3M"] as const).map(
      (range) => netWorthView(points, home.accounts, TODAY, range, { whole: false }).changeCents,
    );
  });

const unchanged = [0, 0, 0, 0];

describe("net worth change for money under way on the switch day", () => {
  const kinds: Kind[] = ["imported", "linked later"];
  const dayBefore = addDays(SWITCH, -1);

  for (const from of kinds)
    for (const to of kinds)
      for (const days of [1, 2])
        it(`is 0 sent that day, arriving ${days} later, ${from} to ${to}`, () => {
          const home = household(from, to, SWITCH, addDays(SWITCH, days));
          expect(changes(home)).toEqual(unchanged);
        });

  for (const sent of [dayBefore, addDays(SWITCH, -3)])
    it(`is 0 sent ${sent}, arriving that day, between imported accounts`, () => {
      expect(changes(household("imported", "imported", sent, SWITCH))).toEqual(unchanged);
    });

  for (const to of kinds)
    for (const arrived of [addDays(SWITCH, 1), addDays(SWITCH, 2)])
      it(`is 0 sent the day before from an account linked later, to ${to} on ${arrived}`, () => {
        expect(changes(household("linked later", to, dayBefore, arrived))).toEqual(unchanged);
      });
});
