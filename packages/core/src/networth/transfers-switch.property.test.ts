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
const chargeArb = fc.oneof(fc.constant(0), fc.integer({ min: -50_000, max: 50_000 }));
const moveArb = fc.record({
  from: fc.nat(3),
  to: fc.nat(3),
  cents: fc.integer({ min: 1, max: 50_000 }),
  sent: fc.oneof(
    fc.integer({ min: 0, max: LAST }),
    fc.integer({ min: SWITCH - 3, max: SWITCH + 3 }),
  ),
  travel: fc.integer({ min: 0, max: 3 }),
  spent: fc.tuple(chargeArb, chargeArb),
});
const shapeArb = fc.constantFrom(
  "linked only" as const,
  "imported total" as const,
  "matched copies" as const,
  "unmatched copies" as const,
);

const strayArb = fc.record({ of: fc.nat(3), closes: fc.integer({ min: 1, max: SWITCH }) });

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
  it("leaves only the ordinary charges in the net worth change", () => {
    fc.assert(
      fc.property(
        shapeArb,
        fc.array(accountArb, { minLength: 2, maxLength: 4 }),
        fc.array(moveArb, { maxLength: 6 }),
        fc.boolean(),
        fc.boolean(),
        fc.array(strayArb, { maxLength: 2 }),
        (shape, rows, moves, backfill, copiesReadSwitchDay, strays) => {
          const switched = shape === "linked only" ? 0 : SWITCH;
          const household = rows.map((r, i) => ({
            ...r,
            id: `a${i}`,
            join: i === 0 || r.wait === 0 ? switched : switched + r.wait,
          }));
          const made = moves.flatMap((m) => {
            const [from, to] = [household[m.from], household[m.to]];
            if (!from || !to || from === to) return [];
            const later = from.join > switched || to.join > switched;
            const afterSwitch = later && shape !== "matched copies";
            const earliest = afterSwitch ? switched + 1 : Math.min(switched, 1);
            const sent = Math.max(m.sent, earliest);
            const arrived = Math.min(LAST, sent + m.travel);
            const out = { accountId: from.id, date: day(sent), cents: -m.cents };
            const into = { accountId: to.id, date: day(arrived), cents: m.cents };
            return [{ out, into, spent: m.spent }];
          });
          const transfers = made.map(({ out, into }) => ({ out, into }));
          const charges = made
            .flatMap(({ out, into, spent }) => [
              { ...out, cents: spent[0] },
              { ...into, cents: spent[1] },
            ])
            .filter((c) => c.cents !== 0);
          const legs = [...transfers.flatMap((t) => [t.out, t.into]), ...charges];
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
              ...days(0, copiesReadSwitchDay ? switched + 1 : switched).map((n) => ({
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
          const unmatched = shape === "linked only" ? [] : strays;
          unmatched.forEach(({ of, closes }, n) => {
            const a = household[of % household.length];
            if (!a) return;
            const id = `monarch:stray${n}`;
            const cents = (at: number) => held(a.id, a.opening, at);
            imported.push({
              ...linked(id, cents(closes - 1), a.type),
              source: "monarch",
              closedOn: day(closes),
            });
            history.push(
              ...days(0, closes).map((at) => ({
                accountId: id,
                date: day(at),
                balanceCents: cents(at),
              })),
            );
          });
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
          const counts = (c: (typeof charges)[number]) => {
            const at = household.find((a) => a.id === c.accountId);
            if (!at || c.date <= day(0)) return false;
            if (at.join === switched) return shape !== "matched copies" || c.date !== day(switched);
            const drawnBack = backfill && at.type !== "investment";
            return c.date > day(drawnBack ? switched : at.join);
          };
          const spent = charges.filter(counts).reduce((sum, c) => sum + c.cents, 0);
          // Stray copies that closed before the switch day leave as a drop, and nothing else differs.
          // An unmatched copy still blocks the guess about an account that was never imported, for a
          // move that is over by the switch day.
          const guessed = transfers.some(
            (t) =>
              t.out.date <= day(switched) &&
              t.into.date <= day(switched) &&
              [t.out, t.into].some((l) => !first.some((a) => a.id === l.accountId)),
          );
          if (shape === "matched copies" && !guessed && unmatched.every((s) => s.closes < SWITCH)) {
            const dropped = history
              .filter((b) => b.accountId.startsWith("monarch:stray") && b.date === START)
              .reduce((sum, b) => sum + b.balanceCents, 0);
            expect(view.changeCents).toBe(spent - dropped);
            return;
          }
          if (unmatched.length > 0) {
            const settled = day(switched);
            // Money between two matched copies is judged from their own rows, strays or not.
            const copied = (id: string) =>
              shape === "matched copies" && first.some((a) => id.endsWith(a.id));
            const asMain = points.map((p) => ({
              ...p,
              ...(p.transfers
                ? {
                    transfers: p.transfers.filter(
                      (t) =>
                        t.out.date > settled ||
                        t.into.date > settled ||
                        (copied(t.out.accountId) && copied(t.into.accountId)),
                    ),
                  }
                : {}),
            }));
            const main = netWorthView(asMain, accounts, TODAY, "ALL", { whole: false });
            expect(view.changeCents).toBe(main.changeCents);
            return;
          }
          expect(view.changeCents).toBe(spent);
        },
      ),
      { numRuns: 3000 },
    );
  });
});
