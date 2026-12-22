import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import type { Account, DatedBalance } from "../domain.ts";
import { netWorthSeries } from "./index.ts";
import { netWorthView } from "./view.ts";

const START = "2030-11-01";
const SWITCH = 4;
const LAST = 14;
const TODAY = addDays(START, LAST);
const day = (n: number) => addDays(START, n);
const days = (from: number, to: number) =>
  Array.from({ length: Math.max(0, to - from) }, (_, n) => from + n);

const accountArb = fc.record({
  type: fc.constantFrom("cash" as const, "credit" as const, "investment" as const),
  opening: fc.integer({ min: -100_000, max: 100_000 }),
  wait: fc.integer({ min: 0, max: 6 }),
});
const moveArb = fc.record({
  from: fc.nat(3),
  to: fc.nat(3),
  cents: fc.integer({ min: 1, max: 50_000 }),
  sent: fc.integer({ min: 0, max: LAST }),
  travel: fc.integer({ min: 0, max: 3 }),
});
const shapeArb = fc.constantFrom(
  "linked only" as const,
  "imported total" as const,
  "matched copies" as const,
  "unmatched copies" as const,
);

const linked = (id: string, balanceCents: number, type: Account["type"]): Account => ({
  id,
  source: "plaid",
  externalId: id,
  name: id,
  institution: "Example Bank",
  type,
  subtype: "",
  balanceCents,
  updatedAt: TODAY,
});

describe("own money moves across a switch from imported history", () => {
  it("leaves the net worth change at zero", () => {
    fc.assert(
      fc.property(
        shapeArb,
        fc.array(accountArb, { minLength: 2, maxLength: 4 }),
        fc.array(moveArb, { maxLength: 6 }),
        fc.boolean(),
        (shape, rows, moves, backfill) => {
          const switched = shape === "linked only" ? 0 : SWITCH;
          const household = rows.map((r, i) => ({
            ...r,
            id: `a${i}`,
            join: i === 0 || r.wait === 0 ? switched : switched + r.wait,
          }));
          const transfers = moves.flatMap((m) => {
            const [from, to] = [household[m.from], household[m.to]];
            if (!from || !to || from === to) return [];
            const later = from.join > switched || to.join > switched;
            const earliest = later ? switched + 1 : Math.min(switched, 1);
            const sent = Math.max(m.sent, earliest);
            const arrived = Math.min(LAST, sent + m.travel);
            const inTransit = sent <= switched && arrived >= switched && sent < arrived;
            if (shape === "matched copies" && inTransit) return [];
            return [
              {
                out: { accountId: from.id, date: day(sent), cents: -m.cents },
                into: { accountId: to.id, date: day(arrived), cents: m.cents },
              },
            ];
          });
          const legs = transfers.flatMap((t) => [t.out, t.into]);
          const held = (id: string, opening: number, n: number) =>
            legs
              .filter((l) => l.accountId === id && l.date <= day(n))
              .reduce((sum, l) => sum + l.cents, opening);
          const first = household.filter((a) => a.join === switched);
          const imported: Account[] = [];
          const history: DatedBalance[] = [];
          const past = (
            id: string,
            name: string,
            type: Account["type"],
            cents: (n: number) => number,
          ) => {
            imported.push({
              ...linked(id, cents(switched - 1), type),
              source: "monarch",
              name,
              closedOn: day(switched),
            });
            history.push(
              ...days(0, switched).map((n) => ({
                accountId: id,
                date: day(n),
                balanceCents: cents(n),
              })),
            );
          };
          if (shape === "imported total")
            past("monarch:history-assets", "history", "other", (n) =>
              first.reduce((sum, a) => sum + held(a.id, a.opening, n), 0),
            );
          if (shape === "matched copies" || shape === "unmatched copies")
            for (const a of first)
              past(
                `monarch:${a.id}`,
                shape === "matched copies" ? a.id : `old ${a.id}`,
                a.type,
                (n) => held(a.id, a.opening, n),
              );
          const accounts = [
            ...imported,
            ...household.map((a) => linked(a.id, held(a.id, a.opening, LAST), a.type)),
          ];
          const balances = [
            ...history,
            ...household.flatMap((a) =>
              days(a.join, LAST + 1).map((n) => ({
                accountId: a.id,
                date: day(n),
                balanceCents: held(a.id, a.opening, n),
              })),
            ),
          ];
          const transactions = legs.map((l, n) => ({
            id: `t${n}`,
            accountId: l.accountId,
            date: l.date,
            amountCents: l.cents,
            merchant: "Transfer",
            rawDescription: "Transfer",
            categoryId: null,
            notes: "",
            pending: false,
            reviewed: true,
          }));
          const points = netWorthSeries(
            { accounts, balances, transactions, transfers },
            START,
            TODAY,
            { backfill, liveEnd: true, perAccount: true },
          );
          const view = netWorthView(points, accounts, TODAY, "ALL", { whole: false });
          expect(view.changeCents).toBe(0);
        },
      ),
      { numRuns: 3000 },
    );
  });
});
