import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import type { Account, DatedBalance, OwnTransfer, Transaction } from "../domain.ts";
import { netWorthSeries } from "./index.ts";
import { netWorthView } from "./view.ts";

const TODAY = "2030-12-21";
const START = "2030-11-01";
const SWITCH = "2030-12-01";
const day = (n: number) => addDays(SWITCH, n);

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

interface Move {
  sent: number;
  arrives: number;
  /** Days after the switch day that the account is linked. Without a copy it was never imported. */
  from: { linked: number; copy: boolean };
  to: { linked: number; copy: boolean };
  backfill: boolean;
  /** A charge on the receiving account, a real loss that must stay. */
  charge?: number;
  /** An empty imported copy, matched to nothing, that closed weeks before the switch day. */
  stray?: boolean;
}

const change = (moved: Move): number => {
  const { sent, arrives, from, to, backfill, charge = 0, stray = false } = moved;
  const move: OwnTransfer = {
    out: { accountId: "from", date: day(sent), cents: -300_000 },
    into: { accountId: "to", date: day(arrives), cents: 300_000 },
  };
  const legs = [
    move.out,
    move.into,
    ...(charge ? [{ accountId: "to", date: day(3), cents: -charge }] : []),
  ];
  const held = (id: string, date: string) =>
    legs
      .filter((l) => l.accountId === id && l.date <= date)
      .reduce((sum, l) => sum + l.cents, 1_000_000);
  const sides = [
    { id: "from", ...from },
    { id: "to", ...to },
  ];
  const accounts = sides.flatMap(({ id, copy }) => [
    account(id, held(id, TODAY)),
    ...(copy
      ? [account(`monarch:${id}`, held(id, day(-1)), { closedOn: SWITCH, replacedById: id })]
      : []),
  ]);
  if (stray) accounts.push(account("monarch:old", 0, { closedOn: day(-20) }));
  const balances: DatedBalance[] = sides.flatMap(({ id, linked, copy }) => [
    ...between(day(linked), TODAY).map((date) => ({
      accountId: id,
      date,
      balanceCents: held(id, date),
    })),
    ...(copy ? between(START, day(-1)) : []).map((date) => ({
      accountId: `monarch:${id}`,
      date,
      balanceCents: held(id, date),
    })),
  ]);
  if (stray) balances.push({ accountId: "monarch:old", date: START, balanceCents: 0 });
  const transactions = legs.map(
    (l, i): Transaction => ({
      id: `t${i}`,
      accountId: l.accountId,
      date: l.date,
      amountCents: l.cents,
      merchant: "Example",
      rawDescription: "Example",
      categoryId: null,
      notes: "",
      pending: false,
      reviewed: true,
    }),
  );
  const points = netWorthSeries(
    { accounts, balances, transactions, transfers: [move] },
    START,
    TODAY,
    { backfill, liveEnd: true, perAccount: true },
  );
  return netWorthView(points, accounts, TODAY, "ALL", { whole: false }).changeCents;
};

const imported = { linked: 0, copy: true };
const later = { linked: 5, copy: false };

describe("net worth change for money under way on the switch day", () => {
  for (const backfill of [true, false]) {
    for (const arrives of [1, 2])
      it(`is 0 when sent on the switch day, arriving ${arrives} days on (backfill ${backfill})`, () => {
        const move = { sent: 0, arrives, from: imported, to: imported, backfill };
        expect(change(move)).toBe(0);
        expect(change({ ...move, to: later })).toBe(0);
      });

    for (const sent of [-2, -1])
      it(`is 0 when sent ${-sent} days before, arriving on the switch day (backfill ${backfill})`, () => {
        expect(change({ sent, arrives: 0, from: imported, to: imported, backfill })).toBe(0);
      });

    for (const linked of [0, 5])
      for (const sent of [-1, 0])
        it(`is 0 when an account linked later sent it on day ${sent} (linked ${linked}, backfill ${backfill})`, () => {
          const from = { linked, copy: false };
          expect(change({ sent, arrives: 1, from, to: imported, backfill })).toBe(0);
          expect(change({ sent, arrives: 1, from, to: later, backfill })).toBe(0);
        });

    it(`is 0 between imported accounts despite an old unmatched copy (backfill ${backfill})`, () => {
      const move = { from: imported, to: imported, backfill, stray: true };
      expect(change({ ...move, sent: 0, arrives: 1 })).toBe(0);
      expect(change({ ...move, sent: -1, arrives: 0 })).toBe(0);
    });

    it(`still shows a charge made after the money arrives (backfill ${backfill})`, () => {
      const move = { sent: -1, arrives: 1, from: later, to: imported, backfill, charge: 700 };
      expect(change(move)).toBe(-700);
      expect(change({ ...move, sent: 0, from: imported })).toBe(-700);
    });
  }
});
