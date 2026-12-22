import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import type { Account, OwnTransfer } from "../domain.ts";
import { netWorthSeries } from "./index.ts";
import { netWorthView } from "./view.ts";

const START = "2030-11-01";
const LAST = 12;
const TODAY = addDays(START, LAST);
const day = (n: number) => addDays(START, n);

const accountArb = fc.record({
  type: fc.constantFrom("cash" as const, "credit" as const, "investment" as const),
  opening: fc.integer({ min: -100_000, max: 100_000 }),
  join: fc.integer({ min: 0, max: 8 }),
  gone: fc.constantFrom("here" as const, "stale" as const, "removed" as const),
});
const chargeArb = fc.oneof(fc.constant(0), fc.integer({ min: -50_000, max: 50_000 }));
const moveArb = fc.record({
  from: fc.nat(3),
  to: fc.nat(3),
  cents: fc.integer({ min: 1, max: 50_000 }),
  out: fc.integer({ min: 0, max: LAST }),
  into: fc.integer({ min: 0, max: LAST }),
  spent: fc.tuple(chargeArb, chargeArb),
});

describe("moving money between the household's own accounts", () => {
  it("leaves only the ordinary charges in the net worth change", () => {
    fc.assert(
      fc.property(
        fc.array(accountArb, { minLength: 2, maxLength: 4 }),
        fc.array(moveArb, { maxLength: 6 }),
        fc.boolean(),
        (rows, moves, backfill) => {
          const made = moves.filter((m) => m.from !== m.to && rows[m.from] && rows[m.to]);
          const transfers: OwnTransfer[] = made.map((m) => {
            const [sent, arrived] = [Math.min(m.out, m.into), Math.max(m.out, m.into)];
            return {
              out: { accountId: `a${m.from}`, date: day(sent), cents: -m.cents },
              into: { accountId: `a${m.to}`, date: day(arrived), cents: m.cents },
            };
          });
          const charges = made.flatMap((m, n) =>
            [
              { accountId: `a${m.from}`, date: transfers[n]?.out.date ?? "", cents: m.spent[0] },
              { accountId: `a${m.to}`, date: transfers[n]?.into.date ?? "", cents: m.spent[1] },
            ].filter((c) => c.cents !== 0),
          );
          const ledger = [...transfers.flatMap((t) => [t.out, t.into]), ...charges];
          const balance = (i: number, date: string) =>
            ledger
              .filter((l) => l.accountId === `a${i}` && l.date <= date)
              .reduce((sum, l) => sum + l.cents, rows[i]?.opening ?? 0);
          const all = rows.map((r, i) => (i === 0 ? { ...r, join: 0, gone: "here" as const } : r));
          const accounts: Account[] = all.map((r, i) => ({
            id: `a${i}`,
            source: "plaid",
            externalId: `a${i}`,
            name: `a${i}`,
            institution: `Bank ${i}`,
            type: r.type,
            subtype: "",
            balanceCents: balance(i, TODAY),
            updatedAt: r.gone === "stale" ? "2030-10-01" : TODAY,
            ...(r.gone === "removed" ? { closedOn: day(10), disconnected: true } : {}),
          }));
          const balances = all.flatMap((r, i) =>
            Array.from({ length: (r.gone === "removed" ? 10 : LAST + 1) - r.join }, (_, n) => ({
              accountId: `a${i}`,
              date: day(r.join + n),
              balanceCents: balance(i, day(r.join + n)),
            })),
          );
          const transactions = ledger.map((l, n) => ({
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
          const heldUntil = (id: string) => {
            const at = all[Number(id.slice(1))];
            if (!at || at.gone !== "here") return TODAY;
            return day(backfill && at.type !== "investment" ? 0 : at.join);
          };
          const spent = charges
            .filter((c) => c.date > heldUntil(c.accountId))
            .reduce((sum, c) => sum + c.cents, 0);
          expect(view.changeCents).toBe(spent);
        },
      ),
      { numRuns: 500 },
    );
  });

  it("keeps only the charges when a balance is read before the day's transfer", () => {
    fc.assert(
      fc.property(
        fc.record({
          join: fc.integer({ min: 0, max: 8 }),
          cents: fc.integer({ min: 1, max: 50_000 }),
        }),
        fc.record({
          out: fc.integer({ min: 0, max: LAST }),
          into: fc.integer({ min: 0, max: LAST }),
        }),
        fc.record({ from: fc.boolean(), to: fc.boolean() }),
        fc.record({ from: chargeArb, to: chargeArb }),
        fc.boolean(),
        ({ join, cents }, on, late, spent, backfill) => {
          const heldAllAlong = join === 0 || backfill;
          fc.pre(!heldAllAlong || (on.out <= on.into && !late.from && !late.to));
          fc.pre(!(backfill && late.to && join === LAST && on.into === LAST));
          const legs = {
            from: { accountId: "from", date: day(on.out), cents: -cents },
            to: { accountId: "to", date: day(on.into), cents },
          };
          const ids = ["from", "to"] as const;
          fc.pre(ids.every((id) => !late[id] || spent[id] + legs[id].cents !== 0));
          const balance = (id: "from" | "to", date: string) => {
            const leg = legs[id];
            const moved = (late[id] ? leg.date < date : leg.date <= date) ? leg.cents : 0;
            return 100_000 + moved + (leg.date <= date ? spent[id] : 0);
          };
          const accounts = (["from", "to"] as const).map(
            (id): Account => ({
              id,
              source: "plaid",
              externalId: id,
              name: id,
              institution: id,
              type: "cash",
              subtype: "",
              balanceCents: balance(id, TODAY),
              updatedAt: TODAY,
            }),
          );
          const balances = (["from", "to"] as const).flatMap((id) => {
            const first = id === "from" ? 0 : join;
            return Array.from({ length: LAST + 1 - first }, (_, n) => ({
              accountId: id,
              date: day(first + n),
              balanceCents: balance(id, day(first + n)),
            }));
          });
          const points = netWorthSeries(
            {
              accounts,
              balances,
              transactions: ids.flatMap((id) =>
                [legs[id].cents, spent[id]].filter(Boolean).map((amountCents, n) => ({
                  id: `${id}${n}`,
                  accountId: id,
                  date: legs[id].date,
                  amountCents,
                  merchant: "Transfer",
                  rawDescription: "Transfer",
                  categoryId: null,
                  notes: "",
                  pending: false,
                  reviewed: true,
                })),
              ),
              transfers: [{ out: legs.from, into: legs.to }],
            },
            START,
            TODAY,
            { backfill, liveEnd: true, perAccount: true },
          );
          const since = { from: 0, to: backfill ? 0 : join };
          const counted = ids
            .filter((id) => legs[id].date > day(since[id]))
            .reduce((sum, id) => sum + spent[id], 0);
          expect(netWorthView(points, accounts, TODAY, "ALL", { whole: false }).changeCents).toBe(
            counted,
          );
        },
      ),
      { numRuns: 2000 },
    );
  });
});
